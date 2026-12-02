const mockRpc = jest.fn(async () => ({ data: "auth_signup", error: null }));
const mockInsert = jest.fn(async (_row: Record<string, unknown>) => ({
  error: null as { code: string } | null,
}));
const mockGetUser = jest.fn(async () => ({
  data: { user: { id: "verified-member" } },
}));
let handler: (request: Request) => Promise<Response>;
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: mockGetUser },
    rpc: mockRpc,
    from: () => ({ insert: mockInsert }),
  }),
}));

beforeAll(() => {
  Object.assign(globalThis, {
    Deno: {
      env: { get: () => "test-only" },
      serve: (callback: typeof handler) => {
        handler = callback;
      },
    },
  });
  require("./index");
});
afterAll(() => {
  Reflect.deleteProperty(globalThis, "Deno");
});
beforeEach(() => {
  mockRpc.mockClear();
  mockGetUser.mockClear();
  mockInsert.mockClear();
  mockInsert.mockResolvedValue({ error: null });
});
const body = {
  id: "4a417008-b238-41c9-83da-6cab50032694",
  installationId: "4a417008-b238-41c9-83da-6cab50032695",
  sessionId: "4a417008-b238-41c9-83da-6cab50032696",
  event: "screen_home",
  platform: "ios",
  appEnvironment: "development",
};
const request = (event: string) =>
  new Request("https://example.test/app-events", {
    method: "POST",
    headers: {
      authorization: "Bearer test-only",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      ...body,
      event,
      user_id: "forged-member",
      query: "private search",
      pathname: "/users/private-name",
    }),
  });
it.each([
  "screen_home",
  "screen_passport",
  "discover_golden_glass_open",
  "favorite_saved",
  "directory_search",
  "index_generate",
])("accepts %s without arbitrary client properties", async (event) => {
  expect((await handler(request(event))).status).toBe(200);
  const row = mockInsert.mock.calls[0][0];
  expect(row).toMatchObject({
    event_name: event,
    user_id: "verified-member",
    app_environment: "development",
  });
  expect(row).not.toHaveProperty("query");
  expect(row).not.toHaveProperty("pathname");
});
it("rejects admin and unknown event names", async () => {
  expect((await handler(request("page_dashboard"))).status).toBe(400);
  expect((await handler(request("arbitrary_private_text"))).status).toBe(400);
  expect(mockInsert).not.toHaveBeenCalled();
});
it("acknowledges duplicate event IDs without a second stored event", async () => {
  mockInsert.mockResolvedValueOnce({ error: { code: "23505" } });
  expect((await handler(request("screen_home"))).status).toBe(200);
});

const authSessionId = "4a417008-b238-41c9-83da-6cab50032697";
const authRequest = (sessionId: unknown = authSessionId) => {
  const req = request("auth_signed_in");
  req.headers.set(
    "authorization",
    `Bearer header.${btoa(JSON.stringify({ session_id: sessionId }))}.signature`
  );
  return req;
};
it.each(["auth_signup", "auth_login", "auth_unclassified"])(
  "stores server-classified %s with the verified auth session",
  async (classification) => {
    mockRpc.mockResolvedValueOnce({ data: classification, error: null });
    expect((await handler(authRequest())).status).toBe(200);
    expect(mockRpc).toHaveBeenCalledWith("classify_app_auth_session", {
      p_user_id: "verified-member",
      p_session_id: authSessionId,
    });
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: classification,
        auth_session_id: authSessionId,
        user_id: "verified-member",
      })
    );
  }
);
it("rejects spoofed acquisition classifications and malformed sessions", async () => {
  for (const event of ["auth_signup", "auth_login", "auth_unclassified"]) {
    expect((await handler(request(event))).status).toBe(400);
  }
  expect((await handler(authRequest("not-a-uuid"))).status).toBe(401);
  expect((await handler(request("auth_signed_in"))).status).toBe(401);
  expect(mockInsert).not.toHaveBeenCalled();
});
it("requires a verified user for authentication events", async () => {
  mockGetUser.mockResolvedValueOnce({ data: { user: null } } as never);
  expect((await handler(authRequest())).status).toBe(401);
  expect(mockRpc).not.toHaveBeenCalled();
  expect(mockInsert).not.toHaveBeenCalled();
});
it("rejects sessions which do not belong to the verified user", async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: null } as never);
  expect((await handler(authRequest())).status).toBe(401);
  expect(mockInsert).not.toHaveBeenCalled();
});
it.each([
  "onboarding_profile_opened",
  "onboarding_profile_save_started",
  "onboarding_profile_saved",
  "onboarding_profile_save_failed",
  "onboarding_profile_validation_failed",
  "home_city_onboarding_save_started",
  "home_city_onboarding_save_failed",
  "onboarding_terms_opened",
  "onboarding_terms_accept_started",
  "onboarding_terms_accept_failed",
  "onboarding_terms_decline_requested",
  "onboarding_terms_declined",
  "onboarding_terms_decline_failed",
  "onboarding_quit_requested",
  "onboarding_quit_completed",
  "onboarding_quit_failed",
])("accepts onboarding stage/outcome %s", async (event) => {
  expect((await handler(request(event))).status).toBe(200);
  expect(mockInsert).toHaveBeenCalledWith(
    expect.objectContaining({ event_name: event })
  );
});
