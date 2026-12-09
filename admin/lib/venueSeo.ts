import {
  formatCityRegion,
  formatRating,
  stripNameFromAddress,
} from "@/lib/format";
import { createBreadcrumbList } from "@/lib/seo";

/** The venue fields the public page's search metadata depends on. */
export interface VenueSeoInput {
  id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lon: number | null;
  rating: number | null;
  taste_avg: number | null;
  presentation_avg: number | null;
  total_ratings: number;
  is_golden_glass: boolean;
  /** Reviews by public members, the ones the page actually shows. */
  visibleReviewCount: number;
}

export const PUBLIC_ORIGIN = "https://tinitimeclub.com";
const TITLE_LIMIT = 60;
const BRAND = "Tini Time Club";

export const venuePath = (id: string | number) =>
  `/p/${encodeURIComponent(String(id))}`;
export const venueUrl = (id: string | number) =>
  `${PUBLIC_ORIGIN}${venuePath(id)}`;

/** City only ("Vancouver"), for titles; "" when the address has none. */
export const venueCity = (venue: Pick<VenueSeoInput, "name" | "address">) =>
  venue.address
    ? (formatCityRegion(stripNameFromAddress(venue.name, venue.address))
        .split(",")[0]
        ?.trim() ?? "")
    : "";

const hasRating = (venue: VenueSeoInput) =>
  venue.rating != null && venue.total_ratings > 0;

/**
 * Only venues with at least one review the page can show go to search
 * engines; the rest are near-empty and would read as thin content.
 */
export const isVenueIndexable = (venue: VenueSeoInput) =>
  hasRating(venue) && venue.visibleReviewCount > 0;

export const venueTitle = (venue: VenueSeoInput) => {
  const city = venueCity(venue);
  const base = city
    ? `${venue.name}: Martini Reviews in ${city}`
    : `${venue.name}: Martini Reviews`;
  const branded = `${base} | ${BRAND}`;
  return branded.length <= TITLE_LIMIT ? branded : base;
};

const reviewLabel = (count: number) =>
  `${count} ${count === 1 ? "review" : "reviews"}`;

export const venueDescription = (venue: VenueSeoInput) => {
  const city = venueCity(venue);
  const where = city ? ` in ${city}` : "";
  if (!hasRating(venue)) {
    return `${venue.name}${where} on ${BRAND}, the Martini discovery app. Be the first to review its Martini and save it for your next night out.`;
  }
  const parts =
    venue.taste_avg != null && venue.presentation_avg != null
      ? ` (taste ${formatRating(venue.taste_avg)}, presentation ${formatRating(venue.presentation_avg)})`
      : "";
  const goldenGlass = venue.is_golden_glass ? " A Golden Glass pick." : "";
  return `${venue.name}${where} is rated ${formatRating(venue.rating)}/5 for its Martini from ${reviewLabel(venue.total_ratings)} by ${BRAND} members${parts}.${goldenGlass} See photos and save it in the app.`;
};

/** schema.org BarOrPub with its rating, plus a breadcrumb trail. */
export const venueJsonLd = (venue: VenueSeoInput) => {
  const url = venueUrl(venue.id);
  const address = venue.address
    ? stripNameFromAddress(venue.name, venue.address)
    : "";
  const bar: Record<string, unknown> = {
    "@type": "BarOrPub",
    "@id": `${url}#venue`,
    name: venue.name,
    url,
    ...(address ? { address } : {}),
    ...(venue.lat != null && venue.lon != null
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude: venue.lat,
            longitude: venue.lon,
          },
        }
      : {}),
    ...(isVenueIndexable(venue)
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: formatRating(venue.rating),
            bestRating: "5",
            ratingCount: venue.total_ratings,
          },
        }
      : {}),
  };
  return {
    "@context": "https://schema.org",
    "@graph": [
      bar,
      createBreadcrumbList([
        { name: BRAND, url: `${PUBLIC_ORIGIN}/` },
        { name: venue.name, url },
      ]),
    ],
  };
};
