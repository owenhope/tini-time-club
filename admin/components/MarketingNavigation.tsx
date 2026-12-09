import AnalyticsNavigation from "@/components/AnalyticsNavigation";
import { ActionLink } from "@/components/AdminPrimitives";

export default function MarketingNavigation({
  active,
  query = "",
  context,
  source,
}: {
  active: "web" | "app-store" | "play-store" | "social";
  query?: string;
  context?: string;
  source?: { href: string; label: string };
}) {
  return (
    <AnalyticsNavigation
      active={active}
      label="Marketing screens"
      items={[
        {
          key: "web",
          label: "Web",
          href: `/admin/marketing/web${query ? `?${query}` : ""}`,
        },
        {
          key: "app-store",
          label: "App Store",
          href: `/admin/marketing/app-store${query ? `?${query}` : ""}`,
        },
        {
          key: "play-store",
          label: "Google Play",
          href: `/admin/marketing/play-store${query ? `?${query}` : ""}`,
        },
        {
          key: "social",
          label: "Social",
          href: `/admin/marketing/social${query ? `?${query}` : ""}`,
        },
      ]}
    >
      {context && <span>{context}</span>}
      {source && (
        <ActionLink href={source.href} external>
          {source.label}
        </ActionLink>
      )}
    </AnalyticsNavigation>
  );
}
