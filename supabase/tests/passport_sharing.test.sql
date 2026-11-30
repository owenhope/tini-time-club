BEGIN;
SELECT no_plan();
INSERT INTO public.notification_types(id,name) VALUES (2,'Passport test') ON CONFLICT DO NOTHING;
INSERT INTO auth.users(id,aud,role,email,raw_app_meta_data,raw_user_meta_data)
VALUES ('63000000-0000-0000-0000-000000000001','authenticated','authenticated','sharing@example.test','{"provider":"email"}','{}');
INSERT INTO public.profiles(id,eula_accepted) VALUES ('63000000-0000-0000-0000-000000000001',true)
ON CONFLICT(id) DO UPDATE SET eula_accepted=true;
INSERT INTO public.locations(id,name,location,created_by)
SELECT 963000+n,'Share test ' || n,'SRID=4326;POINT(-123.1 49.28)','63000000-0000-0000-0000-000000000001'::uuid FROM generate_series(1,10) n;
INSERT INTO public.reviews(id,user_id,location,taste,presentation,state)
VALUES (963001,'63000000-0000-0000-0000-000000000001',963001,4,4,1);

SELECT ok(NOT has_table_privilege('authenticated','public.location_share_events','INSERT'),'Members cannot forge other members share events');
SELECT ok(NOT has_table_privilege('authenticated','public.location_share_events','SELECT'),'Share events are private');
SELECT ok(NOT has_function_privilege('anon','public.log_location_share(bigint,text,text)','EXECUTE'),'Visitors cannot record shares');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','63000000-0000-0000-0000-000000000001',true);
SELECT throws_ok($$SELECT public.log_location_share(-1,'message','opened')$$,'22023','Location is unavailable','Unknown locations cannot advance stamps');
SELECT throws_ok($$SELECT public.log_location_share(963001,'invalid','opened')$$,'22023','Invalid share event','Unknown channels are rejected');
SELECT public.log_location_share(963001,'message','unavailable');
SELECT public.log_location_share(963001,'copy_link','failed');
SELECT public.log_location_share(963001,'sheet','dismissed');
SELECT public.log_invite_share('sheet','dismissed',NULL);
SELECT public.log_review_share(963001,'instagram_story','previewed');
RESET ROLE;
SELECT is((SELECT sum(p.progress)::integer FROM public.passport_progress_v1('63000000-0000-0000-0000-000000000001') p JOIN public.passport_definitions d ON d.id=p.definition_id WHERE d.metric IN ('shares','location_shares','invites')),0,'Failed, canceled, and preview-only shares do not count');

SET LOCAL ROLE authenticated;
SELECT public.log_location_share(963001,'copy_link','copied');
SELECT public.log_location_share(963001,'instagram_story','opened_with_clipboard');
SELECT public.log_review_share(963001,'copy_link','copied');
SELECT public.log_review_share(963001,'message','opened');
SELECT public.log_invite_share('sheet','shared',NULL);
SELECT public.log_invite_share('sheet','shared',NULL);
SELECT public.reconcile_my_passport_v1();
SELECT public.reconcile_my_passport_v1();
RESET ROLE;
SELECT is((SELECT progress FROM public.passport_progress_v1('63000000-0000-0000-0000-000000000001') p JOIN public.passport_definitions d ON d.id=p.definition_id WHERE d.key='location-shares-1'),1,'A location counts once across channels');
SELECT is((SELECT progress FROM public.passport_progress_v1('63000000-0000-0000-0000-000000000001') p JOIN public.passport_definitions d ON d.id=p.definition_id WHERE d.key='shares-1'),1,'A review counts once across channels');
SELECT is((SELECT progress FROM public.passport_progress_v1('63000000-0000-0000-0000-000000000001') p JOIN public.passport_definitions d ON d.id=p.definition_id WHERE d.key='first-invite'),1,'Invitation progress is one-time');
SELECT is((SELECT count(*)::integer FROM public.passport_awards a JOIN public.passport_definitions d ON d.id=a.definition_id WHERE a.profile_id='63000000-0000-0000-0000-000000000001' AND d.metric IN ('shares','location_shares','invites')),3,'Each sharing action awards exactly one first stamp despite repeats');
SELECT is((SELECT sum(d.points)::integer FROM public.passport_awards a JOIN public.passport_definitions d ON d.id=a.definition_id WHERE a.profile_id='63000000-0000-0000-0000-000000000001' AND d.metric IN ('shares','location_shares','invites')),30,'The three first sharing stamps award thirty points');
SET LOCAL ROLE authenticated;
SELECT public.log_location_share(963000+n,'message','opened') FROM generate_series(2,10) n;
SELECT public.reconcile_my_passport_v1();
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.passport_awards a JOIN public.passport_definitions d ON d.id=a.definition_id WHERE a.profile_id='63000000-0000-0000-0000-000000000001' AND d.metric='location_shares'),2,'Ten distinct locations unlock the second sharing milestone');
SELECT is((SELECT passport_points FROM public.profiles WHERE id='63000000-0000-0000-0000-000000000001'),(SELECT sum(d.points)::integer FROM public.passport_awards a JOIN public.passport_definitions d ON d.id=a.definition_id WHERE a.profile_id='63000000-0000-0000-0000-000000000001' AND a.revoked_at IS NULL),'Canonical points match permanent awards');
SELECT is((SELECT count(*)::integer FROM public.passport_awards WHERE profile_id='63000000-0000-0000-0000-000000000002'),0,'Sharing awards belong only to the caller');
SELECT * FROM finish();
ROLLBACK;
