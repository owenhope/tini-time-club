import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { AppState, ScrollView, type AppStateStatus } from "react-native";
import Onboarding from "../onboarding";
import { Button, Input } from "@/components/shared";
import HomeCityPicker from "@/components/profile/HomeCityPicker";
import { ProfileProvider } from "@/context/profile-context";
import { saveOnboardingStep } from "@/services/onboardingProgress";

const mockProgressStorage = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockProgressStorage.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mockProgressStorage.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mockProgressStorage.delete(key);
  },
}));

const mockAvailable = jest.fn(async () => true);
const mockDecline = jest.fn(async () => {});
const mockDelete = jest.fn(async () => {});
const mockReplace = jest.fn();
const mockRouter = { replace: mockReplace };
let mockPreview: string | undefined;
let mockProfile = {
  id: "member",
  username: "",
  eula_accepted: false,
  home_city: null as unknown,
};
let mockAuthListener: (event: string, session: unknown) => void;
const mockReadProfile = jest.fn(async () => mockProfile);
const mockDetect = jest.fn();
const mockSaveCity = jest.fn();
const mockStateListeners = new Set<(state: AppStateStatus) => void>();
jest.mock("@/utils/username", () => ({ getUsernameError: () => null }));
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ previewStep: mockPreview }),
}));
jest.mock("@/utils/authCache", () => ({
  __esModule: true,
  default: {
    getProfile: () => mockReadProfile(),
    clearProfileCache: async () => {},
    updateProfile: async (updates: object) => {
      mockProfile = { ...mockProfile, ...updates };
      return { data: mockProfile };
    },
  },
}));
jest.mock("@/services/pushNotificationService", () => ({
  unregisterPushNotificationsAsync: async () => {},
}));
jest.mock("@/context/passport-toast-context", () => ({
  PassportToastContext: jest
    .requireActual("react")
    .createContext({ showPassportStamps: jest.fn() }),
}));
jest.mock("@/components/shared/AppText", () => "AppText");
jest.mock("@/components/shared/Button", () => "Button");
jest.mock(
  "@/components/shared/LocationSearchField",
  () => "LocationSearchField"
);
jest.mock("@/components/shared/selection-row-styles", () => ({
  useSelectionRowStyles: () => ({}),
}));
jest.mock("@/services/homeCityService", () => ({
  cityLabel: () => "Vancouver, BC, Canada",
  createCitySession: () => "session",
  detectHomeCity: () => mockDetect(),
  saveHomeCity: (...args: unknown[]) => mockSaveCity(...args),
  searchCities: async () => [],
  selectCity: jest.fn(),
  hasHomeCityLocationPermission: async () => true,
  HomeCityPermissionDeniedError: class extends Error {},
}));
jest.mock("@/components/shared", () => ({
  AppText: "AppText",
  Avatar: "Avatar",
  AvatarRing: "AvatarRing",
  Button: "Button",
  Input: "Input",
}));

jest.mock("@/components/nav/AppHeader", () => "AppHeader");
jest.mock("@/theme", () => ({
  makeStyles: () => () => ({}),
  useTheme: () => ({ colors: {} }),
}));
jest.mock("@/components/shared/icons", () => ({ Ionicons: "Ionicons" }));
jest.mock("expo-image-picker", () => ({}));
jest.mock("expo-image-manipulator", () => ({}));
jest.mock("expo-file-system", () => ({}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock("@/utils/supabase", () => ({
  supabase: {
    auth: {
      signOut: async () => ({ error: null }),
      onAuthStateChange: (cb: typeof mockAuthListener) => {
        mockAuthListener = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
  },
}));
jest.mock("@/utils/signOut", () => ({ clearUserCaches: async () => {} }));
jest.mock("@/utils/authTelemetry", () => ({
  runExpectedSignOut: (_: string, action: () => Promise<unknown>) => action(),
}));
jest.mock("@/services/visitor-session", () => ({
  consumePendingMembershipReturn: async () => null,
}));
jest.mock("@/services/accountService", () => ({
  deleteCurrentAccount: () => mockDelete(),
}));
jest.mock("@/services/onboardingService", () => ({
  isUsernameAvailable: () => mockAvailable(),
  signOutAfterDecliningTerms: () => mockDecline(),
}));
jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: jest.fn(async () => true) },
}));
jest.mock("@/utils/log", () => ({ reportError: jest.fn() }));

const city = {
  name: "Vancouver",
  region: "BC",
  country: "Canada",
  source: "device",
  place_id: null,
};
let tree: ReactTestRenderer;
const app = () => (
  <ProfileProvider>
    <Onboarding />
  </ProfileProvider>
);
const button = (title: string) =>
  tree.root.findAllByType(Button).find((node) => node.props.title === title)!;
async function enterCity() {
  await act(async () =>
    tree.root.findByType(Input).props.onChangeText("test_member")
  );
  await act(async () => jest.advanceTimersByTime(450));
  await act(async () => button("Create profile").props.onPress());
  expect(tree.root.findAllByType(HomeCityPicker)).toHaveLength(1);
}
beforeEach(async () => {
  jest.clearAllMocks();
  mockProgressStorage.clear();
  jest.useFakeTimers();
  mockPreview = undefined;
  mockProfile = {
    id: "member",
    username: "",
    eula_accepted: false,
    home_city: null,
  };
  mockReadProfile.mockImplementation(async () => mockProfile);
  mockDetect.mockResolvedValue(city);
  mockSaveCity.mockImplementation(async (value) => {
    mockProfile = { ...mockProfile, home_city: value };
    return [];
  });
  mockStateListeners.clear();
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_event, listener) => {
      mockStateListeners.add(listener);
      return { remove: () => mockStateListeners.delete(listener) };
    });
  await act(async () => {
    tree = create(app());
  });
});
afterEach(() => {
  act(() => tree.unmount());
  jest.useRealTimers();
});
it("ordinary background/resume keeps the detected city and allows Skip", async () => {
  await enterCity();
  await act(async () => {
    for (const fn of mockStateListeners) {
      fn("background");
      fn("active");
    }
  });
  expect(mockDetect).toHaveBeenCalledTimes(1);
  await act(async () => button("Skip").props.onPress());
  expect(button("I Agree")).toBeDefined();
  expect(mockSaveCity).not.toHaveBeenCalled();
});
it("Continue saves the city and reaches Terms", async () => {
  await enterCity();
  await act(async () => button("Continue").props.onPress());
  expect(mockSaveCity).toHaveBeenCalledWith(city, "onboarding");
  expect(button("I Agree")).toBeDefined();
});
it.each(["success", "failure"])(
  "Skip works during detection and ignores a late %s after reopening",
  async (outcome) => {
    let resolve!: (value: typeof city) => void;
    let reject!: (error: Error) => void;
    mockDetect.mockImplementationOnce(
      () =>
        new Promise((res, rej) => {
          resolve = res;
          reject = rej;
        })
    );
    await enterCity();
    expect(button("Skip").props.disabled).toBe(false);
    await act(async () => button("Skip").props.onPress());
    expect(button("I Agree")).toBeDefined();
    await act(async () => {
      if (outcome === "success") resolve(city);
      else reject(new Error("Location unavailable"));
    });
    expect(mockSaveCity).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
    await act(async () => {
      tree = create(app());
    });
    expect(button("I Agree")).toBeDefined();
    expect(button("I Agree").props.disabled).toBe(true);
    expect(mockDetect).toHaveBeenCalledTimes(1);
  }
);
it("same-account auth re-emissions must not restart city detection", async () => {
  await enterCity();
  for (let i = 0; i < 3; i++) {
    let resolve!: (value: typeof mockProfile) => void;
    mockReadProfile.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        })
    );
    await act(async () => {
      mockAuthListener("SIGNED_IN", { user: { id: "member" } });
    });
    await act(async () => resolve(mockProfile));
  }
  expect(mockDetect).toHaveBeenCalledTimes(1);
});
it("keeps Skip blocked until a pending city save finishes", async () => {
  await enterCity();
  let finish!: (stamps: []) => void;
  mockSaveCity.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  await act(async () => button("Continue").props.onPress());
  expect(button("Skip").props.disabled).toBe(true);
  await act(async () => button("Skip").props.onPress());
  expect(button("I Agree")).toBeUndefined();
  await act(async () => finish([]));
  expect(button("I Agree")).toBeDefined();
});
it("a full reopen resumes Home City after profile setup", async () => {
  await enterCity();
  await act(async () => tree.unmount());
  await act(async () => {
    tree = create(app());
  });
  expect(tree.root.findAllByType(HomeCityPicker)).toHaveLength(1);
  expect(button("Create profile")).toBeUndefined();
});
it.each(["Skip", "Continue"])(
  "a full reopen resumes Terms after %s",
  async (action) => {
    await enterCity();
    await act(async () => button(action).props.onPress());
    await act(async () => tree.unmount());
    await act(async () => {
      tree = create(app());
    });
    expect(button("I Agree")).toBeDefined();
    expect(button("I Agree").props.disabled).toBe(true);
    expect(tree.root.findAllByType(HomeCityPicker)).toHaveLength(0);
  }
);

it("token refresh alone does not restart detection", async () => {
  await enterCity();
  await act(async () =>
    mockAuthListener("TOKEN_REFRESHED", { user: { id: "member" } })
  );
  expect(mockDetect).toHaveBeenCalledTimes(1);
  await act(async () => button("Continue").props.onPress());
  expect(button("I Agree")).toBeDefined();
});
it("Skip remains available during a same-account background profile read", async () => {
  await enterCity();
  let resolve!: (value: typeof mockProfile) => void;
  mockReadProfile.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      })
  );
  await act(async () =>
    mockAuthListener("SIGNED_IN", { user: { id: "member" } })
  );
  expect(button("Skip").props.disabled).toBe(false);
  await act(async () => button("Skip").props.onPress());
  await act(async () => resolve(mockProfile));
  expect(button("I Agree")).toBeDefined();
  expect(mockDetect).toHaveBeenCalledTimes(1);
  expect(mockSaveCity).not.toHaveBeenCalled();
});

it("finishes onboarding after resuming Terms and clears the checkpoint", async () => {
  await enterCity();
  await act(async () => button("Skip").props.onPress());
  await act(async () => tree.unmount());
  await act(async () => {
    tree = create(app());
  });
  expect(button("I Agree").props.disabled).toBe(true);
  const terms = tree.root
    .findAllByType(ScrollView)
    .find((node) => node.props.onScroll)!;
  await act(async () =>
    terms.props.onScroll({
      nativeEvent: {
        layoutMeasurement: { height: 500 },
        contentOffset: { y: 500 },
        contentSize: { height: 1000 },
      },
    })
  );
  expect(button("I Agree").props.disabled).toBe(false);
  await act(async () => button("I Agree").props.onPress());
  expect(mockProfile.eula_accepted).toBe(true);
  expect(mockReplace).toHaveBeenCalled();
  expect(mockProgressStorage.size).toBe(0);
});

it("does not restore another account's Terms checkpoint", async () => {
  await enterCity();
  await act(async () => button("Skip").props.onPress());
  mockProfile = {
    id: "other-member",
    username: "",
    eula_accepted: false,
    home_city: null,
  };
  await act(async () =>
    mockAuthListener("SIGNED_IN", { user: { id: "other-member" } })
  );
  expect(button("Create profile")).toBeDefined();
  expect(button("I Agree")).toBeUndefined();
});

it.each([false, true])(
  "uses saved profile progress without a checkpoint (city: %s)",
  async (hasCity) => {
    await act(async () => tree.unmount());
    mockProfile = {
      ...mockProfile,
      username: "existing_member",
      home_city: hasCity ? city : null,
    };
    await act(async () => {
      tree = create(app());
    });
    if (hasCity) expect(button("I Agree")).toBeDefined();
    else expect(tree.root.findAllByType(HomeCityPicker)).toHaveLength(1);
    expect(button("Create profile")).toBeUndefined();
  }
);

it("a stale Terms checkpoint cannot bypass a missing username", async () => {
  await act(async () => tree.unmount());
  await saveOnboardingStep(mockProfile.id, 3);
  await act(async () => {
    tree = create(app());
  });
  expect(button("Create profile")).toBeDefined();
  expect(button("I Agree")).toBeUndefined();
});

it("ignores an invalid stored checkpoint and uses saved profile state", async () => {
  await act(async () => tree.unmount());
  await saveOnboardingStep(mockProfile.id, 3);
  for (const key of mockProgressStorage.keys())
    mockProgressStorage.set(key, "invalid");
  mockProfile = { ...mockProfile, username: "existing_member" };
  await act(async () => {
    tree = create(app());
  });
  expect(tree.root.findAllByType(HomeCityPicker)).toHaveLength(1);
  expect(button("I Agree")).toBeUndefined();
});
