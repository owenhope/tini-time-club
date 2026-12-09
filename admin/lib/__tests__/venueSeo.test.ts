import {
  isVenueIndexable,
  venueCity,
  venueDescription,
  venueJsonLd,
  venueTitle,
  type VenueSeoInput,
} from "@/lib/venueSeo";

const venue = (overrides: Partial<VenueSeoInput> = {}): VenueSeoInput => ({
  id: "42",
  name: "Bevel",
  address: "Bevel, 123 Main Street, Vancouver, BC V6B 1A1, Canada",
  lat: 49.28,
  lon: -123.1,
  rating: 4.86,
  taste_avg: 4.8,
  presentation_avg: 4.9,
  total_ratings: 10,
  is_golden_glass: true,
  visibleReviewCount: 8,
  ...overrides,
});

describe("venue SEO", () => {
  it("puts the city in the title and keeps it within 60 characters", () => {
    expect(venueCity(venue())).toBe("Vancouver");
    expect(venueTitle(venue())).toBe(
      "Bevel: Martini Reviews in Vancouver | Tini Time Club"
    );
    const long = venueTitle(venue({ name: "The Very Long Hotel Lobby Bar" }));
    expect(long).toBe(
      "The Very Long Hotel Lobby Bar: Martini Reviews in Vancouver"
    );
    expect(venueTitle(venue({ address: null }))).toBe(
      "Bevel: Martini Reviews | Tini Time Club"
    );
  });

  it("describes the rating, its parts, and Golden Glass status", () => {
    expect(venueDescription(venue())).toBe(
      "Bevel in Vancouver is rated 4.9/5 for its Martini from 10 reviews by Tini Time Club members (taste 4.8, presentation 4.9). A Golden Glass pick. See photos and save it in the app."
    );
    expect(
      venueDescription(venue({ rating: null, total_ratings: 0 }))
    ).toContain("Be the first to review its Martini");
  });

  it("indexes only venues with a review the page shows", () => {
    expect(isVenueIndexable(venue())).toBe(true);
    expect(isVenueIndexable(venue({ visibleReviewCount: 0 }))).toBe(false);
    expect(isVenueIndexable(venue({ rating: null, total_ratings: 0 }))).toBe(
      false
    );
  });

  it("emits a BarOrPub with a rating only when indexable", () => {
    const [bar, breadcrumb] = venueJsonLd(venue())["@graph"] as Array<
      Record<string, unknown>
    >;
    expect(bar).toMatchObject({
      "@type": "BarOrPub",
      name: "Bevel",
      url: "https://tinitimeclub.com/p/42",
      address: "123 Main Street, Vancouver, BC V6B 1A1, Canada",
      geo: { latitude: 49.28, longitude: -123.1 },
      aggregateRating: { ratingValue: "4.9", bestRating: "5", ratingCount: 10 },
    });
    expect(breadcrumb["@type"]).toBe("BreadcrumbList");

    const [hidden] = venueJsonLd(venue({ visibleReviewCount: 0 }))[
      "@graph"
    ] as Array<Record<string, unknown>>;
    expect(hidden.aggregateRating).toBeUndefined();
  });
});
