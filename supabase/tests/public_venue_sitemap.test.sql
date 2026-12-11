BEGIN;
SELECT plan(6);
SELECT ok(
  has_function_privilege('service_role', 'public.get_public_venue_sitemap_v1(bigint,integer)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_public_venue_sitemap_v1(bigint,integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.get_public_venue_sitemap_v1(bigint,integer)', 'EXECUTE'),
  'Only the server can call the sitemap RPC through the API'
);

INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
VALUES ('77800000-0000-0000-0000-000000000099', 'authenticated', 'authenticated',
        'sitemap@example.test', '{"provider":"email","providers":["email"]}', '{}');
UPDATE public.profiles SET is_public = true, deleted = false
WHERE id = '77800000-0000-0000-0000-000000000099';
INSERT INTO public.review_states (id, name) VALUES (1, 'Active'), (2, 'Inactive')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.notification_types (id, name) VALUES (1, 'Review') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.locations (id, name, address, location, created_by)
SELECT n, 'Fixture ' || n, 'Test', 'SRID=4326;POINT(-123.1 49.28)', '77800000-0000-0000-0000-000000000099'
FROM generate_series(998101,998103) n;
INSERT INTO public.reviews (id, user_id, location, taste, presentation, state, comment, inserted_at)
SELECT 998110+n, '77800000-0000-0000-0000-000000000099', venue, 4, 4, status, '',
       timestamptz '2026-01-01 UTC' + n * interval '1 day'
FROM (VALUES (1,998101,1),(2,998101,1),(3,998101,2),(4,998102,1),(5,998103,2),(6,NULL,1)) r(n,venue,status);

SELECT is((SELECT last_modified FROM public.get_public_venue_sitemap_v1(998100,1)),
          timestamptz '2026-01-03 UTC', 'Group reviews and ignore the newer hidden one');
SELECT is((SELECT location_id FROM public.get_public_venue_sitemap_v1(998101,1)),
          '998102', 'Cursor skips the preceding venue');
SELECT is((SELECT count(*) FROM public.get_public_venue_sitemap_v1(998100)
           WHERE location_id::bigint <= 998103 OR location_id IS NULL), 2::bigint,
          'Only eligible venues appear once each');

UPDATE public.profiles SET is_public = false WHERE id = '77800000-0000-0000-0000-000000000099';
SELECT is_empty($$SELECT FROM public.get_public_venue_sitemap_v1(998100)
                  WHERE location_id::bigint <= 998103$$, 'Private profiles disappear immediately');
UPDATE public.profiles SET is_public = true, deleted = true WHERE id = '77800000-0000-0000-0000-000000000099';
SELECT is_empty($$SELECT FROM public.get_public_venue_sitemap_v1(998100)
                  WHERE location_id::bigint <= 998103$$, 'Deleted profiles stay hidden');
SELECT * FROM finish();
ROLLBACK;
