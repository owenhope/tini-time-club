BEGIN;
SELECT plan(23);

SELECT ok(
  has_function_privilege('anon', 'public.get_feed_venue_cards_v1(double precision,double precision,bigint[],integer)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.get_feed_venue_cards_v1(double precision,double precision,bigint[],integer)', 'EXECUTE'),
  'Visitors and members can load feed venue cards'
);

SELECT lives_ok(
  $$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform,journey_id,venue_id,journey_source) VALUES
  (gen_random_uuid(),'95400000-0000-4000-8000-000000000001','95500000-0000-4000-8000-000000000001','feed_venue_card_opened','ios','95600000-0000-4000-8000-000000000001',42,'feed_card')$$,
  'Feed card opens are recorded with feed_card attribution'
);

SELECT lives_ok(
  $$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform) VALUES
  (gen_random_uuid(),'95400000-0000-4000-8000-000000000001','95500000-0000-4000-8000-000000000001','feed_past_drink_prompt_opened','ios')$$,
  'Past-drink prompt opens are recorded'
);
SELECT lives_ok(
  $$INSERT INTO public.app_analytics_events(id,installation_id,session_id,event_name,platform) VALUES
  (gen_random_uuid(),'95400000-0000-4000-8000-000000000001','95500000-0000-4000-8000-000000000001','feed_invite_prompt_opened','ios')$$,
  'Invite prompt opens are recorded'
);

-- Fixtures sit far from any real venue so live data cannot crowd them out.
INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data) VALUES
  ('95100000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'cards-viewer@example.test', '{"provider":"email","providers":["email"]}', '{}'),
  ('95100000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'cards-author@example.test', '{"provider":"email","providers":["email"]}', '{}'),
  ('95100000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'cards-blocker@example.test', '{"provider":"email","providers":["email"]}', '{}');
INSERT INTO public.review_states (id, name) VALUES (1, 'Active') ON CONFLICT (id) DO NOTHING;

INSERT INTO public.locations (id, name, address, location, created_by) VALUES
  (951001, 'Cards Top Bar', '1 Card Row', 'SRID=4326;POINT(10 10)', '95100000-0000-4000-8000-000000000002'),
  (951002, 'Cards Single Review Bar', '2 Card Row', 'SRID=4326;POINT(10.01 10)', '95100000-0000-4000-8000-000000000002'),
  (951003, 'Cards Reviewed By Viewer', '3 Card Row', 'SRID=4326;POINT(10.02 10)', '95100000-0000-4000-8000-000000000002'),
  (951004, 'Cards Saved Place', '4 Card Row', 'SRID=4326;POINT(10.03 10)', '95100000-0000-4000-8000-000000000002'),
  (951005, 'Cards Far Bar', '5 Card Row', 'SRID=4326;POINT(11 10)', '95100000-0000-4000-8000-000000000002'),
  (951006, 'Cards Second Top Bar', '6 Card Row', 'SRID=4326;POINT(10.04 10)', '95100000-0000-4000-8000-000000000002');

INSERT INTO public.reviews (id, user_id, location, taste, presentation, state, comment, inserted_at) VALUES
  (951101, '95100000-0000-4000-8000-000000000002', 951001, 5, 5, 1, '', now() - interval '30 days'),
  (951102, '95100000-0000-4000-8000-000000000003', 951001, 5, 5, 1, '', now() - interval '30 days'),
  (951103, '95100000-0000-4000-8000-000000000002', 951002, 5, 5, 1, '', now() - interval '30 days'),
  (951104, '95100000-0000-4000-8000-000000000002', 951003, 5, 5, 1, '', now() - interval '30 days'),
  (951105, '95100000-0000-4000-8000-000000000001', 951003, 4, 4, 1, '', now() - interval '30 days'),
  -- Before the save: not news. After the save: news. Blocked author: hidden.
  (951106, '95100000-0000-4000-8000-000000000002', 951004, 4, 4, 1, '', now() - interval '5 days'),
  (951107, '95100000-0000-4000-8000-000000000002', 951004, 5, 4, 1, '', now() - interval '1 day'),
  (951108, '95100000-0000-4000-8000-000000000003', 951004, 5, 5, 1, '', now() - interval '1 day'),
  (951109, '95100000-0000-4000-8000-000000000002', 951005, 5, 5, 1, '', now() - interval '30 days'),
  (951110, '95100000-0000-4000-8000-000000000003', 951005, 5, 5, 1, '', now() - interval '30 days'),
  (951111, '95100000-0000-4000-8000-000000000002', 951006, 4, 4, 1, '', now() - interval '30 days'),
  (951112, '95100000-0000-4000-8000-000000000003', 951006, 4, 4, 1, '', now() - interval '30 days');

INSERT INTO public.location_favorites (profile_id, location_id, saved_at)
VALUES ('95100000-0000-4000-8000-000000000001', 951004, now() - interval '2 days');
INSERT INTO public.blocks (blocker_id, blocked_id)
VALUES ('95100000-0000-4000-8000-000000000003', '95100000-0000-4000-8000-000000000001');

SELECT set_config('request.jwt.claim.sub', '95100000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;

CREATE TEMP TABLE member_cards ON COMMIT DROP AS
SELECT card FROM jsonb_array_elements(public.get_feed_venue_cards_v1(10, 10, '{}', 10)->'cards') AS card;

SELECT ok(
  EXISTS (SELECT 1 FROM member_cards WHERE card->>'kind' = 'top_near_you' AND (card->>'venueId')::bigint = 951001),
  'A well-rated nearby venue is a top-near-you card'
);
SELECT is(
  (SELECT card->'venue'->>'name' FROM member_cards WHERE (card->>'venueId')::bigint = 951001),
  'Cards Top Bar',
  'Cards carry the venue summary'
);
SELECT ok(
  NOT EXISTS (SELECT 1 FROM member_cards WHERE (card->>'venueId')::bigint = 951002),
  'Venues with a single review are not recommended'
);
SELECT ok(
  NOT EXISTS (SELECT 1 FROM member_cards WHERE (card->>'venueId')::bigint = 951003),
  'Venues the viewer reviewed are not recommended'
);
SELECT ok(
  NOT EXISTS (SELECT 1 FROM member_cards WHERE (card->>'venueId')::bigint = 951005),
  'Venues more than 25 km away are not recommended'
);
SELECT is(
  (SELECT (card->>'newReviewCount')::int FROM member_cards
    WHERE card->>'kind' = 'saved_place_news' AND (card->>'venueId')::bigint = 951004),
  1,
  'News counts reviews after the save and skips blocked authors'
);
SELECT is(
  public.get_feed_venue_cards_v1(10, 10, '{}', 10)->'cards'->0->>'kind',
  'saved_place_news',
  'News at saved places comes before recommendations'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(public.get_feed_venue_cards_v1(10, 10, ARRAY[951001, 951004]::bigint[], 10)->'cards') card
     WHERE card->>'kind' = 'saved_place_news'
  )
  AND (
    SELECT array_agg((card->>'venueId')::bigint ORDER BY ord)
      FROM jsonb_array_elements(public.get_feed_venue_cards_v1(10, 10, ARRAY[951001, 951004]::bigint[], 10)->'cards')
           WITH ORDINALITY AS e(card, ord)
     WHERE (card->>'venueId')::bigint IN (951001, 951006)
  ) = ARRAY[951006, 951001]::bigint[],
  'Recently shown venues rotate to the back; recently shown news is skipped'
);
SELECT is(
  jsonb_array_length(public.get_feed_venue_cards_v1(10, 10, '{}', 1)->'cards'),
  1,
  'The limit is respected'
);

-- Context and fallbacks. Fixtures sit around lat 10, lon 10.
SELECT is(
  public.get_feed_venue_cards_v1(10, 10, '{}', 10)->'context',
  '{"basis": "device", "widened": false, "nearbyEmpty": false}'::jsonb,
  'Device coordinates with venues nearby are a local search'
);
SELECT is(
  (SELECT (card->>'distanceKm')::int FROM jsonb_array_elements(public.get_feed_venue_cards_v1(10, 10, '{}', 10)->'cards') card
    WHERE (card->>'venueId')::bigint = 951001),
  0,
  'Device-based cards carry their distance'
);
-- About 66 km north of the fixtures: nothing within 25 km, some within 100 km.
SELECT is(
  public.get_feed_venue_cards_v1(10.6, 10, '{}', 10)->'context'->'widened',
  'true'::jsonb,
  'With nothing within 25 km the search widens to 100 km'
);
SELECT ok(
  EXISTS (SELECT 1 FROM jsonb_array_elements(public.get_feed_venue_cards_v1(10.6, 10, '{}', 10)->'cards') card
           WHERE (card->>'venueId')::bigint = 951001 AND (card->>'distanceKm')::int BETWEEN 60 AND 72)
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.get_feed_venue_cards_v1(10.6, 10, '{}', 10)->'cards') card
           WHERE (card->>'venueId')::bigint = 951005),
  'The widened search keeps to 100 km and reports distances'
);
-- Over 1,000 km from anything: nearby is empty, cards come from the nearest cluster.
SELECT is(
  public.get_feed_venue_cards_v1(20, 10, '{}', 10)->'context',
  '{"basis": "device", "widened": true, "nearbyEmpty": true}'::jsonb,
  'An area with no reviewed venues within 100 km is reported empty'
);
SELECT ok(
  EXISTS (SELECT 1 FROM jsonb_array_elements(public.get_feed_venue_cards_v1(20, 10, '{}', 10)->'cards') card
           WHERE (card->>'venueId')::bigint = 951001),
  'An empty area still gets the nearest well-rated venues'
);
SELECT is(
  public.get_feed_venue_cards_v1(NULL, NULL, '{}', 10)->'context'->>'basis',
  'default',
  'Without coordinates or a matching home city the basis is the default city'
);
SELECT ok(
  NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.get_feed_venue_cards_v1(NULL, NULL, '{}', 10)->'cards') card
               WHERE card ? 'distanceKm' AND card->'distanceKm' <> 'null'::jsonb),
  'Distances are only given for device positions'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SET LOCAL ROLE anon;
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(public.get_feed_venue_cards_v1(10, 10, '{}', 10)->'cards') card
     WHERE card->>'kind' = 'saved_place_news'
  ),
  'Visitors get no saved-place news'
);
SELECT ok(
  EXISTS (
    SELECT 1 FROM jsonb_array_elements(public.get_feed_venue_cards_v1(10, 10, '{}', 10)->'cards') card
     WHERE (card->>'venueId')::bigint = 951003
  ),
  'Visitors see venues regardless of any member history'
);

SELECT * FROM finish();
ROLLBACK;
