BEGIN;
SELECT plan(5);
SELECT lives_ok($$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform,app_environment,journey_id,venue_id,journey_source) VALUES
(gen_random_uuid(),'ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000001','venue_save_requested','ios','development','ac600000-0000-4000-8000-000000000001',42,'shared_venue')$$,'Allows bounded anonymous save intent');
SELECT throws_ok($$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform,journey_id) VALUES
(gen_random_uuid(),'ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000001','venue_viewed','ios','ac600000-0000-4000-8000-000000000001')$$,'23514',NULL,'Rejects partial journey context');
SELECT throws_ok($$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform,journey_id,venue_id,journey_source) VALUES
(gen_random_uuid(),'ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000001','venue_viewed','ios','ac600000-0000-4000-8000-000000000001',42,'arbitrary private data')$$,'23514',NULL,'Rejects arbitrary source text');
SELECT lives_ok($$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform) VALUES
(gen_random_uuid(),'ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000001','favorite_saved','ios')$$,'Old clients remain valid');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.app_analytics_events'::regclass),'Analytics retains RLS');
SELECT * FROM finish();
ROLLBACK;
