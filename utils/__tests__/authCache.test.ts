import { AvatarConflictError } from "@/utils/writeRejection";
import { requestPassportReconciliation } from "@/utils/passport-reconciliation-events";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/utils/supabase";
import authCache from "@/utils/authCache";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

jest.mock("@/utils/supabase", () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    from: jest.fn(),
  },
  supabaseProjectRef: "testref",
}));

jest.mock("@/utils/passport-reconciliation-events", () => ({
  requestPassportReconciliation: jest.fn(),
}));

jest.mock("@/utils/log", () => ({
  log: jest.fn(),
  reportError: jest.fn(),
}));

// Must match PROFILE_CACHE_KEY in utils/authCache.ts with the mocked ref.
const PROFILE_CACHE_KEY = "profile_cache_testref";
const PROFILE_CACHE_VERSION = 4;
const DAY = 24 * 60 * 60 * 1000;

const getSession = supabase.auth.getSession as jest.Mock;
const from = supabase.from as jest.Mock;

const signInAs = (userId: string) => {
  getSession.mockResolvedValue({
    data: { session: { user: { id: userId } } },
    error: null,
  });
};

/** Wires supabase.from("profiles")...single() to resolve with `result`. */
const respondWith = (result: { data: any; error: any } | Promise<any>) => {
  const single = jest.fn(() =>
    result instanceof Promise ? result : Promise.resolve(result)
  );
  from.mockReturnValue({
    select: jest.fn(() => ({
      eq: jest.fn(() => ({
        eq: jest.fn(() => ({ single })),
      })),
    })),
  });
  return single;
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  // authCache is a singleton, so in-memory state leaks between tests unless
  // explicitly cleared.
  await authCache.clearCache();
});

describe("authCache.getProfile", () => {
  it("keeps the new account's profile when the previous account's request finishes last", async () => {
    signInAs("u1");
    let release!: (value: unknown) => void;
    respondWith(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    const oldRead = authCache.getProfile();
    await new Promise<void>((resolve) => setImmediate(resolve));
    signInAs("u2");
    respondWith({
      data: { id: "u2", username: "new-account", is_verified: true },
      error: null,
    });
    await authCache.getProfile();
    release({
      data: { id: "u1", username: "old-account", is_verified: true },
      error: null,
    });
    expect(await oldRead).toBeNull();
    await expect(authCache.getProfile()).resolves.toMatchObject({ id: "u2" });
    expect(
      JSON.parse((await AsyncStorage.getItem(PROFILE_CACHE_KEY))!).profile.id
    ).toBe("u2");
  });

  it("finishes an already-started storage write before clearing persisted profile data", async () => {
    signInAs("u1");
    respondWith({
      data: { id: "u1", username: "member", is_verified: true },
      error: null,
    });
    const write = jest.mocked(AsyncStorage.setItem);
    const originalSet = write.getMockImplementation()!;
    let release!: () => void;
    write.mockImplementationOnce(async (key, value) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      await originalSet(key, value);
    });
    try {
      const read = authCache.getProfile();
      await new Promise<void>((resolve) => setImmediate(resolve));
      const clearing = authCache.clearCache();
      release();
      await Promise.all([read, clearing]);
      expect(await AsyncStorage.getItem(PROFILE_CACHE_KEY)).toBeNull();
    } finally {
      write.mockImplementation(originalSet);
    }
  });
  it("does not restore a profile when its read completes after sign-out cleanup", async () => {
    signInAs("u1");
    let release!: (value: unknown) => void;
    respondWith(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    const oldRead = authCache.getProfile();
    await new Promise<void>((resolve) => setImmediate(resolve));
    await authCache.clearCache();
    release({
      data: { id: "u1", username: "stale", is_verified: true },
      error: null,
    });
    await oldRead;
    expect(await AsyncStorage.getItem(PROFILE_CACHE_KEY)).toBeNull();
    respondWith({
      data: { id: "u1", username: "fresh", is_verified: true },
      error: null,
    });
    await expect(authCache.getProfile()).resolves.toMatchObject({
      username: "fresh",
    });
  });
  it("fetches once, then serves the cached profile", async () => {
    signInAs("u1");
    const profile = { id: "u1", username: "owen", is_verified: true };
    respondWith({ data: profile, error: null });

    expect(await authCache.getProfile()).toEqual({
      ...profile,
      avatar_url: null,
      passport_points: null,
    });
    expect(await authCache.getProfile()).toEqual({
      ...profile,
      avatar_url: null,
      passport_points: null,
    });
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("returns null and never queries when there is no session", async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: null });

    expect(await authCache.getProfile()).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("refetches when the cached profile predates the is_verified column", async () => {
    signInAs("u1");
    respondWith({ data: { id: "u1", username: "owen" }, error: null });
    await authCache.getProfile();

    const upgraded = { id: "u1", username: "owen", is_verified: false };
    respondWith({ data: upgraded, error: null });

    expect(await authCache.getProfile()).toEqual({
      ...upgraded,
      avatar_url: null,
      passport_points: null,
    });
    expect(from).toHaveBeenCalledTimes(2);
  });

  it("clears the persisted cache and refetches when the user changes", async () => {
    signInAs("u1");
    respondWith({
      data: { id: "u1", username: "owen", is_verified: true },
      error: null,
    });
    await authCache.getProfile();

    signInAs("u2");
    const otherProfile = { id: "u2", username: "guest", is_verified: false };
    respondWith({ data: otherProfile, error: null });

    expect(await authCache.getProfile()).toEqual({
      ...otherProfile,
      avatar_url: null,
      passport_points: null,
    });
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(PROFILE_CACHE_KEY);
    expect(from).toHaveBeenCalledTimes(2);
  });

  it("expires the in-memory cache after its TTL", async () => {
    const nowSpy = jest.spyOn(Date, "now");
    let now = 1_700_000_000_000;
    nowSpy.mockImplementation(() => now);

    try {
      signInAs("u1");
      const profile = { id: "u1", username: "owen", is_verified: true };
      respondWith({ data: profile, error: null });
      await authCache.getProfile();

      now += DAY + 1;
      respondWith({ data: profile, error: null });
      await authCache.getProfile();

      expect(from).toHaveBeenCalledTimes(2);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("dedupes concurrent requests through pendingRequests", async () => {
    signInAs("u1");
    const profile = { id: "u1", username: "owen", is_verified: true };
    let release!: (value: { data: any; error: any }) => void;
    respondWith(new Promise((resolve) => (release = resolve)));

    const first = authCache.getProfile();
    const second = authCache.getProfile();
    // Let both calls get past their session lookups so they reach the
    // pendingRequests map while the profile fetch is still in flight.
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    expect(authCache.getCacheStats().pendingRequests).toBe(1);

    release({ data: profile, error: null });
    const [a, b] = await Promise.all([first, second]);

    expect(a).toBe(b);
    expect(a).toEqual({ ...profile, avatar_url: null, passport_points: null });
    expect(from).toHaveBeenCalledTimes(1);
    expect(authCache.getCacheStats().pendingRequests).toBe(0);
  });

  it("returns null when the profile fetch errors", async () => {
    signInAs("u1");
    respondWith({ data: null, error: { code: "PGRST116" } });

    expect(await authCache.getProfile()).toBeNull();
  });
});

describe("authCache.loadFromStorage", () => {
  const storedEntry = (overrides: Partial<Record<string, any>> = {}) => ({
    profile: { id: "u1", username: "owen", is_verified: true },
    timestamp: Date.now(),
    expiresAt: Date.now() + DAY,
    version: PROFILE_CACHE_VERSION,
    ...overrides,
  });

  it("joins an in-flight startup read before requesting the same profile", async () => {
    signInAs("u1");
    let release!: (value: string) => void;
    jest.mocked(AsyncStorage.getItem).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        })
    );
    const hydration = authCache.loadFromStorage();
    const profile = authCache.getProfile();
    await new Promise<void>((resolve) => setImmediate(resolve));
    release(JSON.stringify(storedEntry()));
    await hydration;
    await expect(profile).resolves.toMatchObject({
      id: "u1",
      username: "owen",
    });
    expect(from).not.toHaveBeenCalled();
  });

  it("ignores a startup read that crosses sign-out", async () => {
    signInAs("u1");
    let release!: (value: string) => void;
    jest.mocked(AsyncStorage.getItem).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        })
    );
    const hydration = authCache.loadFromStorage();
    const profile = authCache.getProfile();
    await new Promise<void>((resolve) => setImmediate(resolve));
    await authCache.clearProfileCache();
    release(JSON.stringify(storedEntry()));
    await hydration;
    await expect(profile).resolves.toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("hydrates a valid persisted profile so getProfile skips the network", async () => {
    await AsyncStorage.setItem(
      PROFILE_CACHE_KEY,
      JSON.stringify(storedEntry())
    );
    await authCache.loadFromStorage();

    signInAs("u1");
    expect(await authCache.getProfile()).toEqual({
      ...storedEntry().profile,
      avatar_url: null,
      passport_points: null,
    });
    expect(from).not.toHaveBeenCalled();
  });

  it("discards a persisted profile written by an older cache version", async () => {
    await AsyncStorage.setItem(
      PROFILE_CACHE_KEY,
      JSON.stringify(storedEntry({ version: PROFILE_CACHE_VERSION - 1 }))
    );
    await authCache.loadFromStorage();

    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(PROFILE_CACHE_KEY);
    expect(await AsyncStorage.getItem(PROFILE_CACHE_KEY)).toBeNull();
    expect(authCache.getCacheStats().hasProfile).toBe(false);
  });

  it("discards a persisted profile that lacks is_verified", async () => {
    const entry: any = storedEntry();
    delete entry.profile.is_verified;
    await AsyncStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(entry));
    await authCache.loadFromStorage();

    expect(await AsyncStorage.getItem(PROFILE_CACHE_KEY)).toBeNull();
    expect(authCache.getCacheStats().hasProfile).toBe(false);
  });

  it("discards an expired persisted profile", async () => {
    await AsyncStorage.setItem(
      PROFILE_CACHE_KEY,
      JSON.stringify(storedEntry({ expiresAt: Date.now() - 1 }))
    );
    await authCache.loadFromStorage();

    expect(await AsyncStorage.getItem(PROFILE_CACHE_KEY)).toBeNull();
    expect(authCache.getCacheStats().hasProfile).toBe(false);
  });
});

it("requests First Steps reconciliation only after a successful profile save", async () => {
  signInAs("u1");
  const single = jest.fn().mockResolvedValue({
    data: { id: "u1", username: "olive", is_verified: false, bio: "Hello" },
    error: null,
  });
  const query = { update: jest.fn(), eq: jest.fn(), select: jest.fn(), single };
  query.update.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.select.mockReturnValue(query);
  from.mockReturnValue(query);
  await expect(
    authCache.updateProfile({ bio: "Hello" })
  ).resolves.toMatchObject({ data: { bio: "Hello" } });
  expect(requestPassportReconciliation).toHaveBeenCalledTimes(1);
  single.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
  await authCache.updateProfile({ bio: "Other" });
  expect(requestPassportReconciliation).toHaveBeenCalledTimes(1);
});

describe("conditional avatar updates", () => {
  it.each([null, "u1/old.jpg"])(
    "checks the prior path %p and treats stale saves as conflicts",
    async (avatar_url) => {
      signInAs("u1");
      const query = {
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        is: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        maybeSingle: jest
          .fn()
          .mockResolvedValue({ status: 200, data: null, error: null }),
      };
      from.mockReturnValue(query);
      const result = await authCache.updateProfile(
        { avatar_url: "u1/new.jpg" },
        { id: "u1", avatar_url }
      );
      expect(query.eq).toHaveBeenCalledWith("id", "u1");
      expect(avatar_url === null ? query.is : query.eq).toHaveBeenCalledWith(
        "avatar_url",
        avatar_url
      );
      expect(result.error).toBeInstanceOf(AvatarConflictError);
      expect(requestPassportReconciliation).not.toHaveBeenCalled();
    }
  );

  it("never writes an old account's avatar to a new account", async () => {
    signInAs("u2");
    const result = await authCache.updateProfile(
      { avatar_url: "u1/new.jpg" },
      { id: "u1", avatar_url: null }
    );
    expect(result.error).toBe("Profile session changed");
    expect(from).not.toHaveBeenCalled();
  });
});
