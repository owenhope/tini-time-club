import { Linking, Platform } from "react-native";
import {
  logReviewShare,
  shareReviewViaMessage,
  shareReviewViaWhatsApp,
} from "../reviewShare";
import { supabase } from "@/utils/supabase";
import { requestPassportReconciliation } from "@/utils/passport-reconciliation-events";

jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: jest.fn(async () => true) },
}));

jest.mock("react-native", () => ({
  Alert: {},
  Linking: { openURL: jest.fn() },
  Platform: { OS: "ios" },
  Share: {},
}));

jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(),
}));

jest.mock("@/utils/supabase", () => ({
  supabase: { rpc: jest.fn() },
}));
jest.mock("@/utils/passport-reconciliation-events", () => ({
  requestPassportReconciliation: jest.fn(),
}));

describe("review sharing", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (supabase.rpc as jest.Mock).mockResolvedValue({ error: null });
  });

  it.each([
    ["ios", "sms:&body=", shareReviewViaMessage],
    ["android", "sms:?body=", shareReviewViaMessage],
    ["ios", "whatsapp://send?text=", shareReviewViaWhatsApp],
    ["android", "whatsapp://send?text=", shareReviewViaWhatsApp],
  ] as const)(
    "sends only the review link on %s via %s",
    async (os, prefix, share) => {
      const platform = jest.replaceProperty(Platform, "OS", os);
      const review = { id: "42", profile: { username: "Owen" } };
      try {
        await share(review);
        expect(Linking.openURL).toHaveBeenCalledWith(
          prefix + encodeURIComponent("https://tinitimeclub.com/r/42")
        );
      } finally {
        platform.restore();
      }
    }
  );

  it("logs the selected Instagram format through the private RPC", async () => {
    await logReviewShare(42, "instagram_story", "previewed");

    expect(supabase.rpc).toHaveBeenCalledWith("log_review_share", {
      p_review_id: 42,
      p_channel: "instagram_story",
      p_outcome: "previewed",
    });
    expect(requestPassportReconciliation).toHaveBeenCalledTimes(1);
  });
});
