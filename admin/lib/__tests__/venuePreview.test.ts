import { generateMetadata } from "@/app/p/[place]/page";
import { fetchPublicLocation, type PublicLocation } from "@/lib/publicLocation";
import { siteShareImage } from "@/lib/seo";

jest.mock("@/lib/publishedMartiniGuides", () => ({}));
jest.mock("@/lib/publicLocation", () => ({
  fetchPublicLocation: jest.fn(),
  nativeLocationUrl: () => "tini-time-club:///places/42?source=shared_venue",
}));

const params = Promise.resolve({ place: "42" });
const venue: PublicLocation = {
  id: "42",
  name: "Example Bar",
  address: null,
  lat: null,
  lon: null,
  rating: null,
  taste_avg: null,
  presentation_avg: null,
  total_ratings: 0,
  is_golden_glass: false,
  is_location_verified: false,
  regulars: [],
  reviews: [],
};
const review = { taste: 4, presentation: 5, profile: null };

it("keeps the venue link and uses the newest available public photo for both cards", async () => {
  jest.mocked(fetchPublicLocation).mockResolvedValue({
    ...venue,
    reviews: [
      { ...review, id: "90", image_public_url: null },
      {
        ...review,
        id: "89",
        image_public_url: "https://example.org/temporary",
      },
      { ...review, id: "88", image_public_url: "https://example.org/older" },
    ],
  });
  const metadata = await generateMetadata({ params });
  const url = "https://tinitimeclub.com/r/89/photo";
  expect(metadata.openGraph?.url).toBe("https://tinitimeclub.com/p/42");
  expect(metadata.openGraph?.images).toEqual([
    { url, alt: "Martini at Example Bar" },
  ]);
  expect(metadata.twitter?.images).toEqual([url]);
});

it("keeps a shareable fallback for venues without a public photo", async () => {
  jest.mocked(fetchPublicLocation).mockResolvedValue(venue);
  const metadata = await generateMetadata({ params });
  expect(metadata.openGraph?.images).toEqual([siteShareImage]);
  expect(metadata.twitter?.images).toEqual([siteShareImage.url]);
});
