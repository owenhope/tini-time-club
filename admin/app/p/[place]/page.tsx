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
import JsonLd from "@/components/JsonLd";
import {
  isVenueIndexable,
  venueDescription,
  venueJsonLd,
  venueTitle,
  venueUrl,
  type VenueSeoInput,
} from "@/lib/venueSeo";

export const dynamic = "force-dynamic";

const seoInput = (
  location: Awaited<ReturnType<typeof fetchPublicLocation>>
): VenueSeoInput => ({
  ...location,
  visibleReviewCount: location.reviews.length,
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ place: string }>;
}): Promise<Metadata> {
  const { place: locationId } = await params;
  const location = await fetchPublicLocation(locationId);
  const venue = seoInput(location);
  const canonicalUrl = venueUrl(location.id);
  const title = venueTitle(venue);
  const description = venueDescription(venue);
  const image = siteShareImage.url;

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    // Venues without a visible review stay shareable but out of search.
    robots: isVenueIndexable(venue)
      ? undefined
      : { index: false, follow: true },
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
      <JsonLd data={venueJsonLd(seoInput(location))} />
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
