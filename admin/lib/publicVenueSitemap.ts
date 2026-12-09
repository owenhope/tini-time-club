import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const PAGE_SIZE = 1000;

interface VisibleReviewRow {
  location: number | string | null;
  inserted_at: string;
}

/**
 * Venues whose public page shows at least one review, with the time of their
 * newest one. Mirrors fetchPublicLocation's filter (approved reviews by
 * public, non-deleted members) so the sitemap lists only indexable pages.
 */
export const listIndexableVenues = async (): Promise<
  Array<{ id: string; lastModified: Date }>
> => {
  const latest = new Map<string, string>();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("reviews")
      .select(
        "location,inserted_at,profile:profiles!reviews_user_id_fkey1!inner(is_public,deleted)"
      )
      .eq("state", 1)
      .eq("profile.is_public", true)
      .eq("profile.deleted", false)
      .not("location", "is", null)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    for (const row of (data ?? []) as VisibleReviewRow[]) {
      const id = String(row.location);
      const seen = latest.get(id);
      if (!seen || seen < row.inserted_at) latest.set(id, row.inserted_at);
    }
    if (!data || data.length < PAGE_SIZE) break;
  }
  return [...latest]
    .map(([id, insertedAt]) => ({ id, lastModified: new Date(insertedAt) }))
    .sort((a, b) => Number(a.id) - Number(b.id));
};
