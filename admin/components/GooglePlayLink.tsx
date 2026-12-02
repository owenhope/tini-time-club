"use client";

import type { ReactNode } from "react";
import { trackGooglePlayClick } from "@/lib/adTracking";
import { ANDROID_AVAILABLE, googlePlayUrl } from "@/lib/appStoreLink.mjs";

interface GooglePlayLinkProps {
  /** Where on the site the link sits, reported with the click event. */
  placement: string;
  campaign?: string;
  className?: string;
  /** Shown while the Play listing is not public yet. */
  comingSoonClassName?: string;
  children: ReactNode;
}

/**
 * Google Play download link, or an inert "Android coming soon" label until
 * `ANDROID_AVAILABLE` is flipped.
 */
export default function GooglePlayLink({
  placement,
  campaign,
  className,
  comingSoonClassName,
  children,
}: GooglePlayLinkProps) {
  if (!ANDROID_AVAILABLE) {
    return (
      <span className={comingSoonClassName ?? className}>
        Android coming soon
      </span>
    );
  }

  return (
    <a
      href={googlePlayUrl(campaign)}
      onClick={() => trackGooglePlayClick(placement, campaign)}
      className={className}
    >
      {children}
    </a>
  );
}
