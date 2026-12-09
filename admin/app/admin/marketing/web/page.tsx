import MarketingNavigation from "@/components/MarketingNavigation";
import AdminShell from "@/components/AdminShell";
import { DataTable, EmptyState } from "@/components/AdminPrimitives";
import AnalyticsPageHeader from "@/components/AnalyticsPageHeader";
import FeatureSection from "@/components/FeatureSection";
import MetricTile from "@/components/MetricTile";
import LineChart from "@/components/LineChart";
import DonutChart from "@/components/DonutChart";
import { fetchWebMarketing } from "@/lib/marketing/web";
import { parseRange } from "@/lib/range";

export const dynamic = "force-dynamic";

export default async function MarketingPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; from?: string; to?: string }>;
}) {
  const range = parseRange(await searchParams);
  const report = await fetchWebMarketing(range);
  const data = report.analytics;
  const channelTotal =
    data?.channels.reduce((sum, row) => sum + row.sessions, 0) ?? 0;
  return (
    <AdminShell active="marketing-web">
      <AnalyticsPageHeader
        eyebrow="Marketing"
        title="Web analytics"
        description="Website audience, activity, and the sources bringing people to Tini Time Club."
        range={range}
        path="/admin/marketing/web"
      />
      <MarketingNavigation
        active="web"
        query={range.query}
        context={`${data?.timeZone ?? "Analytics property time zone"} · Today may be incomplete`}
        source={{
          href: "https://analytics.google.com/",
          label: "Google Analytics",
        }}
      />
      <div className="space-y-8 px-8 pb-32 pt-6">
        {!data ? (
          <EmptyState>{report.message}</EmptyState>
        ) : (
          <>
            {data.limited && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                Google Analytics has applied privacy thresholds or grouped some
                detailed rows. Breakdowns may be incomplete.
              </p>
            )}
            <FeatureSection
              id="traffic"
              title="Website traffic"
              description="Selected period compared with the preceding period of the same length. Active visitors are deduplicated across the full period."
            >
              <div className="grid grid-cols-12 gap-4">
                {data.metrics.map((metric) => (
                  <MetricTile
                    key={metric.label}
                    label={metric.label}
                    value={metric.value}
                    previous={metric.previous}
                    className="col-span-12 md:col-span-6 xl:col-span-3"
                  />
                ))}
              </div>
              <div className="grid gap-4 xl:grid-cols-3">
                <LineChart
                  title="Sessions over time"
                  data={data.sessions}
                  color="#059669"
                  unit="sessions"
                />
                <LineChart
                  title="Page views over time"
                  data={data.views}
                  color="#7c3aed"
                  unit="views"
                />
                <LineChart
                  title="Engaged sessions"
                  data={data.engaged}
                  color="#b9cf1f"
                  unit="sessions"
                />
              </div>
            </FeatureSection>
            <FeatureSection
              id="acquisition"
              title="Where visitors came from"
              description="Session acquisition reported by Google Analytics. Direct traffic means no clear referring source; it does not necessarily mean someone typed the address."
            >
              {data.channels.length ? (
                <DonutChart
                  title="Traffic channels"
                  total={channelTotal}
                  unit="sessions"
                  rows={data.channels.map((row) => ({
                    key: row.label,
                    label: row.label,
                    count: row.sessions,
                    share: channelTotal ? row.sessions / channelTotal : 0,
                  }))}
                />
              ) : (
                <EmptyState>
                  No traffic channels reported in this period.
                </EmptyState>
              )}
              <p className="text-sm text-stone-500">
                Top {data.sources.length} of {data.sourceCount} source / medium
                pairs, ranked by sessions. Visitors can appear under more than
                one source.
              </p>
              <DataTable
                columns={[
                  "Source / medium",
                  "Sessions",
                  "Active visitors",
                  "Page views",
                  "Engaged sessions",
                ]}
                empty={
                  !data.sources.length ? (
                    <EmptyState>
                      No traffic sources reported in this period.
                    </EmptyState>
                  ) : undefined
                }
              >
                {data.sources.map((row) => (
                  <tr key={row.label}>
                    <td className="px-4 py-3 font-bold text-stone-900">
                      {row.label}
                    </td>
                    {[row.sessions, row.visitors, row.views, row.engaged].map(
                      (value, index) => (
                        <td
                          key={index}
                          className="px-4 py-3 font-mono tabular-nums text-stone-700"
                        >
                          {value.toLocaleString()}
                        </td>
                      )
                    )}
                  </tr>
                ))}
              </DataTable>
            </FeatureSection>
          </>
        )}
      </div>
    </AdminShell>
  );
}
