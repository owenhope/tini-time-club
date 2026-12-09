import "server-only";
import { JWT } from "google-auth-library";
import type { MarketingReport } from "./types";
import { parseRange, type DateRange } from "@/lib/range";
import { WEB_METRICS, webReportRequests, decodeWebReports } from "./webModel";

type WebReport = MarketingReport & {
  analytics?: ReturnType<typeof decodeWebReports>;
};

export async function fetchWebMarketing(
  range: DateRange = parseRange({})
): Promise<WebReport> {
  const report: WebReport = {
    source: "Google Analytics",
    period: range.label,
    status: "unconfigured",
    message:
      "Connect Google Analytics reporting to see website performance here.",
    metrics: WEB_METRICS.map(({ label }) => ({ label, value: null })),
  };
  const { GA4_PROPERTY_ID, GA4_CLIENT_EMAIL, GA4_PRIVATE_KEY } = process.env;
  if (!GA4_PROPERTY_ID || !GA4_CLIENT_EMAIL || !GA4_PRIVATE_KEY) return report;
  try {
    if (!/^\d+$/.test(GA4_PROPERTY_ID)) throw new Error("Invalid property");
    const client = new JWT({
      email: GA4_CLIENT_EMAIL,
      key: GA4_PRIVATE_KEY.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
    });
    const { token } = await client.getAccessToken();
    if (!token) throw new Error("Missing token");
    const response = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/properties/${GA4_PROPERTY_ID}:batchRunReports`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ requests: webReportRequests(range) }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!response.ok) throw new Error("Report unavailable");
    const analytics = decodeWebReports(await response.json(), range);
    return {
      ...report,
      status: "ready",
      message: "Website activity reported directly by Google Analytics.",
      metrics: analytics.metrics,
      analytics,
    };
  } catch {
    return {
      ...report,
      status: "error",
      message:
        "Website reporting is temporarily unavailable. Check the reporting connection and refresh to retry.",
    };
  }
}
