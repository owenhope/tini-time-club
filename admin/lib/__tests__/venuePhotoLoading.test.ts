import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import LocationShareCard from "@/components/LocationShareCard";
import type { PublicLocation } from "@/lib/publicLocation";

it("prioritizes two rows and preserves every deferred photo without JavaScript", () => {
  const location: PublicLocation = {
    id: "1",
    name: "Test",
    address: null,
    lat: null,
    lon: null,
    rating: 4,
    taste_avg: 4,
    presentation_avg: 4,
    total_ratings: 30,
    is_golden_glass: false,
    is_location_verified: false,
    regulars: [],
    reviews: Array.from({ length: 30 }, (_, index) => ({
      id: String(index),
      image_public_url: "/photo/" + index,
      taste: 4,
      presentation: 4,
      profile: null,
    })),
  };
  const html = renderToStaticMarkup(
    createElement(LocationShareCard, { location })
  );
  expect(html.match(/<noscript>/g)).toHaveLength(18);
  expect(html.match(/<img /g)).toHaveLength(30);
  expect(html.match(/loading="eager"/g)).toHaveLength(6);
  const initial = html.replace(/<noscript>.*?<\/noscript>/g, "");
  expect(initial.match(/<img /g)).toHaveLength(12);
  expect(initial).not.toContain("/photo/29");
  expect(html).toContain("/photo/29");
});
