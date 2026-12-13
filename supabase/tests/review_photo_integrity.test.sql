BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(12);

INSERT INTO public.notification_types (id, name) VALUES (1, 'Review'), (2, 'Comment') ON CONFLICT DO NOTHING;
INSERT INTO public.review_states (id, name) VALUES (1, 'Active') ON CONFLICT DO NOTHING;
INSERT INTO auth.users(instance_id,id,aud,role,email,encrypted_password,
 raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
VALUES ('00000000-0000-0000-0000-000000000000','ac100000-0000-4000-8000-000000000001',
 'authenticated','authenticated','photo-test@example.test','','{}','{}',now(),now());

SELECT ok(NOT has_table_privilege('authenticated','public.review_publish_receipts','SELECT'),'receipts are private');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'ac100000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"ac100000-0000-4000-8000-000000000001","role":"authenticated"}';
CREATE TEMP TABLE published AS SELECT public.publish_review_v3(
 auth.uid()::text || '/first.jpg', p_location_name=>'Photo Test',p_latitude=>49,p_longitude=>-123,
 p_taste=>4,p_presentation=>4,p_comment=>'first') AS result;
SELECT is(public.publish_review_v3(auth.uid()::text || '/first.jpg'),result,'retry returns original result') FROM published;
SELECT is((SELECT count(*) FROM public.reviews WHERE user_id=auth.uid()),1::bigint,'only one review created');
SELECT is(public.update_review_v3((result->>'reviewId')::bigint,auth.uid()::text || '/first.jpg',
 auth.uid()::text || '/second.jpg',(result->>'locationId')::bigint,NULL,NULL,4,4,'second')->>'comment',
 'second','photo replacement succeeds') FROM published;
SELECT throws_ok(format('SELECT public.update_review_v3(%s,%L,%L,NULL,NULL,NULL,4,4,%L)',
 result->>'reviewId',auth.uid()::text || '/first.jpg',auth.uid()::text || '/first.jpg','stale'),
 'PT409','Review photo changed. Reopen the review.','stale edit is rejected') FROM published;
SELECT is(image_url,auth.uid()::text || '/second.jpg','latest photo is preserved') FROM public.reviews WHERE user_id=auth.uid();
SELECT is(public.publish_review_v3(auth.uid()::text || '/first.jpg'),result,'retry after replacement is safe') FROM published;

-- A member can switch between a store client and a newer client mid-edit.
CREATE TEMP TABLE legacy AS SELECT public.publish_review_v2(
 auth.uid()::text || '/legacy.jpg', p_location_name=>'Legacy Test', p_latitude=>49, p_longitude=>-123,
 p_taste=>4, p_presentation=>4, p_comment=>'legacy') AS result;
SELECT is((SELECT count(*) FROM public.reviews WHERE user_id=auth.uid()),2::bigint,
 'v2 can still publish alongside v3');
SELECT is(public.update_review_v3((result->>'reviewId')::bigint,auth.uid()::text || '/legacy.jpg',
 auth.uid()::text || '/upgrade.jpg',(result->>'locationId')::bigint,NULL,NULL,4,4,'updated')->>'comment',
 'updated','v3 can replace a legacy photo') FROM legacy;
SELECT is(public.update_review_v2((result->>'reviewId')::bigint,auth.uid()::text || '/older-client.jpg',
 (result->>'locationId')::bigint,NULL,NULL,4,4,'legacy edit')->>'comment',
 'legacy edit','v2 can edit a review published by v3') FROM published;
SELECT throws_ok(format('SELECT public.update_review_v3(%s,%L,%L,NULL,NULL,NULL,4,4,%L)',
 result->>'reviewId',auth.uid()::text || '/second.jpg',auth.uid()::text || '/overwrite.jpg','stale'),
 'PT409','Review photo changed. Reopen the review.','v3 detects a stale edit after v2 replaces a photo') FROM published;
SELECT is(image_url,auth.uid()::text || '/older-client.jpg','legacy replacement remains intact')
FROM public.reviews WHERE id=(SELECT (result->>'reviewId')::bigint FROM published);
SELECT * FROM finish();
ROLLBACK;
