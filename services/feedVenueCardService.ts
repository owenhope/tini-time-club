import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { supabase } from "@/utils/supabase";
import { warn } from "@/utils/log";

/**
 * Venue cards mixed into the Club feed (docs/plans/2026-12-09-venue-cards-in-feed.md).
 * Cards are an extra: any failure yields no cards, never a feed error.
 */
export type FeedVenueCardKind = "top_near_you" | "saved_place_news";

/** How the server chose the area for top cards; drives honest labels. */
export interface FeedCardArea {
  /** device: a coarse position the app already had; home_city; default (Vancouver). */
  basis: "device" | "home_city" | "default";
  /** The venues are beyond 25 km of that center. */
  widened: boolean;
}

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
  /** top_near_you only. */
  area: FeedCardArea | null;
}

/**
 * A call to action in a card slot:
 * - first_review_prompt: the member's area has no reviewed venues at all.
 * - past_drink_prompt: a member who hasn't posted in two weeks is invited to
 *   post a Martini they've already had, from their camera roll.
 * - invite_prompt: a member who has posted in the last two weeks is invited
 *   to share the club with a friend.
 * The empty-area prompt appears at most weekly; the member prompts show on
 * every feed load while the member qualifies, and the invite rests for 30
 * days after a share. Only one prompt shows per refresh.
 */
export type FeedPromptKind =
  "first_review_prompt" | "past_drink_prompt" | "invite_prompt";

export interface FeedPromptCard {
  kind: FeedPromptKind;
  venueId: "first-review" | "past-drink" | "invite";
}

export type FeedCard = FeedVenueCard | FeedPromptCard;

export const isFeedPromptCard = (card: FeedCard): card is FeedPromptCard =>
  card.kind === "first_review_prompt" ||
  card.kind === "past_drink_prompt" ||
  card.kind === "invite_prompt";

export interface FeedCardContext {
  basis: FeedCardArea["basis"];
  widened: boolean;
  nearbyEmpty: boolean;
}

const SHOWN_KEY = "feed-venue-cards:shown:v1";
const PROMPT_SHOWN_KEYS: Record<FeedPromptKind, string> = {
  first_review_prompt: "feed-venue-cards:first-review-prompt:v1",
  past_drink_prompt: "feed-venue-cards:past-drink-prompt:v1",
  invite_prompt: "feed-venue-cards:invite-prompt:v1",
};
const PROMPT_ACTED_KEYS: Partial<Record<FeedPromptKind, string>> = {
  invite_prompt: "feed-venue-cards:invite-prompt-acted:v1",
};
/**
 * Minimum time between showings. The member prompts are small, so they show
 * on every feed load while the member qualifies; the empty-area prompt
 * stays weekly.
 */
export const PROMPT_REPEAT_MS: Record<FeedPromptKind, number> = {
  first_review_prompt: 7 * 24 * 60 * 60 * 1000,
  past_drink_prompt: 0,
  invite_prompt: 0,
};
/**
 * After the member does the thing, the prompt rests. Posting a past Martini
 * needs no entry: a member who posts stops being quiet.
 */
export const PROMPT_ACTED_PAUSE_MS = 30 * 24 * 60 * 60 * 1000;
/** Members who haven't posted for this long are offered the past-drink card. */
export const PAST_DRINK_QUIET_MS = 14 * 24 * 60 * 60 * 1000;
export const CARD_REPEAT_MS = 7 * 24 * 60 * 60 * 1000;
export const CARDS_PER_REFRESH = 10;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const idOf = (value: unknown): string | null =>
  (typeof value === "number" && Number.isSafeInteger(value) && value > 0) ||
  (typeof value === "string" && /^[1-9][0-9]{0,15}$/.test(value))
    ? String(value)
    : null;
const numberOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export const decodeFeedCardContext = (
  value: unknown
): FeedCardContext | null => {
  if (!isRecord(value)) return null;
  const { basis } = value;
  if (basis !== "device" && basis !== "home_city" && basis !== "default")
    return null;
  return {
    basis,
    widened: value.widened === true,
    nearbyEmpty: value.nearbyEmpty === true,
  };
};

export const decodeFeedVenueCard = (
  value: unknown,
  context: FeedCardContext | null = null
): FeedVenueCard | null => {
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
    area:
      kind === "top_near_you" && context
        ? {
            basis: context.basis,
            widened: context.widened,
          }
        : null,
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
 * A prompt is due when it hasn't shown within its PROMPT_REPEAT_MS and the
 * member hasn't acted on it within PROMPT_ACTED_PAUSE_MS.
 */
export const feedPromptDue = async (kind: FeedPromptKind, now = Date.now()) => {
  try {
    const actedKey = PROMPT_ACTED_KEYS[kind];
    if (actedKey) {
      const acted = Number(await AsyncStorage.getItem(actedKey));
      if (
        Number.isFinite(acted) &&
        acted > 0 &&
        now - acted < PROMPT_ACTED_PAUSE_MS
      )
        return false;
    }
    if (PROMPT_REPEAT_MS[kind] <= 0) return true;
    const last = Number(await AsyncStorage.getItem(PROMPT_SHOWN_KEYS[kind]));
    return (
      !Number.isFinite(last) ||
      last <= 0 ||
      now - last >= PROMPT_REPEAT_MS[kind]
    );
  } catch {
    return false;
  }
};

/** Record that the member acted on a prompt (e.g. shared an invite). */
export const markFeedPromptActed = async (
  kind: FeedPromptKind,
  now = Date.now()
) => {
  const key = PROMPT_ACTED_KEYS[kind];
  if (!key) return;
  try {
    await AsyncStorage.setItem(key, String(now));
  } catch (error) {
    warn("[FeedVenueCards] Unable to remember a prompt action:", error);
  }
};

export const markFeedPromptShown = async (
  kind: FeedPromptKind,
  now = Date.now()
) => {
  try {
    await AsyncStorage.setItem(PROMPT_SHOWN_KEYS[kind], String(now));
  } catch (error) {
    warn("[FeedVenueCards] Unable to remember a feed prompt:", error);
  }
};

/** True when the member has never posted, or not for two weeks. */
export const memberIsQuiet = async (memberId: string, now = Date.now()) => {
  const { data, error } = await supabase
    .from("reviews")
    .select("inserted_at")
    .eq("user_id", memberId)
    .order("inserted_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  const latest = Array.isArray(data) ? data[0]?.inserted_at : null;
  if (typeof latest !== "string") return true;
  const at = Date.parse(latest);
  return !Number.isFinite(at) || now - at >= PAST_DRINK_QUIET_MS;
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

export async function getFeedVenueCards({
  memberId,
}: { memberId?: string | null } = {}): Promise<FeedCard[]> {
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
    const payload = isRecord(data) ? data : {};
    const context = decodeFeedCardContext(payload.context);
    const venueCards = (Array.isArray(payload.cards) ? payload.cards : [])
      .map((card) => decodeFeedVenueCard(card, context))
      .filter((card): card is FeedVenueCard => card !== null);

    // One prompt per refresh. An empty area comes first; otherwise a quiet
    // member gets the past-drink card in the second slot, after one venue.
    if (context?.nearbyEmpty && (await feedPromptDue("first_review_prompt"))) {
      return [
        { kind: "first_review_prompt", venueId: "first-review" },
        ...venueCards,
      ];
    }
    // Members split by activity: quiet ones are invited to post a past
    // Martini, active ones to bring a friend, on every load while eligible.
    if (memberId) {
      const quiet = await memberIsQuiet(memberId).catch(() => null);
      const kind: FeedPromptKind | null =
        quiet === true
          ? "past_drink_prompt"
          : quiet === false
            ? "invite_prompt"
            : null;
      if (kind && (await feedPromptDue(kind))) {
        const prompt: FeedPromptCard = {
          kind,
          venueId: kind === "past_drink_prompt" ? "past-drink" : "invite",
        };
        return [...venueCards.slice(0, 1), prompt, ...venueCards.slice(1)];
      }
    }
    return venueCards;
  } catch (error) {
    warn("[FeedVenueCards] Unable to load venue cards:", error);
    return [];
  }
}
