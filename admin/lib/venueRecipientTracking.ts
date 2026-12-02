import type {} from "@/lib/adTracking";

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
  action: VenueRecipientAction
) {
  if (
    !/^[1-9][0-9]{0,15}$/.test(venueId) ||
    !Number.isSafeInteger(Number(venueId))
  )
    return;
  if (new URLSearchParams(window.location.search).get("preview") === "admin")
    return;
  try {
    const parameters = { venue_id: venueId, action, transport_type: "beacon" };
    if (window.gtag) window.gtag("event", "venue_recipient_action", parameters);
    else {
      // Preserve the event if the existing GA script has not initialized yet.
      const target = window as Window & { dataLayer?: IArguments[] };
      target.dataLayer ??= [];
      const queue = function (...args: unknown[]) {
        void args;
        // GA consumes Arguments objects, matching its bootstrap snippet.
        // eslint-disable-next-line prefer-rest-params
        target.dataLayer!.push(arguments);
      };
      queue("event", "venue_recipient_action", parameters);
    }
  } catch {
    /* Analytics must never prevent reading or opening the venue. */
  }
}
