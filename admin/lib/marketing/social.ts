import "server-only";
import { unstable_cache } from "next/cache";
import { metricNumber, type MarketingReport } from "./types";

const metrics = [
  { name: "reach", label: "Accounts reached" },
  { name: "views", label: "Views" },
  { name: "total_interactions", label: "Interactions" },
];

/** Direct Meta integration using Instagram API with Facebook Login. */
export async function fetchSocialMarketing(
  now = new Date()
): Promise<MarketingReport> {
  const until = new Date(now);
  until.setUTCHours(0, 0, 0, 0);
  const since = new Date(until.getTime() - 28 * 86400000);
  const report: MarketingReport = {
    source: "Instagram · Meta",
    period: `${since.toISOString().slice(0, 10)} – ${new Date(until.getTime() - 86400000).toISOString().slice(0, 10)} · UTC`,
    status: "unconfigured",
    message:
      "Connect Instagram directly to see social performance here. Other social channels are not connected.",
    metrics: metrics.map(({ label }) => ({ label, value: null })),
  };
  const { INSTAGRAM_ACCOUNT_ID, INSTAGRAM_ACCESS_TOKEN } = process.env;
  const version = process.env.META_GRAPH_API_VERSION || "v27.0";
  if (!INSTAGRAM_ACCOUNT_ID || !INSTAGRAM_ACCESS_TOKEN) return report;
  try {
    if (!/^\d+$/.test(INSTAGRAM_ACCOUNT_ID) || !/^v\d+\.\d+$/.test(version))
      throw new Error("Invalid configuration");
    // Keep credentials out of cache keys. Only decoded reports are cached.
    const load = unstable_cache(
      async (): Promise<MarketingReport> => {
        const url = new URL(
          `https://graph.facebook.com/${version}/${INSTAGRAM_ACCOUNT_ID}/insights`
        );
        url.searchParams.set(
          "metric",
          metrics.map(({ name }) => name).join(",")
        );
        url.searchParams.set("period", "day");
        url.searchParams.set("metric_type", "total_value");
        url.searchParams.set("since", String(since.getTime() / 1000));
        url.searchParams.set("until", String(until.getTime() / 1000));
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${INSTAGRAM_ACCESS_TOKEN}` },
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error("Report unavailable");
        const data = await response.json();
        if (!Array.isArray(data.data)) throw new Error("Invalid report");
        return {
          ...report,
          status: "ready",
          message:
            "Instagram performance reported directly by Meta. Unavailable metrics display a dash; other social channels are not connected.",
          metrics: metrics.map(({ name, label }) => ({
            label,
            value: metricNumber(
              data.data.find(
                (metric: { name?: string }) => metric.name === name
              )?.total_value?.value
            ),
          })),
        };
      },
      [
        "instagram-social-v1",
        INSTAGRAM_ACCOUNT_ID,
        version,
        since.toISOString(),
        until.toISOString(),
      ],
      { revalidate: 300 }
    );
    return await load();
  } catch {
    return {
      ...report,
      status: "error",
      message:
        "Instagram reporting is temporarily unavailable. Check account permissions and token expiry, then refresh to retry.",
    };
  }
}
