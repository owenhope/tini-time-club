import "server-only";
import { unstable_cache } from "next/cache";
import type { DateRange } from "@/lib/range";
import {
  decodeSocialPost,
  rankSocialPosts,
  type MediaRow,
  type SocialPost,
} from "./socialPostsModel";

export type SocialPostReport = {
  status: "ready" | "unconfigured" | "error";
  posts: SocialPost[];
  limited: boolean;
  message: string;
};

export async function fetchSocialPosts(
  range: DateRange
): Promise<SocialPostReport> {
  const empty: SocialPostReport = {
    status: "unconfigured",
    posts: [],
    limited: false,
    message: "Connect Instagram to see post performance.",
  };
  const { INSTAGRAM_ACCOUNT_ID: account, INSTAGRAM_ACCESS_TOKEN: token } =
    process.env;
  const version = process.env.META_GRAPH_API_VERSION || "v27.0";
  if (!account || !token) return empty;
  try {
    if (!/^\d+$/.test(account) || !/^v\d+\.\d+$/.test(version))
      throw new Error("Invalid configuration");
    // Keep credentials out of cache keys. Only decoded reports are cached.
    const load = unstable_cache(
      async (): Promise<SocialPostReport> => {
        const deadline = AbortSignal.timeout(45000);
        const base = `https://graph.facebook.com/${version}/`;
        const get = async (path: string, params: Record<string, string>) => {
          deadline.throwIfAborted();
          const url = new URL(base + path);
          for (const [key, value] of Object.entries(params))
            url.searchParams.set(key, value);
          const response = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: AbortSignal.any([deadline, AbortSignal.timeout(10000)]),
          });
          if (!response.ok) throw new Error("Instagram unavailable");
          const payload = await response.json();
          if (!Array.isArray(payload.data))
            throw new Error("Invalid Instagram response");
          return payload;
        };
        const selected: MediaRow[] = [];
        const seen = new Set<string>();
        let after: string | undefined;
        let limited = false;
        // Scan a bounded number of recent posts; make any truncation explicit.
        for (let page = 0; page < 10; page++) {
          const payload = await get(`${account}/media`, {
            fields:
              "id,caption,timestamp,media_type,media_product_type,permalink,media_url,thumbnail_url,like_count,comments_count",
            limit: "50",
            ...(after ? { after } : {}),
          });
          let passedStart = false;
          for (const media of payload.data as MediaRow[]) {
            if (
              !media.id ||
              !/^\d+$/.test(media.id) ||
              !media.timestamp ||
              !Number.isFinite(Date.parse(media.timestamp))
            )
              throw new Error("Invalid media");
            const time = Date.parse(media.timestamp);
            if (time < range.since.getTime()) passedStart = true;
            if (
              time >= range.since.getTime() &&
              time <= range.until.getTime() &&
              !seen.has(media.id)
            ) {
              seen.add(media.id);
              selected.push(media);
            }
          }
          after = payload.paging?.cursors?.after;
          if (selected.length > 100) {
            limited = true;
            break;
          }
          if (passedStart || !payload.paging?.next || !after) break;
          if (page === 9) limited = true;
        }
        const posts: SocialPost[] = [];
        const media = selected.slice(0, 100);
        for (let offset = 0; offset < media.length; offset += 8) {
          const chunk = await Promise.all(
            media.slice(offset, offset + 8).map(async (post) => {
              try {
                return decodeSocialPost(
                  post,
                  await get(`${post.id}/insights`, {
                    metric: "reach,views,saved,shares,total_interactions",
                  })
                );
              } catch {
                return decodeSocialPost(post, null);
              }
            })
          );
          posts.push(...chunk);
        }
        return {
          status: "ready",
          posts: rankSocialPosts(posts),
          limited,
          message:
            "Post metrics are lifetime totals, not activity occurring only inside the selected dates.",
        };
      },
      [
        "instagram-socialPosts-v1",
        account,
        version,
        range.since.toISOString(),
        range.until.toISOString(),
      ],
      { revalidate: 300 }
    );
    return await load();
  } catch {
    return {
      ...empty,
      status: "error",
      message:
        "Couldn’t load Instagram posts. Refresh to retry or check the account connection.",
    };
  }
}
