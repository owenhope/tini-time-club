BEGIN;
SELECT plan(3);
SELECT lives_ok($$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform,journey_id,venue_id,journey_source) VALUES
(gen_random_uuid(),'ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000001','favorites_venue_opened','ios','ac600000-0000-4000-8000-000000000001',42,'favorites_own')$$,'Own saved-venue journeys are accepted');
SELECT lives_ok($$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform,journey_id,venue_id,journey_source) VALUES
(gen_random_uuid(),'ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000001','favorites_venue_opened','ios','ac600000-0000-4000-8000-000000000001',42,'favorites_other')$$,'Other-member list selections use bounded attribution');
SELECT throws_ok($$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform,journey_id,venue_id,journey_source) VALUES
(gen_random_uuid(),'ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000001','favorites_venue_opened','ios','ac600000-0000-4000-8000-000000000001',42,'private-profile-name')$$,'23514',NULL,'Arbitrary profile identifiers are not accepted as source');
SELECT * FROM finish();
ROLLBACK;
