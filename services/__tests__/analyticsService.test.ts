const mockPendingJourney = jest.fn(async (): Promise<unknown> => null);
jest.mock("@/services/venueSaveJourney", () => ({
  parseVenueJourney: jest.requireActual(
    "../../supabase/functions/_shared/venueJourney"
  ).parseVenueJourney,
  pendingVenueSave: () => mockPendingJourney(),
}));
type InvokeOptions = { body: Record<string, unknown> };
const mockInvoke = jest.fn<
  Promise<{ error: unknown }>,
  [string, InvokeOptions]
>(async () => ({ error: null }));
let mockUuidCall = 0;

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {
      version: "4.0.2",
      extra: { environment: "production" },
    },
  },
}));
jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
jest.mock("uuid", () => ({
  v4: () => {
    mockUuidCall += 1;
    return mockUuidCall === 1
      ? "44a7f3ce-074c-476c-9871-f1c95fa8db38"
      : "a2f349ab-c122-4514-bb32-48b31d13517e";
  },
}));
jest.mock("@/services/installationIdentity", () => ({
  getInstallationId: async () => "29d59fb5-daad-41ed-b484-b7f5bcaae402",
}));
jest.mock("@/utils/supabase", () => ({
  supabase: {
    functions: {
      invoke: (name: string, options: InvokeOptions) =>
        mockInvoke(name, options),
    },
  },
}));
jest.mock("@/utils/log", () => ({ log: jest.fn(), warn: jest.fn() }));
const mockLogMetaAppEvent = jest.fn();
jest.mock("@/services/metaAppEventsService", () => ({
  logMetaAppEvent: (event: string) => mockLogMetaAppEvent(event),
}));

import AnalyticService from "@/services/analyticsService";

beforeEach(() => {
  jest.clearAllMocks();
});

it("sends only the event name and privacy-safe app metadata", async () => {
  await expect(
    AnalyticService.capture("follow_user", {
      targetUserId: "private-user-id",
      targetUsername: "private-username",
    })
  ).resolves.toBe(true);

  expect(mockInvoke).toHaveBeenCalledWith("app-events", {
    body: {
      id: "44a7f3ce-074c-476c-9871-f1c95fa8db38",
      installationId: "29d59fb5-daad-41ed-b484-b7f5bcaae402",
      sessionId: "a2f349ab-c122-4514-bb32-48b31d13517e",
      event: "follow_user",
      platform: "ios",
      appVersion: "4.0.2",
      appEnvironment: "production",
    },
  });
  expect(mockInvoke.mock.calls[0]?.[1]?.body).not.toHaveProperty(
    "targetUserId"
  );
  expect(mockInvoke.mock.calls[0]?.[1]?.body).not.toHaveProperty(
    "targetUsername"
  );
});

it("contains delivery failures and reports false to observable callers", async () => {
  mockInvoke.mockResolvedValueOnce({ error: new Error("offline") });

  await expect(AnalyticService.capture("login")).resolves.toBe(false);
});

it("forwards the event name, without properties, to Meta app events", async () => {
  await AnalyticService.capture("new_review", { reviewId: "private-review" });

  expect(mockLogMetaAppEvent).toHaveBeenCalledWith("new_review");
});

it("isolates SDK exceptions from onboarding actions", async () => {
  mockLogMetaAppEvent.mockImplementationOnce(() => {
    throw new Error("SDK unavailable");
  });
  await expect(AnalyticService.capture("onboarding_completed")).resolves.toBe(
    true
  );
  expect(mockInvoke).toHaveBeenCalled();
});
it("uses the auth callback token without adding it to the event body", async () => {
  await AnalyticService.capture("auth_signed_in", undefined, "test-token");
  expect(mockInvoke).toHaveBeenCalledWith("app-events", {
    headers: { Authorization: "Bearer test-token" },
    body: expect.objectContaining({ event: "auth_signed_in" }),
  });
  expect(JSON.stringify(mockInvoke.mock.calls[0][1].body)).not.toContain(
    "test-token"
  );
});

it("sends only validated venue context, without arbitrary properties", async () => {
  const journey = {
    journeyId: "ac100000-0000-4000-8000-000000000001",
    venueId: "42",
    journeySource: "shared_venue",
  };
  await AnalyticService.capture("venue_save_requested", {
    ...journey,
    email: "private",
  });
  expect(mockInvoke).toHaveBeenCalledWith("app-events", {
    body: expect.objectContaining({ journey }),
  });
  expect(JSON.stringify(mockInvoke.mock.calls[0][1].body)).not.toContain(
    "private"
  );
});

it("links successful auth and onboarding to the persisted save journey", async () => {
  const journey = {
    journeyId: "ac100000-0000-4000-8000-000000000001",
    venueId: "42",
    journeySource: "venue",
  };
  mockPendingJourney
    .mockResolvedValueOnce(journey)
    .mockResolvedValueOnce(journey);
  await AnalyticService.capture("auth_signed_in", undefined, "token");
  await AnalyticService.capture("onboarding_completed");
  expect(mockInvoke.mock.calls.map((call) => call[1].body.journey)).toEqual([
    journey,
    journey,
  ]);
});
