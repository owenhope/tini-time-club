import { generateMetadata } from "@/app/r/[review]/page";
import { fetchPublicReview, type PublicReview } from "@/lib/publicReview";
import { siteShareImage } from "@/lib/seo";

jest.mock("@/lib/publicReview", () => ({
  fetchPublicReview: jest.fn(),
  nativeReviewUrl: () => "tini-time-club:///r/42",
  reviewOverall: () => null,
}));

const params = Promise.resolve({ review: "42" });

it("advertises a stable review photo on both cards without the site banner dimensions", async () => {
  jest.mocked(fetchPublicReview).mockResolvedValue({
    id: "42",
    image_public_url: "https://example.org/temporary-photo",
    location: { name: "Example Bar" },
  } as PublicReview);
  const metadata = await generateMetadata({ params });
  const url = "https://tinitimeclub.com/r/42/photo";
  expect(metadata.openGraph?.images).toEqual([
    { url, alt: "Martini at Example Bar" },
  ]);
  expect(metadata.twitter?.images).toEqual([url]);
});

it("keeps the site preview when the review has no available photo", async () => {
  jest.mocked(fetchPublicReview).mockResolvedValue({
    id: "42",
    image_public_url: null,
  } as PublicReview);
  const metadata = await generateMetadata({ params });
  expect(metadata.openGraph?.images).toEqual([siteShareImage]);
  expect(metadata.twitter?.images).toEqual([siteShareImage.url]);
});
