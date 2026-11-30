"use client";

import type { MouseEvent, ReactNode } from "react";
import { campaignAppStoreUrl, trackAppStoreClick } from "@/lib/adTracking";
import { appStoreUrl, WEBSITE_CAMPAIGN } from "@/lib/appStoreLink.mjs";

interface AppStoreLinkProps {
  /** Where on the site the link sits, reported with the click event. */
  placement: string;
  campaign?: string;
  className?: string;
  children: ReactNode;
}

/**
 * App Store download link. The server-rendered href uses the requested website
 * campaign; on tap it switches to the Meta campaign for ad visitors and
 * reports the conversion before the browser leaves for the store.
 */
export default function AppStoreLink({
  placement,
  campaign = WEBSITE_CAMPAIGN,
  className,
  children,
}: AppStoreLinkProps) {
  const href = appStoreUrl({
    providerToken: process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN,
    campaign,
  });

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    event.currentTarget.href = campaignAppStoreUrl(campaign);
    trackAppStoreClick(placement);
  }

  return (
    <a href={href} onClick={handleClick} className={className}>
      {children}
    </a>
  );
}
