import {
  appleStoreReport,
  playStoreReport,
  parseReport,
} from "@/lib/marketing/storeModel";
import { parseRange } from "@/lib/range";
const range = parseRange({ from: "2026-12-01", to: "2026-12-03" });
const download = (date: string, type: string, n: string) => ({
  date,
  "app apple identifier": "123",
  "download type": type,
  counts: n,
});
const impression = (date: string, event: string, n: string) => ({
  date,
  "app apple identifier": "123",
  event,
  "page type": "No page",
  counts: n,
});
test("Apple uses newest complete date partition, includes redownloads, excludes updates", () => {
  const result = appleStoreReport(
    [
      {
        processed: "2026-12-02",
        rows: [download("2026-12-01", "First-time Download", "50")],
      },
      {
        processed: "2026-12-03",
        rows: [
          download("2026-12-01", "First-time Download", "2"),
          download("2026-12-01", "Redownload", "1"),
          download("2026-12-01", "Auto-update", "100"),
        ],
      },
    ],
    [
      {
        processed: "2026-12-03",
        rows: [
          impression("2026-12-01", "Impression", "20"),
          impression("2026-12-01", "Tap", "5"),
        ],
      },
    ],
    range,
    "123"
  );
  expect(result.downloads).toBe(3);
  expect(result.impressions).toBe(20);
  expect(result.conversion).toBe(15);
  expect(result.days[1]).toEqual({
    day: "2026-12-02",
    downloads: null,
    impressions: null,
    conversion: null,
  });
});
test("conversion is a weighted ratio of matched days, not mean of percentages", () => {
  const rows = [
    download("2026-12-01", "Redownload", "1"),
    download("2026-12-02", "Redownload", "9"),
    download("2026-12-03", "Redownload", "80"),
  ];
  const result = appleStoreReport(
    [{ processed: "2026-12-04", rows }],
    [
      {
        processed: "2026-12-04",
        rows: [
          impression("2026-12-01", "Impression", "2"),
          impression("2026-12-02", "Impression", "90"),
        ],
      },
    ],
    range,
    "123"
  );
  expect(result.downloads).toBe(90);
  expect(result.conversion).toBeCloseTo((10 / 92) * 100);
});
test("zero denominator remains unavailable and unrelated apps/dates are excluded", () => {
  const result = appleStoreReport(
    [
      {
        processed: "2026-12-04",
        rows: [
          download("2026-11-30", "Redownload", "5"),
          download("2026-12-01", "Redownload", "0"),
        ],
      },
    ],
    [
      {
        processed: "2026-12-04",
        rows: [impression("2026-12-01", "Impression", "0")],
      },
    ],
    range,
    "123"
  );
  expect(result.downloads).toBe(0);
  expect(result.conversion).toBeNull();
  expect(result.days[0].conversion).toBeNull();
});
test("CSV supports UTF BOM, commas, quotes, multiline fields and rejects malformed rows", () => {
  expect(
    parseReport(
      '\uFEFFDate,Name,Count\r\n2026-12-01,"A, ""B""\nC",3\r\n',
      ","
    )[0]
  ).toEqual({ date: "2026-12-01", name: 'A, "B"\nC', count: "3" });
  expect(() => parseReport("Date,Count\n2026-12-01", ",")).toThrow();
  expect(() => parseReport('Date,Count\n2026-12-01,"3', ",")).toThrow();
});
test("Play conversion uses listing acquisitions, not all device installs", () => {
  const result = playStoreReport(
    [
      {
        date: "2026-12-01",
        "package name": "app",
        "daily device installs": "20",
      },
    ],
    [
      {
        date: "2026-12-01",
        "package name": "app",
        "store listing visitors": "10",
        "store listing acquisitions": "2",
      },
    ],
    range,
    "app"
  );
  expect(result.downloads).toBe(20);
  expect(result.impressions).toBe(10);
  expect(result.conversion).toBe(20);
});
test("malformed numeric fields fail rather than silently showing zero", () => {
  expect(() =>
    playStoreReport(
      [
        {
          date: "2026-12-01",
          "package name": "app",
          "daily device installs": "",
        },
      ],
      [],
      range,
      "app"
    )
  ).toThrow();
});
