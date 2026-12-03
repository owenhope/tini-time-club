import type { MetadataRoute } from "next";
import {
  cityGuidePath,
  listPublishedMartiniGuides,
} from "@/lib/publishedMartiniGuides";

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
  const guides = await listPublishedMartiniGuides();
  return [
    ...publicPaths,
    ...guides.map((guide) => cityGuidePath(guide.slug)),
  ].map((path) => ({ url: `${origin}${path}` }));
}
