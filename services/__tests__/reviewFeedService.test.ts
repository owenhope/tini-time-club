import {
  getLatestFeedReview,
  getReviewPage,
} from "@/services/reviewFeedService";

const mockRpc = jest.fn();
const mockGetReviewImageUrls = jest.fn();
const mockGetFeedPage = jest.fn();

jest.mock("@/utils/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

jest.mock("@/utils/imageCache", () => ({
  __esModule: true,
  default: {
    getReviewImageUrls: (...args: unknown[]) => mockGetReviewImageUrls(...args),
  },
}));

jest.mock("@/services/public-content-service", () => ({
  publicContentService: {
    getFeedPage: (...args: unknown[]) => mockGetFeedPage(...args),
  },
}));

const review = {
  id: 91,
  comment: "Cold and bright.",
  image_url: "member-1/review.jpg",
  inserted_at: "2026-08-23T10:00:00.000Z",
  taste: 4.5,
  presentation: 4,
  user_id: "member-1",
  location: {
    id: 42,
    name: "The Test Bar",
    address: "100 Test Street",
    rating: 4.3,
    total_ratings: 8,
    is_golden_glass: false,
    is_location_verified: false,
  },
  spirit: { name: "Gin" },
  type: { name: "Dry" },
  profile: { id: "member-1", username: "olive", review_count: 10 },
  likes_count: 2,
  comments_count: 1,
  has_liked: true,
  recent_comments: [
    {
      id: 7,
      body: "Perfect.",
      inserted_at: "2026-08-23T10:02:00.000Z",
      user_id: "member-2",
      review_id: 91,
      likes_count: 3,
      has_liked: true,
      profile: { id: "member-2", username: "twist", review_count: 4 },
    },
  ],
};

describe("getReviewPage", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockGetReviewImageUrls.mockReset();
    mockGetFeedPage.mockReset();
    mockGetReviewImageUrls.mockResolvedValue({
      "member-1/review.jpg": "https://signed.test/review.jpg",
    });
  });

  it("checks the People head without requesting photo signatures", async () => {
    mockRpc.mockResolvedValue({ data: { reviews: [review] }, error: null });
    await expect(
      getLatestFeedReview({ viewerId: "viewer", followedOnly: true })
    ).resolves.toMatchObject({ id: "91" });
    expect(mockRpc).toHaveBeenCalledWith(
      "get_feed_page_v1",
      expect.objectContaining({
        p_limit: 1,
        p_followed_only: true,
        p_viewer: "viewer",
        p_exclude_blocked: true,
      })
    );
    expect(mockGetReviewImageUrls).not.toHaveBeenCalled();
  });

  it("checks only the public head for visitors", async () => {
    mockGetFeedPage.mockResolvedValue({ reviews: [] });
    await expect(getLatestFeedReview({})).resolves.toBeUndefined();
    expect(mockGetFeedPage).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 1 })
    );
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each(["member", "visitor"])(
    "normalizes authors and preview commenters on %s pages",
    async (viewer) => {
      const payload = {
        reviews: [
          {
            ...review,
            profile: { ...review.profile, passport_points: 500 },
            recent_comments: [
              {
                ...review.recent_comments[0],
                profile: {
                  ...review.recent_comments[0].profile,
                  passport_points: 0,
                },
              },
            ],
          },
        ],
      };
      mockGetFeedPage.mockResolvedValue(payload);
      mockRpc.mockResolvedValue({ data: payload, error: null });
      const page = await getReviewPage({
        viewerId: viewer === "member" ? "viewer-1" : undefined,
      });
      expect(page.reviews[0].profile).toMatchObject({
        passport_points: 500,
        review_count: 10,
      });
      expect(page.reviews[0].recent_comments?.[0].profile).toMatchObject({
        passport_points: 0,
        review_count: 4,
      });
    }
  );

  it("keeps review content without assigning a mismatched author's rank", async () => {
    mockGetFeedPage.mockResolvedValue({
      reviews: [
        {
          ...review,
          profile: {
            id: "wrong-member",
            username: "wrong",
            passport_points: 1000,
          },
        },
      ],
    });
    const page = await getReviewPage({});
    expect(page.reviews[0].profile).toBeUndefined();
    expect(page.reviews[0].comment).toBe(review.comment);
  });

  it("loads an anonymous cursor page through the public adapter", async () => {
    mockGetFeedPage.mockResolvedValue({
      reviews: [{ ...review, image_url: "https://signed.test/public.jpg" }],
      nextCursor: { insertedAt: review.inserted_at, id: "91" },
      hasMore: true,
    });

    await expect(
      getReviewPage({
        locationId: 42,
        limit: 12,
        cursor: { insertedAt: "2026-08-23T11:00:00.000Z", id: "100" },
      })
    ).resolves.toEqual({
      reviews: [expect.objectContaining({ id: "91" })],
      nextCursor: { insertedAt: review.inserted_at, id: "91" },
      hasMore: true,
    });

    expect(mockGetFeedPage).toHaveBeenCalledWith({
      cursor: { insertedAt: "2026-08-23T11:00:00.000Z", id: "100" },
      limit: 12,
      locationId: 42,
      userId: undefined,
    });
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockGetReviewImageUrls).not.toHaveBeenCalled();
  });

  it("skips the mention request when the entire feed page has plain text", async () => {
    mockRpc.mockResolvedValueOnce({ data: { reviews: [review] }, error: null });
    const page = await getReviewPage({ viewerId: "viewer-1" });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(page.reviews[0].mentions).toEqual([]);
    expect(page.reviews[0].recent_comments?.[0].mentions).toEqual([]);
  });

  it("loads a cursor page and hydrates mention metadata in one batch", async () => {
    mockRpc.mockImplementation(async (functionName: string) => {
      if (functionName === "get_mention_spans_v1") {
        return { data: { mentions: [] }, error: null };
      }
      return {
        data: {
          reviews: [
            {
              ...review,
              comment: "Cheers @olive",
              recent_comments: [
                { ...review.recent_comments[0], body: "Thanks @gin" },
              ],
            },
          ],
          nextCursor: {
            insertedAt: review.inserted_at,
            id: 91,
          },
          hasMore: true,
        },
        error: null,
      };
    });

    await expect(
      getReviewPage({
        viewerId: "viewer-1",
        followedOnly: true,
        limit: 20,
        cursor: {
          insertedAt: "2026-08-23T11:00:00.000Z",
          id: "100",
        },
      })
    ).resolves.toEqual({
      reviews: [
        expect.objectContaining({
          id: "91",
          image_url: "https://signed.test/review.jpg",
          imageCacheKey: "review-v1:viewer-1:member-1/review.jpg",
          recent_comments: [
            expect.objectContaining({ likes_count: 3, has_liked: true }),
          ],
        }),
      ],
      nextCursor: {
        insertedAt: review.inserted_at,
        id: "91",
      },
      hasMore: true,
    });

    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockRpc).toHaveBeenCalledWith("get_feed_page_v1", {
      p_cursor_id: 100,
      p_cursor_inserted_at: "2026-08-23T11:00:00.000Z",
      p_exclude_blocked: true,
      p_followed_only: true,
      p_limit: 20,
      p_location_id: null,
      p_user_id: null,
      p_viewer: "viewer-1",
    });
    expect(mockRpc).toHaveBeenCalledWith("get_mention_spans_v1", {
      p_comment_ids: [7],
      p_review_ids: [91],
    });
    expect(mockGetReviewImageUrls).toHaveBeenCalledTimes(1);
  });
});
