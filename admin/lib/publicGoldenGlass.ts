import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

type SnapshotRow = {
  location_id: number;
  rank: number;
  raw_overall: number;
  distinct_reviewers: number;
  refreshed_at: string;
  locations: { name: string; neighborhood: string | null; address: string | null };
};

export async function fetchVancouverGoldenGlass() {
  // Use the same published snapshot and order as the member app. Its RPC
  // requires a signed-in member; use the existing server-only client and
  // project only the public venue details and aggregate data for this guide.
  const { data, error } = await supabaseAdmin()
    .from("golden_glass_snapshot")
    .select(
      "location_id,rank,raw_overall,distinct_reviewers,refreshed_at,locations!inner(name,neighborhood,address),regions!inner(slug,enabled)"
    )
    .eq("regions.slug", "vancouver")
    .eq("regions.enabled", true)
    .order("rank", { ascending: true })
    .limit(10)
    .returns<SnapshotRow[]>();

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
