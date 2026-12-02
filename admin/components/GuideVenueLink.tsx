"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { trackPublicEvent } from "@/lib/adTracking";

export default function GuideVenueLink({
  venueId,
  guideSlug,
  campaign,
  className,
  children,
}: {
  venueId: string;
  guideSlug: string;
  campaign: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Link
      href={`/p/${encodeURIComponent(venueId)}?guide=${encodeURIComponent(guideSlug)}`}
      className={className}
      onClick={() =>
        trackPublicEvent("guide_venue_click", { venue_id: venueId, campaign })
      }
    >
      {children}
    </Link>
  );
}
