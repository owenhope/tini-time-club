const PUBLIC_PATHS = new Set(["/", "/about", "/guides", "/tini-time-club"]);
const MARKETING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "utm_id",
]);

function safeMarketingUrl(url) {
  return (
    !url.hash &&
    (PUBLIC_PATHS.has(url.pathname) ||
      /^\/guides\/best-martinis-[a-z0-9-]+$/.test(url.pathname)) &&
    [...url.searchParams.keys()].every((key) => MARKETING_PARAMS.has(key))
  );
}

// The vendor script sends the full current URL and document referrer.
// Skip private routes and unexpected parameters instead of passing them on.
export function canTrackMetricool(href, referrer = "") {
  try {
    const url = new URL(href);
    if (url.origin !== "https://tinitimeclub.com" || !safeMarketingUrl(url))
      return false;
    if (!referrer) return true;
    const ref = new URL(referrer);
    if (ref.origin === url.origin) return safeMarketingUrl(ref);
    return !ref.search && !ref.hash;
  } catch {
    return false;
  }
}
