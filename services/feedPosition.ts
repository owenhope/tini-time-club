import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabaseProjectRef } from "@/utils/supabase";
import {
  getReviewPage,
  type ReviewPage,
  type ReviewCursor,
  type GetReviewPageOptions,
} from "@/services/reviewFeedService";
import type { Review } from "@/types/types";

type Head = Pick<Review, "id" | "inserted_at">;
const positionKey = (viewerId?: string) =>
  `feed-position:v1:${supabaseProjectRef}:${viewerId ?? "visitor"}`;

export function newerThan(latest: Head, previous: Head) {
  if (latest.id === previous.id) return false;
  const delta =
    Date.parse(latest.inserted_at) - Date.parse(previous.inserted_at);
  return delta > 0 || (delta === 0 && Number(latest.id) > Number(previous.id));
}

// Only the Club feed opens on launch. Never persist reviews or signed URLs here.
export async function rememberClubHead(
  viewerId: string | undefined,
  head?: Head
) {
  try {
    const key = positionKey(viewerId);
    if (!head) await AsyncStorage.removeItem(key);
    else
      await AsyncStorage.setItem(
        key,
        JSON.stringify({ id: head.id, insertedAt: head.inserted_at })
      );
  } catch {
    // The next launch can always start from the latest visible page.
  }
}

async function savedHead(viewerId?: string): Promise<ReviewCursor | null> {
  try {
    const raw = await AsyncStorage.getItem(positionKey(viewerId));
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (
      typeof value?.id === "string" &&
      Number.isSafeInteger(Number(value.id)) &&
      typeof value.insertedAt === "string" &&
      Number.isFinite(Date.parse(value.insertedAt))
    )
      return value;
  } catch {
    // Ignore an unavailable or invalid bookmark.
  }
  return null;
}

export type HomePage = ReviewPage & { newPosts?: boolean };

export async function openClubFeed(
  options: Pick<GetReviewPageOptions, "viewerId" | "limit">
): Promise<HomePage> {
  const [page, saved] = await Promise.all([
    getReviewPage({
      ...options,
      cursor: null,
      followedOnly: false,
      excludeBlocked: true,
    }),
    savedHead(options.viewerId),
  ]);
  if (!saved || !page.reviews.length) return page;
  const index = page.reviews.findIndex((review) => review.id === saved.id);
  if (index >= 0)
    return index
      ? { ...page, reviews: page.reviews.slice(index), newPosts: true }
      : page;

  // A full page of newer posts may separate us from the saved review. The
  // feed cursor is exclusive, so include the bookmark itself at the same time.
  const last = page.reviews[page.reviews.length - 1];
  if (
    page.hasMore &&
    newerThan(last, { id: saved.id, inserted_at: saved.insertedAt })
  ) {
    const prior = await getReviewPage({
      ...options,
      cursor: { ...saved, id: String(Number(saved.id) + 1) },
    }).catch(() => null);
    if (prior?.reviews.length) return { ...prior, newPosts: true };
  }
  // The old post may no longer be visible. Only display authorized results.
  return page;
}
