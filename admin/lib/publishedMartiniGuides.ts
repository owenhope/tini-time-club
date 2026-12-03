import "server-only";
import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type PublishedMartiniGuide = {
  slug: string;
  region_id: number | null;
  city_name: string;
  lookupBySlug?: true;
};

const bootstrapVancouver: PublishedMartiniGuide = {
  slug: "vancouver",
  region_id: null,
  city_name: "Vancouver",
  lookupBySlug: true,
};

export const cityGuidePath = (slug: string) => `/guides/best-martinis-${slug}`;
export const cityGuideCampaign = (slug: string) =>
  `${slug.replaceAll("-", "_")}_guide`;

export const listPublishedMartiniGuides = cache(async () => {
  let response;
  try {
    response = await supabaseAdmin()
      .from("published_martini_guides")
      .select("slug,region_id,city_name")
      .order("city_name", { ascending: true })
      .returns<PublishedMartiniGuide[]>();
  } catch (error) {
    if (process.env.NODE_ENV === "development" && !process.env.SUPABASE_URL) {
      return [bootstrapVancouver];
    }
    throw error;
  }
  if (response.error) {
    // The website can go out before the migration without breaking Vancouver.
    if (["42P01", "PGRST205"].includes(response.error.code))
      return [bootstrapVancouver];
    throw response.error;
  }
  return response.data ?? [];
});

export async function resolveCityGuide(segment: string) {
  const slug = /^best-martinis-([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(segment)?.[1];
  if (!slug) return null;
  return (
    (await listPublishedMartiniGuides()).find((guide) => guide.slug === slug) ??
    null
  );
}
