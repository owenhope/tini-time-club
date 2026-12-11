import { fetchLivePlatformMix } from "../platformData";
import { fetchReviewCounts } from "../reviewData";

const mockFrom = jest.fn();
jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: () => ({ from: mockFrom }),
}));
beforeEach(() => jest.clearAllMocks());

it("computes both Live windows from one paginated read, including the 15-minute boundary", async () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  const clock = jest.spyOn(Date, "now").mockReturnValue(now);
  const row = {
    audience: "member",
    platform: "ios",
    user_id: "m",
    last_seen_at: "2026-12-11T11:45:00Z",
  };
  const query = {
    select: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: jest
      .fn()
      .mockResolvedValueOnce({ data: Array(1000).fill(row) })
      .mockResolvedValueOnce({
        data: [
          { ...row, user_id: "other", last_seen_at: "2026-12-11T11:44:59Z" },
        ],
      }),
  };
  mockFrom.mockReturnValue(query);
  try {
    const { platformsNow, platformsWeek } = await fetchLivePlatformMix();
    expect(platformsNow.members.ios).toBe(1);
    expect(platformsWeek.members.ios).toBe(2);
    expect(query.range.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(query.gte).toHaveBeenCalledWith(
      "last_seen_at",
      "2026-12-04T12:00:00.000Z"
    );
  } finally {
    clock.mockRestore();
  }
});

it("avoids a duplicate unfiltered count and keeps global counts for filtered pages", async () => {
  const query = {
    select: jest.fn().mockReturnThis(),
    count: 32,
    eq: async () => ({ count: 21 }),
  };
  mockFrom.mockReturnValue(query);
  const expected = { total: 32, active: 21, inactive: 11 };
  expect(await fetchReviewCounts(Promise.resolve({ total: 32 }))).toEqual(
    expected
  );
  expect(mockFrom).toHaveBeenCalledTimes(1);
  mockFrom.mockClear();
  expect(await fetchReviewCounts()).toEqual(expected);
  expect(mockFrom).toHaveBeenCalledTimes(2);
});
