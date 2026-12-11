BEGIN;
-- Hosted development installs PostGIS in gis. Keep fixture resolution local to this test.
SET LOCAL search_path = public, extensions, gis;
SELECT plan(7);

SELECT ok(
  NOT has_table_privilege('anon', 'public.published_martini_guides', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'public.published_martini_guides', 'SELECT'),
  'Only the server can read the guide registry'
);
SELECT ok(
  has_table_privilege('service_role', 'public.published_martini_guides', 'SELECT')
    AND NOT has_table_privilege('service_role', 'public.published_martini_guides', 'INSERT'),
  'The server can read but cannot directly publish guides'
);
SELECT ok(
  EXISTS (SELECT 1 FROM public.published_martini_guides WHERE slug = 'vancouver'),
  'The existing Vancouver guide is preserved'
);

INSERT INTO public.regions (id, slug, name, enabled, center_lat, center_lon, catchment_radius_m)
VALUES (900000001, 'test-martini-east', 'Test Martini East', true, 0, 0, 1000),
       (900000002, 'test-martini-west', 'Test Martini West', false, 0, 1, 1000);

-- These fixtures are independent of a production venue or review.
-- Snapshot publication only uses the region ID and number of ranked rows.
INSERT INTO public.locations (id, name, address, location, created_by)
VALUES
  (909000001, 'TEST GUIDE 1', 'Fixture 1', ST_SetSRID(ST_MakePoint(20, 20), 4326)::geography, NULL),
  (909000002, 'TEST GUIDE 2', 'Fixture 2', ST_SetSRID(ST_MakePoint(21, 20), 4326)::geography, NULL),
  (909000003, 'TEST GUIDE 3', 'Fixture 3', ST_SetSRID(ST_MakePoint(22, 20), 4326)::geography, NULL);

INSERT INTO public.golden_glass_snapshot
  (region_id, location_id, rank, raw_overall, adjusted_score, distinct_reviewers, latest_review_at)
VALUES
  (900000001, 909000001, 1, 5, 5, 3, now()), (900000001, 909000002, 2, 4, 4, 3, now()),
  (900000002, 909000001, 1, 5, 5, 3, now()), (900000002, 909000002, 2, 4, 4, 3, now()),
  (900000002, 909000003, 3, 3, 3, 3, now());

SELECT ok(
  NOT EXISTS (SELECT 1 FROM public.published_martini_guides WHERE slug IN ('test-martini-east', 'test-martini-west')),
  'Two ranked venues or a disabled region do not publish a guide'
);

INSERT INTO public.golden_glass_snapshot
  (region_id, location_id, rank, raw_overall, adjusted_score, distinct_reviewers, latest_review_at)
VALUES (900000001, 909000003, 3, 3, 3, 3, now());

SELECT is(
  (SELECT region_id FROM public.published_martini_guides WHERE slug = 'test-martini-east'),
  900000001::bigint, 'The third ranked venue publishes one guide'
);

DELETE FROM public.golden_glass_snapshot WHERE region_id = 900000001 AND rank = 3;
UPDATE public.regions SET slug = 'test-martini-renamed' WHERE id = 900000001;
INSERT INTO public.golden_glass_snapshot
  (region_id, location_id, rank, raw_overall, adjusted_score, distinct_reviewers, latest_review_at)
VALUES (900000001, 909000003, 3, 3, 3, 3, now());

SELECT is(
  (SELECT slug FROM public.published_martini_guides WHERE region_id = 900000001),
  'test-martini-east', 'Qualification changes and renames preserve the original URL'
);

DELETE FROM public.regions WHERE id = 900000001;
SELECT ok(
  EXISTS (SELECT 1 FROM public.published_martini_guides WHERE slug = 'test-martini-east' AND region_id IS NULL),
  'Removing a source region does not remove its published URL'
);

SELECT * FROM finish();
ROLLBACK;
