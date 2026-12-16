import { Platform } from "react-native";
import analytics from "@/services/analyticsService";
import { shareLocationLink, publicLocationUrl } from "../locationShare";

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
  it.each([
    ["ios", "sms:&body=", "message"],
    ["android", "sms:?body=", "message"],
    ["ios", "whatsapp://send?text=", "whatsapp"],
    ["android", "whatsapp://send?text=", "whatsapp"],
  ] as const)(
    "sends only the venue link on %s via %s",
    async (os, prefix, destination) => {
      const platform = jest.replaceProperty(Platform, "OS", os);
      try {
        await shareLocationLink({ id: 42, name: "Dovetail" }, destination);
        expect(jest.mocked(openShareUrl).mock.calls[0][0]).toBe(
          prefix + encodeURIComponent("https://tinitimeclub.com/p/42")
        );
      } finally {
        platform.restore();
      }
    }
  );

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
  await shareLocationLink({ id: 42, name: "Dovetail" }, "copy_link");
  expect(copyShareText).toHaveBeenCalledWith("https://tinitimeclub.com/p/42");
  expect(recordLocationShare).toHaveBeenCalledWith(42, "copy_link", "copied");
});
it("records an unavailable destination without a successful share", async () => {
  jest.mocked(openShareUrl).mockResolvedValue(false);
  await shareLocationLink({ id: 42, name: "Dovetail" }, "message");
  expect(recordLocationShare).toHaveBeenCalledWith(
    42,
    "message",
    "unavailable"
  );
});
it("records the Instagram clipboard handoff", async () => {
  jest.mocked(copyShareText).mockResolvedValue(true);
  jest.mocked(openShareUrl).mockResolvedValue(true);
  await shareLocationLink({ id: 42, name: "Dovetail" }, "instagram_story");
  expect(copyShareText).toHaveBeenCalledWith("https://tinitimeclub.com/p/42");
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
  await shareLocationLink({ id: 42, name: "Dovetail", journey }, "copy_link");
  expect(analytics.capture).toHaveBeenCalledWith("share_location", journey);
});

it("does not attach a different venue's journey", async () => {
  jest.mocked(copyShareText).mockResolvedValue(true);
  await shareLocationLink(
    {
      id: 42,
      name: "Dovetail",
      journey: {
        journeyId: "123e4567-e89b-42d3-a456-426614174000",
        venueId: "99",
        journeySource: "favorites_own",
      },
    },
    "copy_link"
  );
  expect(analytics.capture).toHaveBeenCalledWith("share_location", {});
});
