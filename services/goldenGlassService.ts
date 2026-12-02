import { supabase } from "@/utils/supabase";
import {
  getRegularsByLocation,
  type Regular,
} from "@/services/regularsService";

export interface GoldenGlassRecipient {
  regionId: number;
  locationId: number;
  venueName: string;
  address: string | null;
  neighborhood: string | null;
  rawOverall: number;
  distinctReviewers: number;
  latestReviewAt: string;
  refreshedAt: string;
  regulars: Regular[];
  isGoldenGlass: true;
  is_location_verified: boolean;
}

export async function getGoldenGlassRecipients(
  regionId: number,
  { visitor = false }: { visitor?: boolean } = {}
): Promise<GoldenGlassRecipient[]> {
  const { data, error } = await supabase.rpc(
    visitor ? "get_public_golden_glass_v1" : "get_golden_glass_v1",
    {
      p_region_id: regionId,
    }
  );
  if (error) throw error;

  const rows = (data ?? []) as any[];
  const regulars = visitor
    ? new Map<string, Regular[]>()
    : await getRegularsByLocation(rows.map((row) => Number(row.location_id)));

  return rows.map((row) => ({
    regionId: Number(row.region_id),
    locationId: Number(row.location_id),
    venueName: String(row.venue_name ?? "").trim() || "Unnamed venue",
    address: row.address ?? null,
    neighborhood: row.neighborhood ?? null,
    rawOverall: Number(row.raw_overall),
    distinctReviewers: Number(row.distinct_reviewers),
    latestReviewAt: String(row.latest_review_at),
    refreshedAt: String(row.refreshed_at),
    regulars: regulars.get(String(row.location_id)) ?? [],
    isGoldenGlass: true,
    is_location_verified: Boolean(row.is_location_verified),
  }));
}
