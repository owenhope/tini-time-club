import type { MetadataRoute } from "next";
import {
  cityGuidePath,
  listPublishedMartiniGuides,
} from "@/lib/publishedMartiniGuides";
import { listIndexableVenues } from "@/lib/publicVenueSitemap";
import { venuePath } from "@/lib/venueSeo";

export const dynamic = "force-dynamic";

const origin = "https://tinitimeclub.com";
const publicPaths = [
  "/",
  "/about",
  "/support",
  "/business",
  "/privacy",
  "/terms",
  "/delete-account",
  "/guides",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [guides, venues] = await Promise.all([
    listPublishedMartiniGuides(),
    listIndexableVenues(),
  ]);
  return [
    ...[
      ...publicPaths,
      ...guides.map((guide) => cityGuidePath(guide.slug)),
    ].map((path) => ({ url: `${origin}${path}` })),
    ...venues.map((venue) => ({
      url: `${origin}${venuePath(venue.id)}`,
      lastModified: venue.lastModified,
    })),
  ];
}
