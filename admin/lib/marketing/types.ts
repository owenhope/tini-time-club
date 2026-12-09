export type MarketingMetric = { label: string; value: number | null };
export type MarketingReport = {
  source: string;
  period: string;
  status: "ready" | "unconfigured" | "error";
  message: string;
  metrics: MarketingMetric[];
};

export function metricNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}
