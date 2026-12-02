import {
  trackVenueRecipient,
  venueRecipientAction,
} from "../venueRecipientTracking";

const browser = {
  location: { search: "" },
  gtag: jest.fn(),
  dataLayer: [] as unknown[],
};
beforeEach(() => {
  browser.location.search = "";
  browser.gtag = jest.fn();
  browser.dataLayer = [];
  Object.defineProperty(globalThis, "window", {
    value: browser,
    configurable: true,
  });
});
afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

it("distinguishes explicit destination attempts from unrelated links", () => {
  expect(
    venueRecipientAction("tini-time-club:///places/42?source=shared_venue")
  ).toBe("open_app");
  expect(venueRecipientAction("https://apps.apple.com/app/example")).toBe(
    "app_store"
  );
  expect(
    venueRecipientAction(
      "https://play.google.com/store/apps/details?id=example"
    )
  ).toBe("google_play");
  expect(
    venueRecipientAction("https://apps.apple.com.evil.example/")
  ).toBeNull();
  expect(venueRecipientAction("/p/42/claim")).toBeNull();
});
it("records only bounded venue/action context", () => {
  trackVenueRecipient("42", "view");
  expect(browser.gtag).toHaveBeenCalledWith("event", "venue_recipient_action", {
    venue_id: "42",
    action: "view",
    transport_type: "beacon",
    traffic_source: "unattributed",
  });
});
it("excludes admin previews and invalid venue identifiers", () => {
  browser.location.search = "?preview=admin";
  trackVenueRecipient("42", "view");
  browser.location.search = "";
  trackVenueRecipient("private text", "view");
  expect(browser.gtag).not.toHaveBeenCalled();
});
it("queues visits before GA initializes", () => {
  Reflect.deleteProperty(browser, "gtag");
  trackVenueRecipient("42", "view");
  expect(Array.from(browser.dataLayer[0] as ArrayLike<unknown>)).toEqual([
    "event",
    "venue_recipient_action",
    {
      venue_id: "42",
      action: "view",
      transport_type: "beacon",
      traffic_source: "unattributed",
    },
  ]);
});
it("isolates tracking failures from navigation", () => {
  browser.gtag.mockImplementation(() => {
    throw new Error("blocked");
  });
  expect(() => trackVenueRecipient("42", "open_app")).not.toThrow();
});
