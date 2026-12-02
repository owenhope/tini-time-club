"use client";

import { useEffect, useRef, type ReactNode } from "react";
import {
  trackVenueRecipient,
  venueRecipientAction,
} from "@/lib/venueRecipientTracking";

/** Public visits remain separate from sender handoffs and app installations. */
export default function VenueRecipientTracking({
  venueId,
  campaign,
  children,
}: {
  venueId: string;
  campaign?: string;
  children: ReactNode;
}) {
  const tracked = useRef<string | null>(null);
  useEffect(() => {
    if (tracked.current === `${venueId}:${campaign}`) return;
    tracked.current = `${venueId}:${campaign}`;
    trackVenueRecipient(venueId, "view", campaign);
  }, [venueId, campaign]);

  return (
    <div
      onClick={(event) => {
        if (!(event.target instanceof Element)) return;
        const anchor = event.target.closest("a");
        if (!anchor) return;
        const action = venueRecipientAction(anchor.href);
        if (action) trackVenueRecipient(venueId, action, campaign);
      }}
    >
      {children}
    </div>
  );
}
