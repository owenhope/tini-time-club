import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import GuideVenueLink from "@/components/GuideVenueLink";
import { campaignAppStoreUrl, trackPublicEvent } from "@/lib/adTracking";

beforeEach(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { search: "?utm_source=instagram" }, gtag: jest.fn() },
  });
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});
it("carries city context in the actual venue URL", () => {
  const html = renderToStaticMarkup(
    createElement(
      GuideVenueLink,
      {
        venueId: "42",
        guideSlug: "vancouver",
        campaign: "vancouver_guide",
      },
      "View reviews"
    )
  );
  expect(html).toContain("/p/42?guide=vancouver");
});
it("keeps Meta traffic separate from the city campaign", () => {
  trackPublicEvent("guide_venue_click", {
    venue_id: "42",
    campaign: "vancouver_guide",
  });
  expect(window.gtag).toHaveBeenCalledWith(
    "event",
    "guide_venue_click",
    expect.objectContaining({
      campaign: "vancouver_guide",
      traffic_source: "meta",
    })
  );
  expect(campaignAppStoreUrl("vancouver_guide")).not.toContain("Meta%20Web");
});

it("keeps the city campaign in Apple links for Meta visitors when tracking is configured", () => {
  const previous = process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN;
  process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN = "test-provider";
  try {
    jest.isolateModules(() => {
      const tracking: typeof import("@/lib/adTracking") =
        jest.requireActual("@/lib/adTracking");
      const url = new URL(tracking.campaignAppStoreUrl("vancouver_guide"));
      expect(url.searchParams.get("ct")).toBe("vancouver_guide");
    });
  } finally {
    if (previous === undefined)
      delete process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN;
    else process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN = previous;
  }
});
