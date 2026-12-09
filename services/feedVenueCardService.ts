import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { supabase } from "@/utils/supabase";
import { warn } from "@/utils/log";

/**
 * Venue cards mixed into the Club feed (docs/plans/2026-12-09-venue-cards-in-feed.md).
 * Cards are an extra: any failure yields no cards, never a feed error.
 */
export type FeedVenueCardKind = "top_near_you" | "saved_place_news";

export interface FeedVenueCard {
  kind: FeedVenueCardKind;
  venueId: string;
  venue: {
    id: string;
    name: string;
    address: string | null;
    rating: number | null;
    totalRatings: number;
    isGoldenGlass: boolean;
    goldenGlassRank: number | null;
  };
  /** saved_place_news only: approved reviews since the member saved it. */
  newReviewCount: number;
}

const SHOWN_KEY = "feed-venue-cards:shown:v1";
export const CARD_REPEAT_MS = 7 * 24 * 60 * 60 * 1000;
export const CARDS_PER_REFRESH = 5;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const idOf = (value: unknown): string | null =>
  (typeof value === "number" && Number.isSafeInteger(value) && value > 0) ||
  (typeof value === "string" && /^[1-9][0-9]{0,15}$/.test(value))
    ? String(value)
    : null;
const numberOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export const decodeFeedVenueCard = (value: unknown): FeedVenueCard | null => {
  if (!isRecord(value) || !isRecord(value.venue)) return null;
  const kind = value.kind;
  if (kind !== "top_near_you" && kind !== "saved_place_news") return null;
  const venueId = idOf(value.venueId);
  const venue = value.venue;
  if (!venueId || idOf(venue.id) !== venueId) return null;
  if (typeof venue.name !== "string" || venue.name.trim() === "") return null;
  const newReviewCount = numberOrNull(value.newReviewCount) ?? 0;
  if (kind === "saved_place_news" && newReviewCount < 1) return null;
  return {
    kind,
    venueId,
    venue: {
      id: venueId,
      name: venue.name,
      address: typeof venue.address === "string" ? venue.address : null,
      rating: numberOrNull(venue.rating),
      totalRatings: numberOrNull(venue.totalRatings) ?? 0,
      isGoldenGlass: venue.isGoldenGlass === true,
      goldenGlassRank: numberOrNull(venue.goldenGlassRank),
    },
    newReviewCount,
  };
};

type ShownLog = Record<string, number>;

const readShownLog = async (now: number): Promise<ShownLog> => {
  try {
    const raw = await AsyncStorage.getItem(SHOWN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!isRecord(parsed)) return {};
    const log: ShownLog = {};
    for (const [id, at] of Object.entries(parsed)) {
      if (typeof at === "number" && now - at < CARD_REPEAT_MS) log[id] = at;
    }
    return log;
  } catch {
    return {};
  }
};

/** Venues shown as a card in the last week, so they are not repeated. */
export const recentlyShownVenueIds = async (now = Date.now()) =>
  Object.keys(await readShownLog(now));

export const markVenueCardShown = async (venueId: string, now = Date.now()) => {
  try {
    const log = await readShownLog(now);
    log[venueId] = now;
    await AsyncStorage.setItem(SHOWN_KEY, JSON.stringify(log));
  } catch (error) {
    warn("[FeedVenueCards] Unable to remember a shown card:", error);
  }
};

/**
 * Coarse device position, only when location permission was already granted.
 * Never prompts. Rounded to ~1 km before it leaves the device.
 */
const coarsePosition = async (): Promise<{
  lat: number;
  lon: number;
} | null> => {
  try {
    if (!(await Location.getForegroundPermissionsAsync()).granted) return null;
    const position = await Location.getLastKnownPositionAsync({
      maxAge: 6 * 60 * 60 * 1000,
    });
    if (!position) return null;
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      lat: round(position.coords.latitude),
      lon: round(position.coords.longitude),
    };
  } catch {
    return null;
  }
};

export async function getFeedVenueCards(): Promise<FeedVenueCard[]> {
  try {
    const [position, exclude] = await Promise.all([
      coarsePosition(),
      recentlyShownVenueIds(),
    ]);
    const { data, error } = await supabase.rpc("get_feed_venue_cards_v1", {
      p_lat: position?.lat ?? null,
      p_lon: position?.lon ?? null,
      p_exclude_venue_ids: exclude.map(Number),
      p_limit: CARDS_PER_REFRESH,
    });
    if (error) throw error;
    return (Array.isArray(data) ? data : [])
      .map(decodeFeedVenueCard)
      .filter((card): card is FeedVenueCard => card !== null);
  } catch (error) {
    warn("[FeedVenueCards] Unable to load venue cards:", error);
    return [];
  }
}
