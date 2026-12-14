import { decodeMemberSummary, type MemberSummary } from "@/utils/memberSummary";
import { supabase } from "@/utils/supabase";

export type DiscoveryCursor = Record<string, string | number>;

export interface DiscoveryPage<T> {
  items: T[];
  nextCursor: DiscoveryCursor | null;
  hasMore: boolean;
}

export interface DiscoveredProfile extends MemberSummary {
  follower_count: number;
  review_count: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const decodeCursor = (value: unknown): DiscoveryCursor | null => {
  if (!isRecord(value)) return null;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string | number] =>
      typeof entry[1] === "string" || typeof entry[1] === "number"
  );
  return entries.length ? Object.fromEntries(entries) : null;
};

const decodePage = <T>(value: unknown): DiscoveryPage<T> => {
  if (!isRecord(value)) throw new Error("Discovery returned an invalid page.");
  return {
    items: (Array.isArray(value.items) ? value.items : []) as T[],
    nextCursor: decodeCursor(value.nextCursor),
    hasMore: value.hasMore === true,
  };
};

export async function getDiscoverProfilesPage({
  query,
  signal,
  cursor = null,
  limit = 25,
}: {
  query?: string;
  signal?: AbortSignal;
  cursor?: DiscoveryCursor | null;
  limit?: number;
} = {}): Promise<DiscoveryPage<DiscoveredProfile>> {
  const request = supabase.rpc("get_discover_profiles_page_v1", {
    p_cursor: cursor,
    p_limit: limit,
    p_search: query?.trim() || null,
  });
  if (signal) request.abortSignal(signal);
  const { data, error } = await request;
  if (error) throw error;
  const page = decodePage<unknown>(data);
  return {
    ...page,
    items: page.items.flatMap((item) => {
      const member = decodeMemberSummary(item);
      if (!member || !isRecord(item)) return [];
      return [
        {
          ...member,
          review_count: member.review_count ?? 0,
          follower_count:
            typeof item.follower_count === "number" &&
            Number.isFinite(item.follower_count)
              ? item.follower_count
              : 0,
        },
      ];
    }),
  };
}
