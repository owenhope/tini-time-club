import FeatureSection from "@/components/FeatureSection";
import MetricTile from "@/components/MetricTile";
import LineChart from "@/components/LineChart";
import { EmptyState } from "@/components/AdminPrimitives";
import type { StoreReport } from "@/lib/marketing/storeModel";

export default function StoreAcquisition({
  platform,
  report,
}: {
  platform: "apple" | "play";
  report: StoreReport;
}) {
  const apple = platform === "apple";
  const labels = {
    downloads: apple ? "Downloads" : "Device installs",
    impressions: apple ? "Icon impressions" : "Listing visitors",
    conversion: apple ? "Downloads / impressions" : "Listing conversion",
  };
  const knownDays = report.days.filter(
    (d) => d.downloads !== null || d.impressions !== null
  );
  return (
    <FeatureSection
      id={`${platform}-acquisition`}
      title={apple ? "App Store · iOS" : "Google Play · Android"}
      description={report.message}
    >
      {report.status !== "ready" ? (
        <EmptyState>
          {report.status === "pending"
            ? "Waiting for store reports"
            : report.status === "unconfigured"
              ? "Reporting connection needed"
              : "Reporting unavailable"}
        </EmptyState>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <MetricTile
              label={labels.downloads}
              value={report.downloads ?? "—"}
              hint={
                apple
                  ? "First-time downloads and redownloads; excludes updates and restores."
                  : "All reported device installs; separate from listing acquisitions."
              }
            />
            <MetricTile
              label={labels.impressions}
              value={report.impressions ?? "—"}
              hint={
                apple
                  ? "Non-unique icon impressions; excludes product page views."
                  : "Sum of daily listing visitors; not total store impressions."
              }
            />
            <MetricTile
              label={labels.conversion}
              value={
                report.conversion === null
                  ? "—"
                  : `${report.conversion.toFixed(1)}%`
              }
              hint={
                apple
                  ? "Ratio for days with both reports. Not Apple’s unique-device conversion."
                  : "Weighted by visitors, using days with reported listing data."
              }
            />
          </div>
          <p className="text-xs text-stone-500">
            {knownDays.length
              ? `Reported activity: ${knownDays[0].day} – ${knownDays[knownDays.length - 1].day}. Totals cover available data; gaps are not zero.`
              : "No activity rows reported for the selected dates. Missing or privacy-suppressed values are not treated as zero."}
          </p>
          <div className="grid gap-4 xl:grid-cols-3">
            {(["downloads", "impressions", "conversion"] as const).map(
              (key, i) => (
                <LineChart
                  key={key}
                  title={`${labels[key]} over time`}
                  data={report.days.map((d) => ({ day: d.day, count: d[key] }))}
                  color={["#059669", "#7c3aed", "#b9cf1f"][i]}
                  unit={key === "conversion" ? "%" : labels[key].toLowerCase()}
                  percentage={key === "conversion"}
                  summary={
                    key === "conversion"
                      ? report.conversion === null
                        ? "Unavailable"
                        : `${report.conversion.toFixed(1)}% weighted ratio`
                      : report[key] === null
                        ? "Unavailable"
                        : `${report[key]?.toLocaleString()} reported`
                  }
                />
              )
            )}
          </div>
        </>
      )}
    </FeatureSection>
  );
}
