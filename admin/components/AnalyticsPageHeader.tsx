import { PageHeader } from "@/components/AdminPrimitives";
import RangePicker from "@/components/RangePicker";
import type { DateRange } from "@/lib/range";

/** Shared header and date-control placement for analytics screens. */
export default function AnalyticsPageHeader({
  title,
  description,
  range,
  path,
  eyebrow = "Analytics",
  extraQuery,
}: {
  title: string;
  description: string;
  range: DateRange;
  path: string;
  eyebrow?: string;
  extraQuery?: string;
}) {
  return (
    <PageHeader
      eyebrow={eyebrow}
      title={title}
      description={description}
      density="compact"
      surface="transparent"
      actions={
        <RangePicker
          key={`${path}:${range.query}:${extraQuery ?? ""}`}
          path={path}
          range={range}
          extraQuery={extraQuery}
        />
      }
    />
  );
}
