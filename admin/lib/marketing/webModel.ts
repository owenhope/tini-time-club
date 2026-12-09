import type { DateRange } from "@/lib/range";
import { metricNumber } from "./types";

export const WEB_METRICS = [
  { name: "activeUsers", label: "Active visitors" },
  { name: "sessions", label: "Sessions" },
  { name: "screenPageViews", label: "Page views" },
  { name: "engagedSessions", label: "Engaged sessions" },
];
const iso = (date: Date) => date.toISOString().slice(0, 10);
export function webReportRequests(range: DateRange) {
  const dates = { startDate: iso(range.since), endDate: iso(range.until) };
  const previous = {
    startDate: iso(new Date(range.since.getTime() - range.days * 86400000)),
    endDate: iso(new Date(range.since.getTime() - 86400000)),
  };
  const base = {
    dateRanges: [dates],
    metrics: WEB_METRICS.map(({ name }) => ({ name })),
    dimensionFilter: {
      filter: {
        fieldName: "platform",
        stringFilter: { matchType: "EXACT", value: "web" },
      },
    },
  };
  return [
    base,
    { ...base, dateRanges: [previous] },
    {
      ...base,
      dimensions: [{ name: "date" }],
      limit: "366",
      orderBys: [{ dimension: { dimensionName: "date" } }],
    },
    {
      ...base,
      dimensions: [{ name: "sessionSourceMedium" }],
      limit: "20",
      orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
    },
    {
      ...base,
      dimensions: [{ name: "sessionDefaultChannelGroup" }],
      limit: "50",
      orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
    },
  ];
}
type Row = {
  dimensionValues?: { value?: string }[];
  metricValues?: { value?: string }[];
};
type Report = {
  metricHeaders: { name: string }[];
  dimensionHeaders?: { name: string }[];
  rows?: Row[];
  rowCount?: number;
  metadata?: {
    timeZone?: string;
    subjectToThresholding?: boolean;
    dataLossFromOtherRow?: boolean;
  };
};

export function decodeWebReports(payload: unknown, range: DateRange) {
  if (
    !payload ||
    typeof payload !== "object" ||
    !("reports" in payload) ||
    !Array.isArray(payload.reports) ||
    payload.reports.length !== 5
  )
    throw new Error("Invalid reports");
  const reports = payload.reports as Report[];
  for (const report of reports) {
    if (
      !report ||
      !Array.isArray(report.metricHeaders) ||
      (report.rows !== undefined && !Array.isArray(report.rows))
    )
      throw new Error("Invalid report");
    for (const metric of WEB_METRICS) {
      if (!report.metricHeaders.some((header) => header.name === metric.name))
        throw new Error("Missing metric");
    }
  }
  const read = (report: Report, row: Row | undefined, name: string) => {
    if (!row) return 0;
    const index = report.metricHeaders.findIndex(
      (header) => header.name === name
    );
    const value = metricNumber(row.metricValues?.[index]?.value);
    if (value === null) throw new Error("Invalid metric");
    return value;
  };
  const dimension = (report: Report, row: Row, name: string) => {
    const index =
      report.dimensionHeaders?.findIndex((header) => header.name === name) ??
      -1;
    const value = row.dimensionValues?.[index]?.value;
    if (typeof value !== "string") throw new Error("Invalid dimension");
    return value;
  };
  const [current, previous, daily, sources, channels] = reports;
  const byDate = new Map(
    (daily.rows ?? []).map((row) => [dimension(daily, row, "date"), row])
  );
  const series = (name: string) =>
    Array.from({ length: range.days }, (_, index) => {
      const day = iso(new Date(range.since.getTime() + index * 86400000));
      return {
        day,
        count: read(daily, byDate.get(day.replaceAll("-", "")), name),
      };
    });
  const breakdown = (report: Report, name: string) =>
    (report.rows ?? []).map((row) => ({
      label: dimension(report, row, name),
      sessions: read(report, row, "sessions"),
      visitors: read(report, row, "activeUsers"),
      views: read(report, row, "screenPageViews"),
      engaged: read(report, row, "engagedSessions"),
    }));
  return {
    metrics: WEB_METRICS.map(({ name, label }) => ({
      label,
      value: read(current, current.rows?.[0], name),
      previous: read(previous, previous.rows?.[0], name),
    })),
    sessions: series("sessions"),
    views: series("screenPageViews"),
    engaged: series("engagedSessions"),
    sources: breakdown(sources, "sessionSourceMedium"),
    channels: breakdown(channels, "sessionDefaultChannelGroup"),
    sourceCount: sources.rowCount ?? sources.rows?.length ?? 0,
    timeZone: current.metadata?.timeZone ?? "Analytics property time zone",
    limited: reports.some(
      (report) =>
        report.metadata?.subjectToThresholding ||
        report.metadata?.dataLossFromOtherRow
    ),
  };
}
