import {
  decodeWebReports,
  webReportRequests,
  WEB_METRICS,
} from "@/lib/marketing/webModel";
import { parseRange } from "@/lib/range";
const range = parseRange({ from: "2026-12-01", to: "2026-12-03" });
const headers = WEB_METRICS.map(({ name }) => ({ name }));
const report = (rows: unknown[] = [], dimension?: string) => ({
  metricHeaders: headers,
  dimensionHeaders: dimension ? [{ name: dimension }] : [],
  rows,
});
const row = (values: number[], dimension?: string) => ({
  metricValues: values.map((value) => ({ value: String(value) })),
  dimensionValues: dimension ? [{ value: dimension }] : [],
});

test("custom dates are inclusive and comparison is equal length without overlap", () => {
  const requests = webReportRequests(range);
  expect(requests[0].dateRanges).toEqual([
    { startDate: "2026-12-01", endDate: "2026-12-03" },
  ]);
  expect(requests[1].dateRanges).toEqual([
    { startDate: "2026-11-28", endDate: "2026-11-30" },
  ]);
});

test("zero-fills missing dates and keeps deduplicated visitors separate from daily totals", () => {
  const result = decodeWebReports(
    {
      reports: [
        report([row([3, 8, 12, 4])]),
        report([row([2, 4, 6, 1])]),
        report(
          [row([2, 4, 6, 2], "20261201"), row([2, 4, 6, 2], "20261203")],
          "date"
        ),
        report([row([3, 8, 12, 4], "google / organic")], "sessionSourceMedium"),
        report(
          [row([3, 8, 12, 4], "Organic Search")],
          "sessionDefaultChannelGroup"
        ),
      ],
    },
    range
  );
  expect(result.metrics[0]).toEqual({
    label: "Active visitors",
    value: 3,
    previous: 2,
  });
  expect(result.sessions.map((day) => day.count)).toEqual([4, 0, 4]);
  expect(result.sources[0].label).toBe("google / organic");
});

test("malformed and missing metric values fail instead of becoming zeros", () => {
  expect(() =>
    decodeWebReports(
      { reports: Array.from({ length: 5 }, () => report([row([])])) },
      range
    )
  ).toThrow();
  expect(() => decodeWebReports({ reports: [] }, range)).toThrow();
});

test("empty successful reports create a complete zero series", () => {
  const result = decodeWebReports(
    { reports: Array.from({ length: 5 }, () => report()) },
    range
  );
  expect(result.sessions).toHaveLength(3);
  expect(result.sessions.every((day) => day.count === 0)).toBe(true);
  expect(result.sources).toEqual([]);
});
