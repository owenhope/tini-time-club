BEGIN;
SELECT plan(12);
SELECT ok(NOT has_function_privilege('anon','public.refresh_golden_glass_v1()','EXECUTE'),'Visitors cannot refresh rankings');
SELECT ok(NOT has_function_privilege('authenticated','public.refresh_golden_glass_v1()','EXECUTE'),'Members cannot refresh rankings');
SELECT ok(has_function_privilege('service_role','public.refresh_golden_glass_v1()','EXECUTE'),'Service refresh remains available');
SELECT ok(NOT has_function_privilege('anon','public.get_golden_glass_v1(bigint)','EXECUTE'),'Member rankings remain protected');
SELECT ok(NOT has_table_privilege('anon','public.golden_glass_snapshot','SELECT'),'Raw snapshots stay private');
INSERT INTO public.regions(id,slug,name,enabled,center_lat,center_lon,catchment_radius_m)
VALUES (900000091,'test-preview-enabled','Preview Enabled',true,0,0,1000),
       (900000092,'test-preview-disabled','Preview Disabled',false,0,1,1000);
INSERT INTO public.locations(id,name,address,location,created_by)
VALUES (909000091,'Preview Venue 1','Fixture',ST_SetSRID(ST_MakePoint(20,20),4326)::geography,NULL),
       (909000092,'Preview Venue 2','Fixture',ST_SetSRID(ST_MakePoint(21,20),4326)::geography,NULL);
INSERT INTO public.golden_glass_snapshot(region_id,location_id,rank,raw_overall,adjusted_score,distinct_reviewers,latest_review_at)
VALUES (900000091,909000091,2,4,4,3,now()),(900000091,909000092,1,5,5,3,now()),
       (900000092,909000091,1,4,4,3,now());
SET LOCAL ROLE anon;
SELECT throws_ok('SELECT public.refresh_golden_glass_v1()','42501',NULL,'Anonymous execution is rejected before any writes');
SELECT results_eq('SELECT location_id FROM public.get_public_golden_glass_v1(900000091)',ARRAY[909000092::bigint,909000091::bigint],'Anonymous preview preserves snapshot rank order');
SELECT is((SELECT count(*)::integer FROM public.get_public_golden_glass_v1(900000092)),0,'Disabled regions are hidden');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.get_public_golden_glass_v1(900000091) row, LATERAL jsonb_object_keys(to_jsonb(row)) key WHERE key IN ('profile_id','username','avatar_url','latest_review_image_url','adjusted_score')),'Public projection omits member details and internal score');
RESET ROLE;
UPDATE public.locations SET golden_glass_eligible=false,golden_glass_ineligibility_reason='Test exclusion' WHERE id=909000092;
SET LOCAL ROLE anon;
SELECT results_eq('SELECT location_id FROM public.get_public_golden_glass_v1(900000091)',ARRAY[909000091::bigint],'Eligibility changes hide stale snapshot entries');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT throws_ok('SELECT public.refresh_golden_glass_v1()','42501',NULL,'Authenticated execution is rejected before any writes');
RESET ROLE;
SELECT ok(pg_get_functiondef('public.refresh_golden_glass_v1()'::regprocedure) LIKE '%calculated_rank <= 10%', 'Refresh preserves the top-ten rule');
SELECT * FROM finish();
ROLLBACK;
