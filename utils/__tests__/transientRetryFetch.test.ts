import { createClient } from "@supabase/supabase-js";
import {
  createTransientRetryFetch,
  postgrestOptions,
} from "@/utils/transientRetryFetch";

const url = "https://example.supabase.co";
const setup = (statuses: number[], body = "null") => {
  const fetchImpl = jest.fn(async () => {
    const status = statuses.shift() ?? 200;
    return new Response(status >= 500 ? "" : body, { status });
  });
  const client = createClient(url, "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    db: postgrestOptions,
    global: {
      fetch: createTransientRetryFetch({ supabaseUrl: url, fetchImpl }),
    },
  });
  return { client, fetchImpl };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("recovers profile favorites after an empty gateway timeout", async () => {
  const { client, fetchImpl } = setup([504, 200], "[]");
  const pending = client
    .rpc("get_profile_favorites", {
      p_profile_id: "member",
      p_before_time: null,
      p_before_id: null,
    })
    .then((r) => r);
  await jest.runAllTimersAsync();
  expect(await pending).toMatchObject({ data: [], error: null });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  expect(fetchImpl.mock.calls[1]).toEqual(fetchImpl.mock.calls[0]);
});

it.each(["following_id", "follower_id"])(
  "recovers the HEAD follower count filtered by %s",
  async (column) => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 504 }))
      .mockResolvedValueOnce(
        new Response(null, {
          status: 200,
          headers: { "content-range": "0-0/7" },
        })
      );
    const client = createClient(url, "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      db: postgrestOptions,
      global: {
        fetch: createTransientRetryFetch({ supabaseUrl: url, fetchImpl }),
      },
    });
    const pending = client
      .from("followers")
      .select("*", { count: "exact", head: true })
      .eq(column, "member")
      .then((r) => r);
    await jest.runAllTimersAsync();
    expect(await pending).toMatchObject({ count: 7, error: null });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1]).toEqual(fetchImpl.mock.calls[0]);
  }
);

it.each(["register_push_token", "mark_activity_seen_through"])(
  "recovers %s from an empty 504 without changing the payload",
  async (name) => {
    const { client, fetchImpl } = setup([504, 200]);
    const pending = client.rpc(name, { value: "original" }).then((r) => r);
    await jest.runAllTimersAsync();
    expect((await pending).error).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1]).toEqual(fetchImpl.mock.calls[0]);
  }
);

it("recovers Martini types after two gateway failures", async () => {
  const { client, fetchImpl } = setup(
    [504, 503, 200],
    '[{"id":1,"name":"Dry"}]'
  );
  const pending = client
    .from("types")
    .select("id, name")
    .then((r) => r);
  await jest.runAllTimersAsync();
  expect((await pending).data).toEqual([{ id: 1, name: "Dry" }]);
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

it("returns persistent failures to the existing error handler", async () => {
  const { client, fetchImpl } = setup([504, 504, 504, 200]);
  const pending = client
    .from("types")
    .select()
    .then((r) => r);
  await jest.runAllTimersAsync();
  expect(await pending).toMatchObject({
    status: 504,
    error: expect.anything(),
  });
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

it.each([400, 401, 403, 500])("does not retry HTTP %s", async (status) => {
  const { client, fetchImpl } = setup([status, 200]);
  const pending = client
    .from("types")
    .select()
    .then((r) => r);
  await jest.runAllTimersAsync();
  expect((await pending).status).toBe(status);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it("does not replay non-idempotent writes", async () => {
  const { client, fetchImpl } = setup([504, 200]);
  const pending = client
    .rpc("publish_review", { body: "review" })
    .then((r) => r);
  await jest.runAllTimersAsync();
  expect((await pending).status).toBe(504);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it("stops retries when the caller cancels during backoff", async () => {
  const { client, fetchImpl } = setup([504, 200]);
  const controller = new AbortController();
  const pending = client
    .from("types")
    .select()
    .abortSignal(controller.signal)
    .then((r) => r);
  await jest.advanceTimersByTimeAsync(0);
  controller.abort();
  await jest.runAllTimersAsync();
  await pending;
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it.each([
  ["https://other.test/rest/v1/types", "GET"],
  [`${url}/rest/v1/rpc/get_member_passport_v1`, "POST"],
  [`${url}/rest/v1/rpc/get_my_passport_v1`, "POST"],
  [`${url}/rest/v1/rpc/publish_review_v3`, "POST"],
  [`${url}/rest/v1/rpc/update_review_v3`, "POST"],
  [`${url}/storage/v1/object/review_images/a`, "POST"],
  [`${url}/storage/v1/object/upload/sign/review_images/a`, "POST"],
  [`${url}/rest/v1/profiles`, "PATCH"],
  [`${url}/auth/v1/token`, "POST"],
  [`${url}/rest/v1/types`, "POST"],
  [`${url}/functions/v1/app-events`, "POST"],
  [`${url}/rest/v1/followers`, "POST"],
  [`${url}/rest/v1/followers`, "DELETE"],
  [`${url}/rest/v1/rpc/set_location_favorite`, "POST"],
  ["https://other.test/rest/v1/rpc/get_profile_favorites", "POST"],
])(
  "does not replay outside the safe operation list (%s %s)",
  async (target, method) => {
    const fetchImpl = jest.fn(async () => new Response("", { status: 504 }));
    const retryFetch = createTransientRetryFetch({
      supabaseUrl: url,
      fetchImpl,
    });
    const pending = retryFetch(target, { method });
    await jest.runAllTimersAsync();
    expect((await pending).status).toBe(504);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  }
);

it("backs off before retrying a bad gateway response", async () => {
  const { client, fetchImpl } = setup([502, 200]);
  const pending = client
    .from("types")
    .select()
    .then((r) => r);
  await jest.advanceTimersByTimeAsync(299);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(1);
  expect((await pending).error).toBeNull();
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it.each([
  "get_activity_unseen_count",
  "get_discover_profiles_page_v1",
  "get_feed_page_v1",
  "get_location_favorite",
  "get_app_release_policy_v1",
])("recovers read RPC %s", async (name) => {
  const { client, fetchImpl } = setup([504, 200], "[]");
  const result = client.rpc(name, {}).then((r) => r);
  await jest.runAllTimersAsync();
  expect((await result).error).toBeNull();
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it.each(["spirits", "profiles"])(
  "recovers %s reads after an empty 504",
  async (table) => {
    const { client, fetchImpl } = setup([504, 200], "[]");
    const result = client
      .from(table)
      .select()
      .then((r) => r);
    await jest.runAllTimersAsync();
    expect((await result).error).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  }
);

it("recovers batch signing without replaying uploads", async () => {
  const { client, fetchImpl } = setup(
    [504, 200],
    '[{"path":"example.jpg","signedURL":"/test"}]'
  );
  const result = client.storage
    .from("review_images")
    .createSignedUrls(["example.jpg"], 7200);
  await jest.runAllTimersAsync();
  expect((await result).data?.[0].signedUrl).toContain("/test");
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it.each([503, 520])(
  "bounds SDK and app retries together for %s",
  async (code) => {
    const { client, fetchImpl } = setup(Array(15).fill(code));
    const result = client
      .from("types")
      .select()
      .then((r) => r);
    await jest.runAllTimersAsync();
    expect((await result).status).toBe(code);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  }
);

it("aborts a stalled read within one total budget including backoff", async () => {
  let signal: AbortSignal | null | undefined;
  let first = true;
  const fetchImpl = jest.fn(
    async (_input: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal;
      if (first) {
        first = false;
        return new Response("", { status: 504 });
      }
      return new Promise<Response>(() => {});
    }
  );
  const read = createTransientRetryFetch({ supabaseUrl: url, fetchImpl });
  const pending = read(url + "/rest/v1/types").catch((e) => e);
  await jest.advanceTimersByTimeAsync(18000);
  expect(signal?.aborted).toBe(true);
  expect(await pending).toMatchObject({ name: "TimeoutError" });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  expect(jest.getTimerCount()).toBe(0);
});
it("cancels an active request even when the transport ignores the signal", async () => {
  const controller = new AbortController();
  const fetchImpl = jest.fn(() => new Promise<Response>(() => {}));
  const read = createTransientRetryFetch({ supabaseUrl: url, fetchImpl });
  const pending = read(url + "/rest/v1/spirits", { signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await expect(
    read(url + "/rest/v1/spirits", { signal: controller.signal })
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});
it("respects a long Retry-After without a premature replay", async () => {
  const fetchImpl = jest.fn(
    async () =>
      new Response("", { status: 503, headers: { "Retry-After": "60" } })
  );
  const read = createTransientRetryFetch({ supabaseUrl: url, fetchImpl });
  const pending = read(url + "/rest/v1/types");
  await jest.runAllTimersAsync();
  expect((await pending).status).toBe(503);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});
