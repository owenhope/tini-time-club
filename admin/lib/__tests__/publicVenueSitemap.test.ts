import { listIndexableVenues } from "../publicVenueSitemap";

const mockRpc = jest.fn();
const mockFrom = jest.fn();
jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: () => ({ rpc: mockRpc, from: mockFrom }),
}));
const row = (id: string) => ({
  location_id: id,
  last_modified: "2026-12-01T00:00:00Z",
});
const reply = (result: unknown) => mockRpc.mockResolvedValueOnce(result);
beforeEach(() => jest.clearAllMocks());

it("pages by exact numeric cursor and reads current visibility on each request", async () => {
  const page = Array.from({ length: 1000 }, (_, i) =>
    row(String(BigInt("9007199254740993") + BigInt(i)))
  );
  reply({ data: page });
  reply({ data: [row("9007199254741993")] });
  reply({ data: [] });
  const venues = await listIndexableVenues();
  expect(venues).toHaveLength(1001);
  expect(venues[0]).toEqual({
    id: page[0].location_id,
    lastModified: new Date(page[0].last_modified),
  });
  expect(mockRpc).toHaveBeenLastCalledWith("get_public_venue_sitemap_v1", {
    p_after: page[999].location_id,
    p_limit: 1000,
  });
  expect(await listIndexableVenues()).toEqual([]);
});

it("rejects out-of-order rows and surfaces permission errors", async () => {
  reply({ data: [row("22"), row("2")] });
  await expect(listIndexableVenues()).rejects.toThrow("Invalid sitemap page");
  reply({ error: { code: "42501" } });
  await expect(listIndexableVenues()).rejects.toEqual({ code: "42501" });
  expect(mockFrom).not.toHaveBeenCalled();
});

it("keeps the public profile filters when the RPC is not deployed yet", async () => {
  reply({ error: { code: "PGRST202" } });
  const query = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    not: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: async () => ({
      data: [{ location: 3, inserted_at: row("3").last_modified }],
    }),
  };
  mockFrom.mockReturnValue(query);
  expect(await listIndexableVenues()).toHaveLength(1);
  expect(query.eq.mock.calls).toEqual([
    ["state", 1],
    ["profile.is_public", true],
    ["profile.deleted", false],
  ]);
});
