jest.mock("next/cache", () => ({
  unstable_cache: (load: () => unknown) => load,
}));
jest.mock("server-only", () => ({}));
jest.mock("google-auth-library", () => ({
  JWT: jest.fn(() => ({
    getAccessToken: async () => ({ token: "test-token" }),
  })),
}));

import { fetchWebMarketing } from "@/lib/marketing/web";
import { fetchSocialMarketing } from "@/lib/marketing/social";

const originalFetch = global.fetch;
const originalEnv = process.env;
const fetchMock = jest.fn();

beforeEach(() => {
  process.env = { ...originalEnv };
  for (const key of [
    "GA4_PROPERTY_ID",
    "GA4_CLIENT_EMAIL",
    "GA4_PRIVATE_KEY",
    "INSTAGRAM_ACCOUNT_ID",
    "INSTAGRAM_ACCESS_TOKEN",
  ])
    delete process.env[key];
  global.fetch = fetchMock;
  fetchMock.mockReset();
});
afterEach(() => {
  process.env = originalEnv;
  global.fetch = originalFetch;
});

const configureWeb = () =>
  Object.assign(process.env, {
    GA4_PROPERTY_ID: "123",
    GA4_CLIENT_EMAIL: "test@example.com",
    GA4_PRIVATE_KEY: "test",
  });
const configureSocial = () =>
  Object.assign(process.env, {
    INSTAGRAM_ACCOUNT_ID: "123",
    INSTAGRAM_ACCESS_TOKEN: "test-token",
  });

test("unconfigured sources never fetch or imply zero performance", async () => {
  for (const report of await Promise.all([
    fetchWebMarketing(),
    fetchSocialMarketing(),
  ])) {
    expect(report.status).toBe("unconfigured");
    expect(report.metrics.every((metric) => metric.value === null)).toBe(true);
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

test("web requests a filtered batch with the selected and preceding periods", async () => {
  configureWeb();
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({
      reports: Array.from({ length: 5 }, () => ({
        metricHeaders: [
          "activeUsers",
          "sessions",
          "screenPageViews",
          "engagedSessions",
        ].map((name) => ({ name })),
      })),
    }),
  });
  const report = await fetchWebMarketing();
  expect(report.status).toBe("ready");
  expect(report.metrics.map((metric) => metric.value)).toEqual([0, 0, 0, 0]);
  const request = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(request.requests).toHaveLength(5);
  expect(
    request.requests.every((item: { dimensionFilter: unknown }) =>
      Boolean(item.dimensionFilter)
    )
  ).toBe(true);
  expect(request.requests[3].dimensions).toEqual([
    { name: "sessionSourceMedium" },
  ]);
});

test("upstream failures do not leak response details or show zeroes", async () => {
  configureWeb();
  configureSocial();
  fetchMock.mockResolvedValue({ ok: false });
  for (const report of await Promise.all([
    fetchWebMarketing(),
    fetchSocialMarketing(),
  ])) {
    expect(report.status).toBe("error");
    expect(report.metrics.every((metric) => metric.value === null)).toBe(true);
  }
});

test("Instagram uses direct Meta totals and preserves unavailable metrics", async () => {
  configureSocial();
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({
      data: [
        { name: "reach", total_value: { value: 125 } },
        { name: "views", total_value: { value: 0 } },
      ],
    }),
  });
  const report = await fetchSocialMarketing(new Date("2026-12-04T19:19:00Z"));
  expect(report.metrics.map((metric) => metric.value)).toEqual([125, 0, null]);
  const url = fetchMock.mock.calls[0][0] as URL;
  expect(url.hostname).toBe("graph.facebook.com");
  expect(url.searchParams.has("access_token")).toBe(false);
  expect(
    Number(url.searchParams.get("until")) -
      Number(url.searchParams.get("since"))
  ).toBe(28 * 86400);
});

test("malformed upstream reports are unavailable", async () => {
  configureWeb();
  configureSocial();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
  expect((await fetchWebMarketing()).status).toBe("error");
  expect((await fetchSocialMarketing()).status).toBe("error");
});
