import analytics from "@/services/analyticsService";
import {
  copyLocationLink,
  shareLocationViaMessage,
  shareLocationViaInstagram,
  locationShareText,
  publicLocationUrl,
} from "../locationShare";

jest.mock("react-native", () => ({
  Alert: { alert: jest.fn() },
  Linking: {},
  Platform: { OS: "ios" },
  Share: {},
}));

jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(),
}));

jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: jest.fn() },
}));

describe("location sharing", () => {
  it("uses the location name in the share copy", () => {
    expect(locationShareText({ id: 42, name: "Dovetail" })).toBe(
      "Check out Dovetail on Tini Time Club."
    );
  });

  it("builds the public location preview URL", () => {
    expect(publicLocationUrl("42")).toBe("https://tinitimeclub.com/p/42");
  });
});

jest.mock("@/services/shareTrackingService", () => ({
  recordLocationShare: jest.fn(),
}));

import { recordLocationShare } from "@/services/shareTrackingService";
import { copyShareText, openShareUrl } from "@/utils/shareDestinations";
jest.mock("@/utils/shareDestinations", () => ({
  ...jest.requireActual("@/utils/shareDestinations"),
  copyShareText: jest.fn(),
  openShareUrl: jest.fn(),
}));
beforeEach(() => jest.clearAllMocks());
it("records a copied location link", async () => {
  jest.mocked(copyShareText).mockResolvedValue(true);
  await copyLocationLink({ id: 42, name: "Dovetail" });
  expect(recordLocationShare).toHaveBeenCalledWith(42, "copy_link", "copied");
});
it("records an unavailable destination without a successful share", async () => {
  jest.mocked(openShareUrl).mockResolvedValue(false);
  await shareLocationViaMessage({ id: 42, name: "Dovetail" });
  expect(recordLocationShare).toHaveBeenCalledWith(
    42,
    "message",
    "unavailable"
  );
});
it("records the Instagram clipboard handoff", async () => {
  jest.mocked(copyShareText).mockResolvedValue(true);
  jest.mocked(openShareUrl).mockResolvedValue(true);
  await shareLocationViaInstagram(
    { id: 42, name: "Dovetail" },
    "instagram_story"
  );
  expect(recordLocationShare).toHaveBeenCalledWith(
    42,
    "instagram_story",
    "opened_with_clipboard"
  );
});

it("retains the Favorites journey on a share handoff", async () => {
  const journey = {
    journeyId: "123e4567-e89b-42d3-a456-426614174000",
    venueId: "42",
    journeySource: "favorites_own" as const,
  };
  jest.mocked(copyShareText).mockResolvedValue(true);
  await copyLocationLink({ id: 42, name: "Dovetail", journey });
  expect(analytics.capture).toHaveBeenCalledWith("share_location", journey);
});

it("does not attach a different venue's journey", async () => {
  jest.mocked(copyShareText).mockResolvedValue(true);
  await copyLocationLink({
    id: 42,
    name: "Dovetail",
    journey: {
      journeyId: "123e4567-e89b-42d3-a456-426614174000",
      venueId: "99",
      journeySource: "favorites_own",
    },
  });
  expect(analytics.capture).toHaveBeenCalledWith("share_location", {});
});
