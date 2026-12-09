const mockRpc = jest.fn();
jest.mock("@/utils/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}));
const mockPermissions = jest.fn();
const mockLastKnown = jest.fn();
jest.mock("expo-location", () => ({
  getForegroundPermissionsAsync: () => mockPermissions(),
  getLastKnownPositionAsync: () => mockLastKnown(),
}));
jest.mock("@/utils/log", () => ({ warn: jest.fn() }));
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  CARD_REPEAT_MS,
  decodeFeedVenueCard,
  firstReviewPromptDue,
  getFeedVenueCards,
  markFirstReviewPromptShown,
  markVenueCardShown,
  recentlyShownVenueIds,
} from "@/services/feedVenueCardService";

const venue = {
  id: 50,
  name: "Prophecy",
  address: "West Georgia Street, Vancouver, BC, Canada",
  rating: 4.8,
  totalRatings: 3,
  isGoldenGlass: true,
  goldenGlassRank: 1,
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockPermissions.mockResolvedValue({ granted: false });
});

describe("decodeFeedVenueCard", () => {
  it("decodes a recommendation", () => {
    expect(
      decodeFeedVenueCard({ kind: "top_near_you", venueId: 50, venue })
    ).toEqual({
      kind: "top_near_you",
      venueId: "50",
      venue: { ...venue, id: "50" },
      newReviewCount: 0,
      area: null,
    });
  });

  it("rejects unknown kinds, mismatched ids and empty news", () => {
    expect(decodeFeedVenueCard({ kind: "ad", venueId: 50, venue })).toBeNull();
    expect(
      decodeFeedVenueCard({ kind: "top_near_you", venueId: 51, venue })
    ).toBeNull();
    expect(
      decodeFeedVenueCard({
        kind: "saved_place_news",
        venueId: 50,
        venue,
        newReviewCount: 0,
      })
    ).toBeNull();
  });
});

describe("getFeedVenueCards", () => {
  it("sends no position without granted permission and skips recent cards", async () => {
    await markVenueCardShown("7");
    mockRpc.mockResolvedValue({
      data: {
        cards: [{ kind: "top_near_you", venueId: 50, venue }, { bad: true }],
        context: { basis: "default", widened: false, nearbyEmpty: false },
      },
      error: null,
    });
    const cards = await getFeedVenueCards();
    expect(mockLastKnown).not.toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledWith("get_feed_venue_cards_v1", {
      p_lat: null,
      p_lon: null,
      p_exclude_venue_ids: [7],
      p_limit: 10,
    });
    expect(cards.map((card) => card.venueId)).toEqual(["50"]);
  });

  it("rounds a granted position to about a kilometre", async () => {
    mockPermissions.mockResolvedValue({ granted: true });
    mockLastKnown.mockResolvedValue({
      coords: { latitude: 49.283456, longitude: -123.119876 },
    });
    mockRpc.mockResolvedValue({
      data: { cards: [], context: null },
      error: null,
    });
    await getFeedVenueCards();
    expect(mockRpc.mock.calls[0][1]).toMatchObject({
      p_lat: 49.28,
      p_lon: -123.12,
    });
  });

  it("attaches how the area was chosen to top cards", async () => {
    mockRpc.mockResolvedValue({
      data: {
        cards: [{ kind: "top_near_you", venueId: 50, venue, distanceKm: 1180 }],
        context: { basis: "device", widened: true, nearbyEmpty: false },
      },
      error: null,
    });
    const [card] = await getFeedVenueCards();
    expect(card).toMatchObject({
      area: { basis: "device", widened: true },
    });
  });

  it("leads with the first-review prompt in an empty area, once a week", async () => {
    mockRpc.mockResolvedValue({
      data: {
        cards: [{ kind: "top_near_you", venueId: 50, venue, distanceKm: 1180 }],
        context: { basis: "device", widened: true, nearbyEmpty: true },
      },
      error: null,
    });
    const first = await getFeedVenueCards();
    expect(first.map((card) => card.kind)).toEqual([
      "first_review_prompt",
      "top_near_you",
    ]);
    await markFirstReviewPromptShown();
    const second = await getFeedVenueCards();
    expect(second.map((card) => card.kind)).toEqual(["top_near_you"]);
  });

  it("returns no cards instead of failing", async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error("down") });
    await expect(getFeedVenueCards()).resolves.toEqual([]);
  });
});

it("forgets shown cards after a week", async () => {
  await markVenueCardShown("9", 1_000);
  expect(await recentlyShownVenueIds(1_000 + CARD_REPEAT_MS - 1)).toEqual([
    "9",
  ]);
  expect(await recentlyShownVenueIds(1_000 + CARD_REPEAT_MS)).toEqual([]);
});

it("makes the prompt due again after a week", async () => {
  await markFirstReviewPromptShown(1_000);
  expect(await firstReviewPromptDue(1_000 + CARD_REPEAT_MS - 1)).toBe(false);
  expect(await firstReviewPromptDue(1_000 + CARD_REPEAT_MS)).toBe(true);
});
