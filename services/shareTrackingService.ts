import { supabase } from "@/utils/supabase";
import { warn } from "@/utils/log";
import { requestPassportReconciliation } from "@/utils/passport-reconciliation-events";

/** Tracking must not turn a successful share into a visible failure. */
export async function recordLocationShare(
  locationId: string | number,
  channel: string,
  outcome: string
): Promise<void> {
  const id = Number(locationId);
  if (!Number.isSafeInteger(id) || id <= 0) return;
  try {
    const { error } = await supabase.rpc("log_location_share", {
      p_location_id: id,
      p_channel: channel,
      p_outcome: outcome,
    });
    if (error) throw error;
    if (
      [
        "opened",
        "opened_with_clipboard",
        "copied",
        "shared",
        "completed",
      ].includes(outcome)
    ) {
      requestPassportReconciliation();
    }
  } catch (error) {
    warn("Location share tracking failed:", error);
  }
}
