import { trackPublicEvent } from "@/lib/adTracking";

export type VenueRecipientAction =
  "view" | "open_app" | "app_store" | "google_play";

/** Explicit clicks are attempts, not proof that the destination opened. */
export function venueRecipientAction(
  href: string
): VenueRecipientAction | null {
  if (href.startsWith("tini-time-club:///places/")) return "open_app";
  try {
    const url = new URL(href);
    if (url.protocol !== "https:") return null;
    if (url.hostname === "apps.apple.com") return "app_store";
    if (url.hostname === "play.google.com") return "google_play";
  } catch {
    /* Relative and unrelated links are not funnel actions. */
  }
  return null;
}

export function trackVenueRecipient(
  venueId: string,
  action: VenueRecipientAction,
  campaign?: string
) {
  if (
    !/^[1-9][0-9]{0,15}$/.test(venueId) ||
    !Number.isSafeInteger(Number(venueId))
  )
    return;
  trackPublicEvent("venue_recipient_action", {
    venue_id: venueId,
    action,
    ...(campaign ? { campaign } : {}),
  });
}
