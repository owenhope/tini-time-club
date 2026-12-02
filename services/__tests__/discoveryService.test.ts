const mockRpc = jest.fn();

jest.mock("@/utils/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}));

import { getDiscoverProfilesPage } from "@/services/discoveryService";

describe("cursor discovery", () => {
  beforeEach(() => mockRpc.mockReset());

  it("passes the opaque profile cursor back to the versioned RPC", async () => {
    const cursor = {
      reviewCount: 10,
      followerCount: 4,
      username: "olive",
      id: "member-1",
    };
    mockRpc.mockResolvedValue({
      data: { items: [], nextCursor: cursor, hasMore: true },
      error: null,
    });

    await expect(
      getDiscoverProfilesPage({ query: "oli", cursor, limit: 25 })
    ).resolves.toEqual({ items: [], nextCursor: cursor, hasMore: true });
    expect(mockRpc).toHaveBeenCalledWith("get_discover_profiles_page_v1", {
      p_cursor: cursor,
      p_limit: 25,
      p_search: "oli",
    });
  });

  it("normalizes discovered members and retains pagination and ordering", async () => {
    const cursor = { id: "member-3" };
    mockRpc.mockResolvedValue({
      data: {
        items: [
          {
            id: "member-1",
            username: "olive",
            passport_points: 500,
            review_count: 2,
            follower_count: 8,
          },
          { id: "member-2", username: "twist", passport_points: 0 },
          { id: "member-3", username: "dry" },
          { id: " " },
        ],
        nextCursor: cursor,
        hasMore: true,
      },
      error: null,
    });
    const page = await getDiscoverProfilesPage();
    expect(page.items.map((member) => member.passport_points)).toEqual([
      500,
      0,
      null,
    ]);
    expect(page.items[0]).toMatchObject({ review_count: 2, follower_count: 8 });
    expect(page.nextCursor).toEqual(cursor);
    expect(page.hasMore).toBe(true);
  });
});
