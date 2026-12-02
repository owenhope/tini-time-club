"use client";

import {
  appStoreUrl,
  isMetaAdVisit,
  WEBSITE_CAMPAIGN,
} from "@/lib/appStoreLink.mjs";

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: Fbq;
  loaded: boolean;
  version: string;
  disablePushState?: boolean;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
    gtag?: (...args: unknown[]) => void;
  }
}

export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim();
const APP_STORE_PROVIDER_TOKEN =
  process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN;

const META_VISIT_KEY = "ttc:meta-ad-visit";

export { isTrackedPath } from "@/lib/trackedPaths.mjs";

export const GA_MEASUREMENT_ID = "G-53R4Z4BZ3D";

/**
 * Meta's base-code stub, installed directly so the queue exists before the
 * first PageView rather than racing a `next/script` load.
 */
export function loadMetaPixel(pixelId: string) {
  if (window.fbq) return;
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  // MetaPixel reports each PageView itself, only on tracked paths. Without
  // this the Pixel also auto-tracks every history change, double counting
  // public pages and reporting untracked ones (/admin, /email/unsubscribe).
  fbq.disablePushState = true;
  window.fbq = fbq;
  window._fbq = fbq;

  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);

  fbq("init", pixelId);
}

/** Remember for the session that this visitor landed from a Meta ad. */
export function rememberMetaAdVisit(search: string) {
  if (!isMetaAdVisit(search)) return;
  try {
    sessionStorage.setItem(META_VISIT_KEY, "1");
  } catch {
    // Storage can be unavailable (private mode); attribution is best-effort.
  }
}

function cameFromMetaAd() {
  if (isMetaAdVisit(window.location.search)) return true;
  try {
    return sessionStorage.getItem(META_VISIT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Store URL tagged with the App Store Connect campaign for this visitor. */
export function campaignAppStoreUrl(campaign = WEBSITE_CAMPAIGN) {
  return appStoreUrl({
    providerToken: APP_STORE_PROVIDER_TOKEN,
    campaign,
  });
}

/** Report an App Store tap to Meta (the ad conversion) and Google Analytics. */
export function trackAppStoreClick(
  placement: string,
  campaign = WEBSITE_CAMPAIGN
) {
  try {
    window.fbq?.("track", "Lead", {
      content_name: "App Store",
      content_category: placement,
    });
  } catch {
    /* Pixel failures must not block the store link or GA. */
  }
  trackPublicEvent("app_store_click", { placement, campaign });
}

/** Report a Google Play tap to Meta and Google Analytics. */
export function trackGooglePlayClick(
  placement: string,
  campaign = WEBSITE_CAMPAIGN
) {
  try {
    window.fbq?.("track", "Lead", {
      content_name: "Google Play",
      content_category: placement,
    });
  } catch {
    /* Pixel failures must not block the store link or GA. */
  }
  trackPublicEvent("google_play_click", { placement, campaign });
}

/** Queue early events using the same Arguments shape as the GA bootstrap. */
export function trackPublicEvent(
  event: string,
  parameters: Record<string, string>
) {
  try {
    if (new URLSearchParams(window.location.search).get("preview") === "admin")
      return;
    const context = {
      ...parameters,
      traffic_source: cameFromMetaAd() ? "meta" : "unattributed",
      transport_type: "beacon",
    };
    if (window.gtag) window.gtag("event", event, context);
    else {
      const target = window as Window & { dataLayer?: IArguments[] };
      target.dataLayer ??= [];
      const queue = function (...args: unknown[]) {
        void args;
        // eslint-disable-next-line prefer-rest-params
        target.dataLayer!.push(arguments);
      };
      queue("event", event, context);
    }
  } catch {
    /* Tracking never blocks navigation. */
  }
}
