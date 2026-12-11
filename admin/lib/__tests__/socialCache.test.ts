import { fetchSocialPosts } from "@/lib/marketing/socialPosts";
import { fetchSocialMarketing } from "@/lib/marketing/social";
import { parseRange } from "@/lib/range";

jest.mock("server-only", () => ({}), { virtual: true });
const mockReports = new Map<string, unknown>();
jest.mock("next/cache", () => ({
  unstable_cache:
    (
      load: () => Promise<unknown>,
      keys: string[],
      options: { revalidate: number }
    ) =>
    async () => {
      expect(options.revalidate).toBe(300);
      const key = JSON.stringify(keys);
      if (!mockReports.has(key)) mockReports.set(key, await load());
      return mockReports.get(key);
    },
}));

it("reuses successful reports by account and UTC range, without retaining failed requests or credentials", async () => {
  const env = process.env;
  const original = global.fetch;
  const mock = jest
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });
  process.env = {
    ...env,
    INSTAGRAM_ACCOUNT_ID: "321",
    INSTAGRAM_ACCESS_TOKEN: "fixture-only",
  };
  global.fetch = mock;
  try {
    const days = parseRange({ days: "7" });
    expect((await fetchSocialPosts(days)).status).toBe("error");
    expect((await fetchSocialPosts(days)).status).toBe("ready");
    await fetchSocialPosts(days);
    expect(mock).toHaveBeenCalledTimes(2);
    await fetchSocialPosts(parseRange({ days: "30" }));
    await fetchSocialMarketing(new Date("2026-12-11T06:00Z"));
    await fetchSocialMarketing(new Date("2026-12-11T10:00Z"));
    expect(mock).toHaveBeenCalledTimes(4);
    process.env.INSTAGRAM_ACCOUNT_ID = "322";
    await fetchSocialPosts(days);
    await fetchSocialMarketing(new Date("2026-12-11T10:00Z"));
    expect(mock).toHaveBeenCalledTimes(6);
    expect([...mockReports.keys()].join()).not.toContain("fixture-only");
  } finally {
    process.env = env;
    global.fetch = original;
  }
});
