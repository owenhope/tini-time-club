BEGIN;
SELECT plan(12);
INSERT INTO auth.users(id) VALUES
('ac100000-0000-4000-8000-000000000001'),
('ac100000-0000-4000-8000-000000000002');
-- Model an account that existed before deployment (no known first session).
INSERT INTO public.app_auth_acquisition(user_id)
VALUES ('ac100000-0000-4000-8000-000000000002');
INSERT INTO auth.sessions(id,user_id,created_at,updated_at) VALUES
('ac200000-0000-4000-8000-000000000001','ac100000-0000-4000-8000-000000000001',now(),now()),
('ac200000-0000-4000-8000-000000000002','ac100000-0000-4000-8000-000000000002',now(),now());
SELECT is(public.classify_app_auth_session('ac100000-0000-4000-8000-000000000001','ac200000-0000-4000-8000-000000000001'),'auth_signup','First session of a new account is a signup');
SELECT is(public.classify_app_auth_session('ac100000-0000-4000-8000-000000000002','ac200000-0000-4000-8000-000000000002'),'auth_login','Existing incomplete accounts are returning logins');
SELECT is(public.classify_app_auth_session('ac100000-0000-4000-8000-000000000002','ac200000-0000-4000-8000-000000000001'),NULL,'A different member cannot claim the session');
DELETE FROM auth.sessions WHERE id='ac200000-0000-4000-8000-000000000001';
INSERT INTO auth.sessions(id,user_id,created_at,updated_at) VALUES
('ac200000-0000-4000-8000-000000000003','ac100000-0000-4000-8000-000000000001',now(),now());
SELECT is(public.classify_app_auth_session('ac100000-0000-4000-8000-000000000001','ac200000-0000-4000-8000-000000000003'),'auth_login','Signing out never resets acquisition identity');
SELECT ok(NOT has_table_privilege('authenticated','public.app_auth_acquisition','SELECT'),'Acquisition records are private');
SELECT ok(NOT has_function_privilege('anon','public.classify_app_auth_session(uuid,uuid)','EXECUTE'),'Visitors cannot classify sessions');
SELECT ok(NOT has_function_privilege('authenticated','public.classify_app_auth_session(uuid,uuid)','EXECUTE'),'Members cannot classify sessions');
SELECT ok(has_function_privilege('service_role','public.classify_app_auth_session(uuid,uuid)','EXECUTE'),'Edge Function can classify sessions');
INSERT INTO public.app_analytics_events(id,installation_id,session_id,auth_session_id,user_id,event_name,platform,app_environment) VALUES
('ac300000-0000-4000-8000-000000000001','ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000001','ac200000-0000-4000-8000-000000000003','ac100000-0000-4000-8000-000000000001','auth_login','ios','production');
SELECT throws_ok($$INSERT INTO public.app_analytics_events(id,installation_id,session_id,auth_session_id,event_name,platform,app_environment) VALUES ('ac300000-0000-4000-8000-000000000002','ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000002','ac200000-0000-4000-8000-000000000003','auth_login','ios','production')$$,'23505',NULL,'Repeated callbacks and refreshed tokens cannot duplicate a login');
SELECT lives_ok($$INSERT INTO public.app_analytics_events(id,installation_id,session_id,auth_session_id,event_name,platform,app_environment) VALUES ('ac300000-0000-4000-8000-000000000002','ac400000-0000-4000-8000-000000000001','ac500000-0000-4000-8000-000000000002','ac200000-0000-4000-8000-000000000003','auth_login','ios','development')$$,'Environments remain independent');
DELETE FROM public.app_auth_acquisition WHERE user_id='ac100000-0000-4000-8000-000000000002';
SELECT is(public.classify_app_auth_session('ac100000-0000-4000-8000-000000000002','ac200000-0000-4000-8000-000000000002'),'auth_unclassified','Missing history is never guessed');
DELETE FROM auth.users WHERE id='ac100000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*)::integer FROM public.app_auth_acquisition WHERE user_id='ac100000-0000-4000-8000-000000000001'),0,'Account deletion also removes acquisition identity');
SELECT * FROM finish();
ROLLBACK;
