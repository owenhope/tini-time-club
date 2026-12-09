import AnalyticsNavigation from "@/components/AnalyticsNavigation";
import AnalyticsPageHeader from "@/components/AnalyticsPageHeader";
import type { DateRange } from "@/lib/range";

const SCREENS = [
  { href: "/admin/analytics", label: "Overview", key: "overview" },
  {
    href: "/admin/analytics/features",
    label: "Feature usage",
    key: "features",
  },
  { href: "/admin/analytics/growth", label: "Growth", key: "growth" },
  {
    href: "/admin/analytics/engagement",
    label: "Engagement",
    key: "engagement",
  },
  {
    href: "/admin/analytics/content",
    label: "Content & places",
    key: "content",
  },
  {
    href: "/admin/analytics/passport",
    label: "Passport",
    key: "passport",
  },
] as const;

export default function AnalyticsHeader({
  active,
  range,
  title,
  description,
  extraQuery,
}: {
  active: (typeof SCREENS)[number]["key"];
  range: DateRange;
  title: string;
  description: string;
  extraQuery?: string;
}) {
  const path =
    SCREENS.find((screen) => screen.key === active)?.href ?? SCREENS[0].href;
  return (
    <>
      <AnalyticsPageHeader
        title={title}
        description={description}
        path={path}
        range={range}
        extraQuery={extraQuery}
      />
      <AnalyticsNavigation
        active={active}
        label="Analytics screens"
        items={SCREENS.map((screen) => ({
          ...screen,
          href: `${screen.href}?${range.query}`,
        }))}
      />
    </>
  );
}
