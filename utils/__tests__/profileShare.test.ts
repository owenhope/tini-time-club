import { Linking, Platform } from "react-native";
import { publicProfileUrl } from "@/utils/profileShare";
import { shareLink } from "@/utils/shareLink";

jest.mock("react-native", () => ({
  Alert: { alert: jest.fn() },
  Linking: { openURL: jest.fn() },
  Platform: { OS: "ios" },
}));

const member = { username: "Club_Member", is_public: true };
it.each([
  null,
  { username: "member" },
  { ...member, is_public: false },
  { ...member, deleted: true },
  { ...member, username: "" },
])("does not offer an unavailable profile link", (profile) => {
  expect(publicProfileUrl(profile)).toBeNull();
});

it.each([
  ["ios", "message", "sms:&body="],
  ["android", "message", "sms:?body="],
  ["ios", "whatsapp", "whatsapp://send?text="],
  ["android", "whatsapp", "whatsapp://send?text="],
] as const)(
  "sends only the profile link on %s via %s",
  async (os, destination, prefix) => {
    const platform = jest.replaceProperty(Platform, "OS", os);
    try {
      const url = publicProfileUrl(member);
      if (!url) throw new Error("Expected public profile URL");
      await shareLink(url, destination, "Profile");
      expect(Linking.openURL).toHaveBeenLastCalledWith(
        prefix + encodeURIComponent("https://tinitimeclub.com/u/Club_Member")
      );
    } finally {
      platform.restore();
    }
  }
);
