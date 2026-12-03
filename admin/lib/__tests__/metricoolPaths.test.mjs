import assert from "node:assert/strict";
import { test } from "node:test";
import { canTrackMetricool } from "../metricoolPaths.mjs";

const origin = "https://tinitimeclub.com";

test("Metricool tracks live public marketing pages and campaign links", () => {
  assert.equal(canTrackMetricool(origin), true);
  assert.equal(
    canTrackMetricool(
      `${origin}/guides/best-martinis-vancouver?utm_source=instagram`,
      `${origin}/guides`
    ),
    true
  );
});

test("Metricool excludes previews, private routes, and unexpected URL data", () => {
  for (const url of [
    "https://preview.vercel.app/",
    `${origin}/admin/analytics`,
    `${origin}/email/unsubscribe?token=test`,
    `${origin}/login`,
    `${origin}/guides?token=test`,
    `${origin}/#private`,
  ])
    assert.equal(canTrackMetricool(url), false, url);
  assert.equal(
    canTrackMetricool(origin, `${origin}/email/unsubscribe?token=test`),
    false
  );
  assert.equal(
    canTrackMetricool(origin, "https://example.com/path?token=test"),
    false
  );
});
