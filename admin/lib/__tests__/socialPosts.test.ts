jest.mock("next/cache", () => ({
  unstable_cache: (load: () => unknown) => load,
}));
jest.mock("server-only", () => ({}));
import {
  decodeSocialPost,
  rankSocialPosts,
} from "@/lib/marketing/socialPostsModel";
import { fetchSocialPosts } from "@/lib/marketing/socialPosts";
import { parseRange } from "@/lib/range";

const media = {
  id: "123",
  timestamp: "2026-12-04T18:00:00Z",
  like_count: 3,
  comments_count: 1,
  media_type: "IMAGE",
  permalink: "https://www.instagram.com/p/test/",
};
const insight = (name: string, value: number) => ({
  name,
  values: [{ value }],
});

test("engagement is lifetime interactions divided by reach and can exceed 100%", () => {
  const post = decodeSocialPost(media, {
    data: [
      insight("reach", 2),
      insight("total_interactions", 3),
      insight("saved", 0),
    ],
  });
  expect(post.engagementRate).toBe(150);
  expect(post.saves).toBe(0);
  expect(post.views).toBeNull();
});

test("unavailable insights retain public counts without fabricating engagement", () => {
  const post = decodeSocialPost(media, null);
  expect(post.likes).toBe(3);
  expect(post.comments).toBe(1);
  expect(post.interactions).toBeNull();
  expect(post.engagementRate).toBeNull();
  expect(
    decodeSocialPost(media, {
      data: [insight("reach", 0), insight("total_interactions", 0)],
    }).engagementRate
  ).toBeNull();
});

test("rank known interactions above unavailable results, without mutating input", () => {
  const unavailable = decodeSocialPost(media, null);
  const zero = decodeSocialPost(
    { ...media, id: "456" },
    { data: [insight("total_interactions", 0)] }
  );
  const input = [unavailable, zero];
  expect(rankSocialPosts(input).map((post) => post.id)).toEqual(["456", "123"]);
  expect(input[0]).toBe(unavailable);
});

test("external post links are limited to Instagram HTTPS", () => {
  expect(
    decodeSocialPost({ ...media, permalink: "javascript:alert(1)" }, null)
      .permalink
  ).toBeNull();
});

test("publication range filters posts while an insights failure preserves the post", async () => {
  const originalFetch = global.fetch;
  const originalEnv = process.env;
  process.env = {
    ...originalEnv,
    INSTAGRAM_ACCOUNT_ID: "123",
    INSTAGRAM_ACCESS_TOKEN: "test",
  };
  const mock = jest
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: [
          media,
          { ...media, id: "999", timestamp: "2026-11-01T00:00:00Z" },
        ],
      }),
    })
    .mockResolvedValueOnce({ ok: false });
  global.fetch = mock;
  try {
    const report = await fetchSocialPosts(
      parseRange({ from: "2026-12-01", to: "2026-12-04" })
    );
    expect(report.status).toBe("ready");
    expect(report.posts).toHaveLength(1);
    expect(report.posts[0].interactions).toBeNull();
    expect(mock).toHaveBeenCalledTimes(2);
  } finally {
    global.fetch = originalFetch;
    process.env = originalEnv;
  }
});
