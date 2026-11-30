import { recordLocationShare } from "@/services/shareTrackingService";
import { supabase } from "@/utils/supabase";
import { requestPassportReconciliation } from "@/utils/passport-reconciliation-events";

jest.mock("@/utils/supabase", () => ({ supabase: { rpc: jest.fn() } }));
jest.mock("@/utils/log", () => ({ warn: jest.fn() }));
jest.mock("@/utils/passport-reconciliation-events", () => ({
  requestPassportReconciliation: jest.fn(),
}));
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.rpc).mockResolvedValue({ error: null } as any);
});
it.each(["opened", "opened_with_clipboard", "copied", "shared", "completed"])(
  "refreshes stamps after recording %s",
  async (outcome) => {
    await recordLocationShare("42", "message", outcome);
    expect(supabase.rpc).toHaveBeenCalledWith("log_location_share", {
      p_location_id: 42,
      p_channel: "message",
      p_outcome: outcome,
    });
    expect(requestPassportReconciliation).toHaveBeenCalledTimes(1);
  }
);
it.each(["failed", "unavailable", "dismissed"])(
  "does not refresh for %s",
  async (outcome) => {
    await recordLocationShare(42, "sheet", outcome);
    expect(requestPassportReconciliation).not.toHaveBeenCalled();
  }
);
it("contains network errors without claiming an award", async () => {
  jest.mocked(supabase.rpc).mockRejectedValue(new Error("offline"));
  await expect(
    recordLocationShare(42, "copy_link", "copied")
  ).resolves.toBeUndefined();
  expect(requestPassportReconciliation).not.toHaveBeenCalled();
});
it("does not reconcile a rejected write", async () => {
  jest
    .mocked(supabase.rpc)
    .mockResolvedValue({ error: { message: "denied" } } as any);
  await recordLocationShare(42, "copy_link", "copied");
  expect(requestPassportReconciliation).not.toHaveBeenCalled();
});
