import { Share } from "react-native";
import { shareInviteViaSheet } from "@/utils/inviteShare";
import { supabase } from "@/utils/supabase";
import { requestPassportReconciliation } from "@/utils/passport-reconciliation-events";
import { markFeedPromptActed } from "@/services/feedVenueCardService";
jest.mock("react-native", () => ({
  Platform: { OS: "ios" },
  Share: {
    share: jest.fn(),
    sharedAction: "sharedAction",
    dismissedAction: "dismissedAction",
  },
}));
jest.mock("@/services/analyticsService", () => ({
  __esModule: true,
  default: { capture: jest.fn() },
}));
jest.mock("@/utils/supabase", () => ({ supabase: { rpc: jest.fn() } }));
jest.mock("@/utils/log", () => ({ warn: jest.fn() }));
jest.mock("@/services/feedVenueCardService", () => ({
  markFeedPromptActed: jest.fn(async () => undefined),
}));
jest.mock("@/utils/passport-reconciliation-events", () => ({
  requestPassportReconciliation: jest.fn(),
}));
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.rpc).mockResolvedValue({ error: null } as any);
});
it("reconciles the invite stamp after the sheet reports a share", async () => {
  jest
    .mocked(Share.share)
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  await shareInviteViaSheet({
    id: "member",
    username: "tester",
    review_count: 0,
  });
  expect(supabase.rpc).toHaveBeenCalledWith(
    "log_invite_share",
    expect.objectContaining({ p_outcome: "shared" })
  );
  expect(requestPassportReconciliation).toHaveBeenCalledTimes(1);
  expect(markFeedPromptActed).toHaveBeenCalledWith("invite_prompt");
});
it("does not award a dismissed invitation", async () => {
  jest.mocked(Share.share).mockResolvedValue({
    action: Share.dismissedAction,
    activityType: undefined,
  });
  await expect(shareInviteViaSheet(null)).resolves.toBe(false);
  expect(requestPassportReconciliation).not.toHaveBeenCalled();
  expect(markFeedPromptActed).not.toHaveBeenCalled();
});
it("does not reconcile when tracking fails", async () => {
  jest
    .mocked(Share.share)
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  jest
    .mocked(supabase.rpc)
    .mockResolvedValue({ error: { message: "offline" } } as any);
  await shareInviteViaSheet(null);
  expect(requestPassportReconciliation).not.toHaveBeenCalled();
});
