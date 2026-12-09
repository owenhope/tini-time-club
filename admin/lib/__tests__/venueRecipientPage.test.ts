import { renderToStaticMarkup } from "react-dom/server";
import PublicLocationPage from "../../app/p/[place]/page";

jest.mock("@/lib/publicLocation", () => ({
  fetchPublicLocation: jest.fn(async () => ({
    id: "42",
    name: "Test venue",
    address: null,
    lat: null,
    lon: null,
    rating: null,
    taste_avg: null,
    presentation_avg: null,
    total_ratings: 0,
    is_golden_glass: false,
    is_location_verified: false,
    reviews: [],
    regulars: [],
  })),
  nativeLocationUrl: (id: string) =>
    `tini-time-club:///places/${id}?source=shared_venue`,
}));
jest.mock("@/components/LocationShareCard", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/OpenInAppAttempt", () => ({
  __esModule: true,
  default: () => {
    throw new Error("Venue previews must not automatically open the app");
  },
}));

it("offers explicit app and store actions with instructions to return after installing", async () => {
  const html = renderToStaticMarkup(
    await PublicLocationPage({ params: Promise.resolve({ place: "42" }) })
  );
  expect(html).toContain("Open in app");
  expect(html).toContain("Get the app to save this place");
  expect(html).toContain("return to this link");
  expect(html).toContain("tini-time-club:///places/42?source=shared_venue");
  expect(html).toContain("apps.apple.com");
  expect(html).toContain("play.google.com");
  expect(html).not.toContain("Join the Club");
});

jest.mock("@/lib/publishedMartiniGuides", () => ({
  resolveCityGuide: jest.fn(async (segment: string) =>
    segment === "best-martinis-vancouver" ? { slug: "vancouver" } : null
  ),
  cityGuideCampaign: (slug: string) => `${slug}_guide`,
}));
it("preserves a published guide on venue store links", async () => {
  const html = renderToStaticMarkup(
    await PublicLocationPage({
      params: Promise.resolve({ place: "42" }),
      searchParams: Promise.resolve({ guide: "vancouver" }),
    })
  );
  expect(html).toContain("utm_campaign%3Dvancouver_guide");
});
it.each(["unknown-city", ["vancouver", "unknown-city"]])(
  "ignores unrecognized or duplicate guide context %s",
  async (guide) => {
    const html = renderToStaticMarkup(
      await PublicLocationPage({
        params: Promise.resolve({ place: "42" }),
        searchParams: Promise.resolve({ guide }),
      })
    );
    expect(html).not.toContain("utm_campaign%3D");
  }
);
