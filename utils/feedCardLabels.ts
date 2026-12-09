import { formatCityRegion, stripNameFromAddress } from "@/utils/helpers";
import type { FeedVenueCard } from "@/services/feedVenueCardService";

/** The venue's city ("Vancouver"), or null when the address has none. */
export const venueCityName = (venue: FeedVenueCard["venue"]) => {
  if (!venue.address) return null;
  const city = formatCityRegion(stripNameFromAddress(venue.name, venue.address))
    .split(",")[0]
    ?.trim();
  return city ? city : null;
};

/**
 * The card's eyebrow. Only a venue that really is close to the member's own
 * position is "near you"; anything chosen another way names its city.
 */
export const venueCardEyebrow = (card: FeedVenueCard) => {
  if (card.kind === "saved_place_news") return "NEW AT A PLACE YOU SAVED";
  const area = card.area;
  if (area?.basis === "device" && !area.widened) return "TOP NEAR YOU";
  const city = venueCityName(card.venue)?.toUpperCase();
  if (!city) return "TOP RATED";
  return `TOP IN ${city}`;
};
