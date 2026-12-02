import { getGoldenGlassRecipients } from "../goldenGlassService";
const mockRpc = jest.fn();
const mockRegulars = jest.fn();
jest.mock("@/utils/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}));
jest.mock("@/services/regularsService", () => ({
  getRegularsByLocation: (...args: unknown[]) => mockRegulars(...args),
}));
const row = {
  region_id: 1,
  location_id: 42,
  venue_name: "Venue",
  raw_overall: 4.5,
  distinct_reviewers: 3,
  latest_review_at: "2026-12-02",
  refreshed_at: "2026-12-02",
};
beforeEach(() => {
  jest.clearAllMocks();
  mockRpc.mockResolvedValue({ data: [row], error: null });
  mockRegulars.mockResolvedValue(new Map());
});
it("loads venue-only visitor data without any member-detail request", async () => {
  const result = await getGoldenGlassRecipients(1, { visitor: true });
  expect(mockRpc).toHaveBeenCalledWith("get_public_golden_glass_v1", {
    p_region_id: 1,
  });
  expect(mockRegulars).not.toHaveBeenCalled();
  expect(result[0].regulars).toEqual([]);
  expect(result[0].distinctReviewers).toBe(3);
});
it("keeps the existing authenticated interface and Regulars", async () => {
  await getGoldenGlassRecipients(1);
  expect(mockRpc).toHaveBeenCalledWith("get_golden_glass_v1", {
    p_region_id: 1,
  });
  expect(mockRegulars).toHaveBeenCalledWith([42]);
});
it("propagates failures rather than reporting an empty ranking", async () => {
  mockRpc.mockResolvedValue({ data: null, error: new Error("denied") });
  await expect(getGoldenGlassRecipients(1, { visitor: true })).rejects.toThrow(
    "denied"
  );
  expect(mockRegulars).not.toHaveBeenCalled();
});
