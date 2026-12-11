BEGIN;
SELECT plan(3);
SELECT ok(
  has_function_privilege('service_role', 'public.get_admin_member_summary_v1()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_admin_member_summary_v1()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.get_admin_member_summary_v1()', 'EXECUTE'),
  'Only the server can request member totals through the API'
);

SELECT set_config('test.before_members', public.get_admin_member_summary_v1()::text, true);
INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
SELECT ('77800000-0000-0000-0000-00000000008' || n)::uuid, 'authenticated', 'authenticated',
       'summary-' || n || '@example.test', '{"provider":"email","providers":["email"]}', '{}'
FROM generate_series(1,5) n;
UPDATE public.profiles
SET passport_points = points, deleted = n = 5, is_verified = n IN (1,5)
FROM (VALUES (1,49),(2,50),(3,500),(4,1000),(5,50)) fixture(n,points)
WHERE id = ('77800000-0000-0000-0000-00000000008' || n)::uuid;

WITH delta AS (
  SELECT public.get_admin_member_summary_v1() AS current_counts,
         current_setting('test.before_members')::jsonb AS previous
)
SELECT is(ARRAY(SELECT (current_counts->>key)::int - (previous->>key)::int
                FROM unnest(ARRAY['total','verified','deleted']) AS key),
          ARRAY[5,2,1], 'Header counts include verified deleted profiles')
FROM delta;
SELECT is(ARRAY(
  SELECT (public.get_admin_member_summary_v1()->'tiers'->>i)::int
       - (current_setting('test.before_members')::jsonb->'tiers'->>i)::int
  FROM generate_series(0,3) i ORDER BY i
), ARRAY[1,1,1,1], 'Tiers respect the exact thresholds and exclude deleted members');
SELECT * FROM finish();
ROLLBACK;
