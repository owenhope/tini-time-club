import type { DateRange } from "@/lib/range";

export type StoreDay = {
  day: string;
  downloads: number | null;
  impressions: number | null;
  conversion: number | null;
};
export type StoreReport = {
  status: "ready" | "pending" | "unconfigured" | "error";
  message: string;
  days: StoreDay[];
  downloads: number | null;
  impressions: number | null;
  conversion: number | null;
};
export type ReportRow = Record<string, string>;
export type AppleBatch = { processed: string; rows: ReportRow[] };
export const emptyStoreReport = (
  status: StoreReport["status"],
  message: string
): StoreReport => ({
  status,
  message,
  days: [],
  downloads: null,
  impressions: null,
  conversion: null,
});

/** Handles quoted separators, escaped quotes and embedded newlines in store exports. */
export function parseReport(text: string, separator: "," | "\t"): ReportRow[] {
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === separator || c === "\n")) {
      row.push(cell.replace(/\r$/, ""));
      cell = "";
      if (c === "\n") {
        records.push(row);
        row = [];
      }
    } else cell += c;
  }
  if (quoted) throw new Error("Malformed report");
  if (cell || row.length) {
    row.push(cell.replace(/\r$/, ""));
    records.push(row);
  }
  const headers = records
    .shift()
    ?.map((h) => h.trim().replace(/\s+/g, " ").toLowerCase());
  if (!headers?.includes("date")) throw new Error("Missing report date");
  return records
    .filter((r) => r.some(Boolean))
    .map((r) => {
      if (r.length !== headers.length) throw new Error("Malformed row");
      return Object.fromEntries(headers.map((h, i) => [h, r[i]]));
    });
}
function count(row: ReportRow, key: string) {
  const raw = row[key];
  if (raw == null || !/^\d+$/.test(raw))
    throw new Error("Invalid report count");
  return Number(raw);
}
function dated(row: ReportRow) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date))
    throw new Error("Invalid report date");
  return row.date;
}

/** Apple reissues complete date partitions, not increments. Keep all segments of the newest batch. */
export function latestAppleRows(batches: AppleBatch[]) {
  const dates = new Map<string, { processed: string; rows: ReportRow[] }>();
  for (const batch of [...batches].sort((a, b) =>
    a.processed.localeCompare(b.processed)
  )) {
    const grouped = new Map<string, ReportRow[]>();
    for (const row of batch.rows) {
      const date = dated(row);
      grouped.set(date, [...(grouped.get(date) ?? []), row]);
    }
    for (const [date, rows] of grouped)
      dates.set(date, { processed: batch.processed, rows });
  }
  return [...dates.values()].flatMap((x) => x.rows);
}
function series(
  range: DateRange,
  downloads: Map<string, number>,
  impressions: Map<string, number>,
  conversionDownloads = downloads
): StoreReport {
  const days: StoreDay[] = [];
  for (
    let time = range.since.getTime();
    time <= range.until.getTime();
    time += 86400000
  ) {
    const day = new Date(time).toISOString().slice(0, 10);
    const d = downloads.get(day) ?? null;
    const i = impressions.get(day) ?? null;
    const n = conversionDownloads.get(day) ?? null;
    days.push({
      day,
      downloads: d,
      impressions: i,
      conversion: n !== null && i !== null && i > 0 ? (n / i) * 100 : null,
    });
  }
  const sum = (key: "downloads" | "impressions") =>
    days.some((d) => d[key] !== null)
      ? days.reduce((s, d) => s + (d[key] ?? 0), 0)
      : null;
  const paired = days.filter((d) => d.conversion !== null);
  const denominator = paired.reduce((s, d) => s + (d.impressions ?? 0), 0);
  return {
    status: "ready",
    message: "",
    days,
    downloads: sum("downloads"),
    impressions: sum("impressions"),
    conversion: denominator
      ? (paired.reduce((s, d) => s + (conversionDownloads.get(d.day) ?? 0), 0) /
          denominator) *
        100
      : null,
  };
}
export function appleStoreReport(
  downloadBatches: AppleBatch[],
  discoveryBatches: AppleBatch[],
  range: DateRange,
  appId: string
) {
  const downloads = new Map<string, number>();
  const impressions = new Map<string, number>();
  for (const row of latestAppleRows(downloadBatches)) {
    if (row["app apple identifier"] !== appId) continue;
    const day = dated(row);
    downloads.set(day, downloads.get(day) ?? 0);
    if (
      ["first-time download", "redownload"].includes(
        row["download type"]?.toLowerCase()
      )
    )
      downloads.set(day, downloads.get(day)! + count(row, "counts"));
  }
  for (const row of latestAppleRows(discoveryBatches)) {
    if (row["app apple identifier"] !== appId) continue;
    const day = dated(row);
    impressions.set(day, impressions.get(day) ?? 0);
    if (
      row.event?.toLowerCase() === "impression" &&
      row["page type"]?.toLowerCase() === "no page"
    )
      impressions.set(day, impressions.get(day)! + count(row, "counts"));
  }
  return series(range, downloads, impressions);
}
export function playStoreReport(
  installs: ReportRow[],
  performance: ReportRow[],
  range: DateRange,
  packageName: string
) {
  const downloads = new Map<string, number>();
  const visitors = new Map<string, number>();
  const acquisitions = new Map<string, number>();
  for (const row of installs) {
    if (row["package name"] !== packageName) continue;
    const day = dated(row);
    downloads.set(
      day,
      (downloads.get(day) ?? 0) + count(row, "daily device installs")
    );
  }
  for (const row of performance) {
    if (row["package name"] !== packageName) continue;
    const day = dated(row);
    visitors.set(
      day,
      (visitors.get(day) ?? 0) + count(row, "store listing visitors")
    );
    acquisitions.set(
      day,
      (acquisitions.get(day) ?? 0) + count(row, "store listing acquisitions")
    );
  }
  return series(range, downloads, visitors, acquisitions);
}
