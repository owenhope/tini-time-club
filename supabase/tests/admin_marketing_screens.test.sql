BEGIN;
SELECT plan(3);

INSERT INTO public.admin_usage_events (id, event_name, session_hash, app_environment, occurred_at)
SELECT gen_random_uuid(), name, repeat('a', 64), 'development', '2099-07-01 12:00:00+00'
FROM unnest(ARRAY['page_health', 'page_marketing_web', 'page_marketing_app_store',
                  'page_marketing_play_store', 'page_marketing_social']) AS events(name);

SELECT throws_ok($$
  INSERT INTO public.admin_usage_events (id, event_name, session_hash, app_environment)
  VALUES (gen_random_uuid(), 'page_marketing_unknown', repeat('b', 64), 'development')
$$, '23514', NULL, 'Unknown Marketing events are rejected');

SET LOCAL ROLE service_role;
CREATE TEMP TABLE marketing_ranking AS
SELECT value->>'event' AS event_name, (value->>'events')::int AS events
FROM jsonb_array_elements(public.get_feature_usage_ranking(
  '2099-07-01', '2099-07-01', 'admin', 'development'
)->'rows');

SELECT is((SELECT count(*)::int FROM marketing_ranking WHERE event_name = 'page_health'),
          0, 'Historical Health events stay out of the rankings');
SELECT is((SELECT count(*)::int FROM marketing_ranking WHERE events = 1
           AND event_name IN ('page_marketing_web', 'page_marketing_app_store',
                              'page_marketing_play_store', 'page_marketing_social')),
          4, 'Each Marketing screen has its own ranking');

SELECT * FROM finish();
ROLLBACK;
