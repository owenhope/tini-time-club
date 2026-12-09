import { metricNumber } from "./types";

export type SocialPost = {
  id: string;
  caption: string;
  publishedAt: string;
  type: string;
  permalink: string | null;
  image: string | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  views: number | null;
  reach: number | null;
  interactions: number | null;
  engagementRate: number | null;
};
export type MediaRow = {
  id?: string;
  caption?: string;
  timestamp?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  media_url?: string;
  thumbnail_url?: string;
  like_count?: number;
  comments_count?: number;
};
const httpsUrl = (value: unknown, instagramOnly = false) => {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (!instagramOnly ||
        url.hostname === "instagram.com" ||
        url.hostname.endsWith(".instagram.com"))
      ? url.href
      : null;
  } catch {
    return null;
  }
};

export function decodeSocialPost(
  media: MediaRow,
  payload: unknown
): SocialPost {
  if (
    !media.id ||
    !/^\d+$/.test(media.id) ||
    !media.timestamp ||
    !Number.isFinite(Date.parse(media.timestamp))
  )
    throw new Error("Invalid Instagram media");
  const entries =
    payload &&
    typeof payload === "object" &&
    "data" in payload &&
    Array.isArray(payload.data)
      ? payload.data
      : [];
  const metric = (name: string) =>
    metricNumber(
      entries.find((entry) => entry?.name === name)?.values?.[0]?.value
    );
  const reach = metric("reach");
  const interactions = metric("total_interactions");
  return {
    id: media.id,
    caption: media.caption || "Untitled post",
    publishedAt: new Date(media.timestamp).toISOString(),
    type:
      media.media_product_type === "REELS"
        ? "Reel"
        : media.media_type === "CAROUSEL_ALBUM"
          ? "Carousel"
          : media.media_type === "VIDEO"
            ? "Video"
            : "Photo",
    permalink: httpsUrl(media.permalink, true),
    image: httpsUrl(
      media.media_type === "VIDEO" ? media.thumbnail_url : media.media_url
    ),
    likes: metricNumber(media.like_count),
    comments: metricNumber(media.comments_count),
    saves: metric("saved"),
    shares: metric("shares"),
    views: metric("views"),
    reach,
    interactions,
    engagementRate:
      reach !== null && reach > 0 && interactions !== null
        ? (interactions / reach) * 100
        : null,
  };
}

export function rankSocialPosts(posts: SocialPost[]) {
  return [...posts].sort(
    (a, b) =>
      (b.interactions ?? -1) - (a.interactions ?? -1) ||
      b.publishedAt.localeCompare(a.publishedAt)
  );
}
