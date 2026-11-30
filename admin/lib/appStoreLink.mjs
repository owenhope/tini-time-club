export const APP_STORE_ID = "6741620393";

const APP_STORE_BASE_URL = `https://apps.apple.com/app/tini-time-club/id${APP_STORE_ID}`;

export const ANDROID_PACKAGE = "com.ohope.tinitimeclub";

/** Whether the public website offers the live Google Play listing. */
export const ANDROID_AVAILABLE = true;

export const GOOGLE_PLAY_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;

/** App Store Connect campaign token for visitors who arrived from a Meta ad. */
export const META_AD_CAMPAIGN = "Meta Web";
/** Campaign token for every other tinitimeclub.com visitor. */
export const WEBSITE_CAMPAIGN = "website";
export const VANCOUVER_GUIDE_CAMPAIGN = "vancouver_guide";

/** Tag editorial referrals without changing the default Play listing URL. */
export function googlePlayUrl(campaign = "") {
  if (!campaign) return GOOGLE_PLAY_URL;
  const url = new URL(GOOGLE_PLAY_URL);
  const referrer = new URLSearchParams({
    utm_source: "tinitimeclub.com",
    utm_medium: "website",
    utm_campaign: campaign,
  });
  url.searchParams.set("referrer", referrer.toString());
  return url.toString();
}

const META_UTM_SOURCES = new Set(["facebook", "fb", "instagram", "ig", "meta"]);

/**
 * Meta appends `fbclid` to ad clicks; UTM sources cover links we tag
 * ourselves. Accepts a `location.search` string.
 */
export function isMetaAdVisit(search) {
  const params = new URLSearchParams(search);
  if (params.has("fbclid")) return true;
  const source = params.get("utm_source")?.trim().toLowerCase();
  return Boolean(source && META_UTM_SOURCES.has(source));
}

/**
 * App Store Connect only attributes installs to a campaign link when it
 * carries the provider token (`pt`). Without one, fall back to the plain
 * store URL rather than emit a half-formed campaign link.
 */
export function appStoreUrl({ providerToken, campaign }) {
  const token = providerToken?.trim();
  if (!token) return APP_STORE_BASE_URL;
  // Percent-encode (not URLSearchParams' `+`) to match App Store Connect's
  // generated links, e.g. `ct=Meta%20Web`.
  const query = [
    `pt=${encodeURIComponent(token)}`,
    `ct=${encodeURIComponent(campaign)}`,
    "mt=8",
  ].join("&");
  return `${APP_STORE_BASE_URL}?${query}`;
}
