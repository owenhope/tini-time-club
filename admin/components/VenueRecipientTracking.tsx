"use client";

import { useEffect, useRef, type ReactNode } from "react";
import {
  trackVenueRecipient,
  venueRecipientAction,
} from "@/lib/venueRecipientTracking";

/** Public visits remain separate from sender handoffs and app installations. */
export default function VenueRecipientTracking({
  venueId,
  children,
}: {
  venueId: string;
  children: ReactNode;
}) {
  const tracked = useRef<string | null>(null);
  useEffect(() => {
    if (tracked.current === venueId) return;
    tracked.current = venueId;
    trackVenueRecipient(venueId, "view");
  }, [venueId]);

  return (
    <div
      onClick={(event) => {
        if (!(event.target instanceof Element)) return;
        const anchor = event.target.closest("a");
        if (!anchor) return;
        const action = venueRecipientAction(anchor.href);
        if (action) trackVenueRecipient(venueId, action);
      }}
    >
      {children}
    </div>
  );
}
