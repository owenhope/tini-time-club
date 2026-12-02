import {
  cityGuideCampaign,
  resolveCityGuide,
} from "@/lib/publishedMartiniGuides";
import type { Metadata } from "next";
import { siteShareImage } from "@/lib/seo";
import Link from "next/link";
import LocationShareCard from "@/components/LocationShareCard";
import VenueRecipientTracking from "@/components/VenueRecipientTracking";
import PublicShareHeader from "@/components/PublicShareHeader";
import ShareStoreLinks from "@/components/ShareStoreLinks";
import { ANDROID_PACKAGE } from "@/lib/appStoreLink.mjs";
import { fetchPublicLocation, nativeLocationUrl } from "@/lib/publicLocation";
import { formatRating } from "@/lib/format";

export const dynamic = "force-dynamic";

const PUBLIC_ORIGIN = "https://tinitimeclub.com";

const reviewLabel = (count: number) =>
  `${count} ${count === 1 ? "review" : "reviews"}`;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ place: string }>;
}): Promise<Metadata> {
  const { place: locationId } = await params;
  const location = await fetchPublicLocation(locationId);
  const canonicalUrl = `${PUBLIC_ORIGIN}/p/${encodeURIComponent(location.id)}`;
  const title = `${location.name} on Tini Time Club`;
  const description =
    location.rating != null && location.total_ratings > 0
      ? `${formatRating(location.rating)} overall from ${reviewLabel(location.total_ratings)}.`
      : `See ${location.name} on Tini Time Club.`;
  const image = siteShareImage.url;

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: "Tini Time Club",
      type: "website",
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: siteShareImage.alt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
    other: {
      "al:ios:url": nativeLocationUrl(location.id),
      "al:ios:app_name": "Tini Time Club",
      "al:android:url": nativeLocationUrl(location.id),
      "al:android:package": ANDROID_PACKAGE,
      "al:android:app_name": "Tini Time Club",
      "al:web:url": canonicalUrl,
    },
  };
}

export default async function PublicLocationPage({
  params,
  searchParams,
}: {
  params: Promise<{ place: string }>;
  searchParams?: Promise<{ guide?: string | string[] }>;
}) {
  const guideParam = (await searchParams)?.guide;
  const guide =
    typeof guideParam === "string" && guideParam.length <= 100
      ? await resolveCityGuide(`best-martinis-${guideParam}`)
      : null;
  const campaign = guide ? cityGuideCampaign(guide.slug) : undefined;
  const { place: locationId } = await params;
  const location = await fetchPublicLocation(locationId);
  const appUrl = nativeLocationUrl(location.id);

  return (
    <main className="min-h-screen bg-[#FAF9F6] text-[#1C3A2E]">
      <VenueRecipientTracking venueId={location.id} campaign={campaign}>
        <div className="mx-auto flex min-h-screen w-full max-w-[430px] flex-col sm:px-4 sm:py-5">
          <PublicShareHeader appUrl={appUrl} actionLabel="Open in app" />

          <div className="px-[10px] pb-8 pt-3 sm:px-0 sm:pt-0">
            <LocationShareCard location={location} />
            <ShareStoreLinks
              placement="place_share"
              campaign={campaign}
              prompt="Get the app to save this place"
            />
            <p className="pt-3 text-center text-[13px] text-[#6E7472]">
              Already installed? Use Open in app above. Otherwise, download the
              app, then return to this link to open this place.
            </p>
            <p className="pt-4 text-center text-[13px] text-[#6E7472]">
              Own this place?{" "}
              <Link
                href={`/p/${encodeURIComponent(location.id)}/claim`}
                className="font-semibold text-[#336654] underline"
              >
                Claim it
              </Link>
            </p>
          </div>
        </div>
      </VenueRecipientTracking>
    </main>
  );
}
