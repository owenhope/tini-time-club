import type { VenueJourney } from "@/services/venueSaveJourney";
import { shareLink } from "@/utils/shareLink";
import type { ShareDestination } from "@/utils/shareDestinations";
import AnalyticService from "@/services/analyticsService";
import { TTC_WEB_ORIGIN } from "@/utils/shareUrls";
import { recordLocationShare } from "@/services/shareTrackingService";

export interface ShareableLocation {
  id: string | number;
  name: string;
  journey?: VenueJourney;
}

export type LocationShareChannel =
  | "sheet"
  | "copy_link"
  | "instagram_story"
  | "instagram_post"
  | "message"
  | "whatsapp";

export const publicLocationUrl = (locationId: string | number) =>
  `${TTC_WEB_ORIGIN.replace(/\/$/, "")}/p/${encodeURIComponent(String(locationId))}`;

const logLocationShare = async (
  location: ShareableLocation,
  channel: LocationShareChannel,
  outcome: string
) => {
  AnalyticService.capture("share_location", {
    ...(location.journey?.venueId === String(location.id)
      ? location.journey
      : {}),
  });
  await recordLocationShare(location.id, channel, outcome);
};

export async function shareLocationLink(
  location: ShareableLocation,
  destination: ShareDestination
) {
  const outcome = await shareLink(
    publicLocationUrl(location.id),
    destination,
    "Location"
  );
  await logLocationShare(location, destination, outcome);
}
