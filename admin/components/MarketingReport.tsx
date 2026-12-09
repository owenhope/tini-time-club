import MetricTile from "@/components/MetricTile";
import type { MarketingReport as Report } from "@/lib/marketing/types";

export default function MarketingReport({ report }: { report: Report }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
        <p>
          {report.source} · {report.period}
        </p>
        <p className="font-bold">
          {report.status === "ready"
            ? "Connected"
            : report.status === "error"
              ? "Unable to refresh"
              : "Not connected"}
        </p>
      </div>
      <div className="grid grid-cols-12 gap-4">
        {report.metrics.map((metric) => (
          <MetricTile
            key={metric.label}
            label={metric.label}
            value={metric.value ?? "—"}
            className="col-span-12 md:col-span-4"
          />
        ))}
      </div>
      {report.status !== "ready" && (
        <p className="text-sm leading-6 text-stone-500">{report.message}</p>
      )}
    </div>
  );
}
