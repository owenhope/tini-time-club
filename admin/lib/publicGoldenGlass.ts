import "server-only";
import { unstable_cache } from "next/cache";
import {
  GUIDE_TAG,
  type PublishedMartiniGuide,
} from "@/lib/publishedMartiniGuides";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

type SnapshotRow = {
  location_id: number;
  rank: number;
  raw_overall: number;
  distinct_reviewers: number;
  refreshed_at: string;
  locations: {
    name: string;
    neighborhood: string | null;
    address: string | null;
  };
};

async function readRegionGoldenGlass(guide: PublishedMartiniGuide) {
  if (guide.region_id === null && !guide.lookupBySlug) return [];
  // Use the same published snapshot and order as the member app. Its RPC
  // requires a signed-in member; use the existing server-only client and
  // project only the public venue details and aggregate data for this guide.
  const query = supabaseAdmin()
    .from("golden_glass_snapshot")
    .select(
      "location_id,rank,raw_overall,distinct_reviewers,refreshed_at,locations!inner(name,neighborhood,address),regions!inner(slug,enabled)"
    )
    .eq("regions.enabled", true)
    .order("rank", { ascending: true })
    .limit(10);
  if (guide.lookupBySlug) query.eq("regions.slug", guide.slug);
  else if (guide.region_id !== null) query.eq("region_id", guide.region_id);
  const { data, error } = await query.returns<SnapshotRow[]>();

  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.location_id,
    rank: row.rank,
    name: row.locations.name,
    neighbourhood: row.locations.neighborhood,
    address: row.locations.address?.trim() || null,
    score: row.raw_overall,
    reviewers: row.distinct_reviewers,
    refreshedAt: row.refreshed_at,
  }));
}

export const fetchRegionGoldenGlass = unstable_cache(
  readRegionGoldenGlass,
  ["guide-rankings-v1", process.env.SUPABASE_URL ?? ""],
  { tags: [GUIDE_TAG], revalidate: 60 }
);
