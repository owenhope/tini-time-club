BEGIN;
SELECT plan(4);

SELECT ok(EXISTS (
  SELECT FROM pg_index
  WHERE indexrelid = to_regclass('public.reviews_admin_state_date_idx')
    AND indisvalid AND indisready AND indislive
    AND pg_get_indexdef(indexrelid) =
      'CREATE INDEX reviews_admin_state_date_idx ON public.reviews USING btree (state, inserted_at DESC, id DESC)'
), 'Feed and admin share the full state and descending cursor index');

SELECT ok(EXISTS (
  SELECT FROM pg_index
  WHERE indexrelid = to_regclass('public.followers_following_id_idx')
    AND indisvalid AND indisready AND indislive
    AND pg_get_indexdef(indexrelid) =
      'CREATE INDEX followers_following_id_idx ON public.followers USING btree (following_id)'
), 'Follower lookup retains a full following_id index');

SELECT is(count(*), 1::bigint, 'Only one index covers the exact review cursor')
FROM pg_index
WHERE indrelid = 'public.reviews'::regclass
  AND pg_get_indexdef(indexrelid) LIKE
    'CREATE INDEX % ON public.reviews USING btree (state, inserted_at DESC, id DESC)';

SELECT is(count(*), 1::bigint, 'Only one index covers the exact follower lookup')
FROM pg_index
WHERE indrelid = 'public.followers'::regclass
  AND pg_get_indexdef(indexrelid) LIKE
    'CREATE INDEX % ON public.followers USING btree (following_id)';

SELECT * FROM finish();
ROLLBACK;
