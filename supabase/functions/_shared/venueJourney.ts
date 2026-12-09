/** Shared client/server allowlist. No paths, names, coordinates, or arbitrary properties. */
export type VenueJourney = {
  journeyId: string;
  venueId: string;
  journeySource:
    | "venue"
    | "shared_venue"
    | "golden_glass"
    | "favorites_own"
    | "favorites_other"
    | "feed_card";
};
export function parseVenueJourney(value: unknown): VenueJourney | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.journeyId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      v.journeyId
    )
  )
    return null;
  if (
    typeof v.venueId !== "string" ||
    !/^[1-9][0-9]{0,15}$/.test(v.venueId) ||
    !Number.isSafeInteger(Number(v.venueId))
  )
    return null;
  if (
    v.journeySource !== "venue" &&
    v.journeySource !== "shared_venue" &&
    v.journeySource !== "golden_glass" &&
    v.journeySource !== "favorites_own" &&
    v.journeySource !== "favorites_other" &&
    v.journeySource !== "feed_card"
  )
    return null;
  return {
    journeyId: v.journeyId,
    venueId: v.venueId,
    journeySource: v.journeySource,
  };
}
