const mockRpc = jest.fn();
const mockLatestReview = jest.fn();
jest.mock("@/utils/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({ limit: () => mockLatestReview() }),
        }),
      }),
    }),
  },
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
  feedPromptDue,
  getFeedVenueCards,
  markFeedPromptActed,
  PROMPT_ACTED_PAUSE_MS,
  markFeedPromptShown,
  PAST_DRINK_QUIET_MS,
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
    await markFeedPromptShown("first_review_prompt");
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
  await markFeedPromptShown("first_review_prompt", 1_000);
  expect(
    await feedPromptDue("first_review_prompt", 1_000 + CARD_REPEAT_MS - 1)
  ).toBe(false);
  expect(
    await feedPromptDue("first_review_prompt", 1_000 + CARD_REPEAT_MS)
  ).toBe(true);
  // Member prompts show on every load; only acting on the invite rests it.
  await markFeedPromptShown("past_drink_prompt", 1_000);
  expect(await feedPromptDue("past_drink_prompt", 1_001)).toBe(true);
  await markFeedPromptActed("invite_prompt", 1_000);
  expect(
    await feedPromptDue("invite_prompt", 1_000 + PROMPT_ACTED_PAUSE_MS - 1)
  ).toBe(false);
  expect(
    await feedPromptDue("invite_prompt", 1_000 + PROMPT_ACTED_PAUSE_MS)
  ).toBe(true);
});

describe("past-drink prompt", () => {
  const topCard = (id: number) => ({
    kind: "top_near_you",
    venueId: id,
    venue: { ...venue, id },
  });
  const localCards = {
    data: {
      cards: [topCard(50), topCard(51)],
      context: { basis: "device", widened: false, nearbyEmpty: false },
    },
    error: null,
  };

  it("goes in the second slot for a member who hasn't posted in two weeks", async () => {
    mockRpc.mockResolvedValue(localCards);
    mockLatestReview.mockResolvedValue({
      data: [
        {
          inserted_at: new Date(
            Date.now() - PAST_DRINK_QUIET_MS - 60_000
          ).toISOString(),
        },
      ],
      error: null,
    });
    const cards = await getFeedVenueCards({ memberId: "member-1" });
    expect(cards.map((card) => card.kind)).toEqual([
      "top_near_you",
      "past_drink_prompt",
      "top_near_you",
    ]);
  });

  it("is offered to members who have never posted", async () => {
    mockRpc.mockResolvedValue(localCards);
    mockLatestReview.mockResolvedValue({ data: [], error: null });
    const cards = await getFeedVenueCards({ memberId: "member-1" });
    expect(cards.some((card) => card.kind === "past_drink_prompt")).toBe(true);
  });

  it("is not offered to recent posters or visitors", async () => {
    mockRpc.mockResolvedValue(localCards);
    mockLatestReview.mockResolvedValue({
      data: [{ inserted_at: new Date().toISOString() }],
      error: null,
    });
    const recent = await getFeedVenueCards({ memberId: "member-1" });
    expect(recent.some((card) => card.kind === "past_drink_prompt")).toBe(
      false
    );

    mockLatestReview.mockResolvedValue({ data: [], error: null });
    const visitor = await getFeedVenueCards();
    expect(visitor.some((card) => card.kind === "past_drink_prompt")).toBe(
      false
    );

    // A member who just posted is no longer quiet, so it stops on its own.
  });

  it("gives way to the first-review prompt in an empty area", async () => {
    mockRpc.mockResolvedValue({
      data: {
        cards: [topCard(50)],
        context: { basis: "device", widened: true, nearbyEmpty: true },
      },
      error: null,
    });
    mockLatestReview.mockResolvedValue({ data: [], error: null });
    const cards = await getFeedVenueCards({ memberId: "member-1" });
    expect(cards.map((card) => card.kind)).toEqual([
      "first_review_prompt",
      "top_near_you",
    ]);
  });
});

describe("invite prompt", () => {
  const topCard = (id: number) => ({
    kind: "top_near_you",
    venueId: id,
    venue: { ...venue, id },
  });
  beforeEach(() => {
    mockRpc.mockResolvedValue({
      data: {
        cards: [topCard(50), topCard(51)],
        context: { basis: "device", widened: false, nearbyEmpty: false },
      },
      error: null,
    });
  });

  it("goes to active members in the second slot", async () => {
    mockLatestReview.mockResolvedValue({
      data: [{ inserted_at: new Date().toISOString() }],
      error: null,
    });
    const cards = await getFeedVenueCards({ memberId: "member-1" });
    expect(cards.map((card) => card.kind)).toEqual([
      "top_near_you",
      "invite_prompt",
      "top_near_you",
    ]);
  });

  it("is not shown to quiet members or visitors, and rests after a share", async () => {
    mockLatestReview.mockResolvedValue({ data: [], error: null });
    const quiet = await getFeedVenueCards({ memberId: "member-1" });
    expect(quiet.some((card) => card.kind === "invite_prompt")).toBe(false);

    mockLatestReview.mockResolvedValue({
      data: [{ inserted_at: new Date().toISOString() }],
      error: null,
    });
    const visitor = await getFeedVenueCards();
    expect(visitor.some((card) => card.kind === "invite_prompt")).toBe(false);

    // Shown on every load while eligible...
    await markFeedPromptShown("invite_prompt");
    const again = await getFeedVenueCards({ memberId: "member-1" });
    expect(again.some((card) => card.kind === "invite_prompt")).toBe(true);
    // ...until the member shares, then it rests for 30 days.
    await markFeedPromptActed("invite_prompt");
    const afterShare = await getFeedVenueCards({ memberId: "member-1" });
    expect(afterShare.some((card) => card.kind === "invite_prompt")).toBe(
      false
    );
  });
});
