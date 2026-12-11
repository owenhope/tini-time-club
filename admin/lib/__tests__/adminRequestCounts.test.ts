import { fetchMemberSummary } from "../analyticsData";
import { fetchLivePlatformMix } from "../platformData";
import { fetchReviewCounts } from "../reviewData";

const mockRpc = jest.fn();
const mockFrom = jest.fn();
jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: () => ({ from: mockFrom, rpc: mockRpc }),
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

it("loads all member counts in one request and rejects incomplete tier totals", async () => {
  const counts = { total: 12, verified: 3, deleted: 2 };
  mockRpc.mockResolvedValueOnce({ data: { ...counts, tiers: [4, 3, 2, 1] } });
  const summary = await fetchMemberSummary();
  expect(summary.counts).toEqual(counts);
  expect(summary.tierDistribution.map((row) => row.count)).toEqual([
    4, 3, 2, 1,
  ]);
  expect(mockRpc).toHaveBeenCalledTimes(1);
  expect(mockFrom).not.toHaveBeenCalled();
  mockRpc.mockResolvedValueOnce({ data: { ...counts, tiers: [4] } });
  await expect(fetchMemberSummary()).rejects.toThrow("Invalid member summary");
});

it("falls back to the existing seven counts only for a missing summary RPC", async () => {
  mockRpc.mockResolvedValueOnce({ error: { code: "PGRST202" } });
  mockFrom.mockImplementation(() => ({
    count: 1,
    select() {
      return this;
    },
    eq() {
      return this;
    },
    or() {
      return this;
    },
    gte() {
      return this;
    },
    lt() {
      return this;
    },
  }));
  const { counts, tierDistribution } = await fetchMemberSummary();
  expect(counts.total).toBe(1);
  expect(tierDistribution).toHaveLength(4);
  expect(mockFrom).toHaveBeenCalledTimes(7);
});
