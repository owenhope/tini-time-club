import { venueCardEyebrow } from "@/utils/feedCardLabels";
import type {
  FeedCardArea,
  FeedVenueCard,
} from "@/services/feedVenueCardService";

const card = (
  area: FeedCardArea | null,
  overrides: Partial<FeedVenueCard> = {}
): FeedVenueCard => ({
  kind: "top_near_you",
  venueId: "50",
  venue: {
    id: "50",
    name: "Prophecy",
    address: "Prophecy, West Georgia Street, Vancouver, BC, Canada",
    rating: 4.8,
    totalRatings: 3,
    isGoldenGlass: true,
    goldenGlassRank: 1,
  },
  newReviewCount: 0,
  area,
  ...overrides,
});

describe("venueCardEyebrow", () => {
  it("says near you only for a local search from the member's position", () => {
    expect(venueCardEyebrow(card({ basis: "device", widened: false }))).toBe(
      "TOP NEAR YOU"
    );
  });

  it("names the city, without a distance, when the search had to widen", () => {
    expect(venueCardEyebrow(card({ basis: "device", widened: true }))).toBe(
      "TOP IN VANCOUVER"
    );
  });

  it("names the city when the area came from home city or the default", () => {
    expect(venueCardEyebrow(card({ basis: "default", widened: false }))).toBe(
      "TOP IN VANCOUVER"
    );
    expect(venueCardEyebrow(card({ basis: "home_city", widened: false }))).toBe(
      "TOP IN VANCOUVER"
    );
  });

  it("falls back to a neutral label without a city", () => {
    expect(
      venueCardEyebrow(
        card(
          { basis: "default", widened: false },
          {
            venue: {
              ...card(null).venue,
              address: null,
            },
          }
        )
      )
    ).toBe("TOP RATED");
  });

  it("labels saved-place news", () => {
    expect(
      venueCardEyebrow(
        card(null, { kind: "saved_place_news", newReviewCount: 2 })
      )
    ).toBe("NEW AT A PLACE YOU SAVED");
  });
});
