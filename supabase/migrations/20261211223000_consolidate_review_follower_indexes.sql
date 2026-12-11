BEGIN;
SET LOCAL lock_timeout = '2s';

-- Keep the catalog check and drops together. Abort on contention or schema drift.
LOCK TABLE public.reviews, public.followers IN SHARE UPDATE EXCLUSIVE MODE;

DO $check$
DECLARE
  unexpected text;
BEGIN
  WITH expected(name, definition, required) AS (
    VALUES
      ('reviews_admin_state_date_idx', 'public.reviews USING btree (state, inserted_at DESC, id DESC)', true),
      ('reviews_feed_cursor_idx', 'public.reviews USING btree (state, inserted_at DESC, id DESC)', false),
      ('reviews_dashboard_activity_idx', 'public.reviews USING btree (state, inserted_at DESC, id DESC)', false),
      ('followers_following_id_idx', 'public.followers USING btree (following_id)', true),
      ('idx_following_id', 'public.followers USING btree (following_id)', false)
  )
  SELECT e.name INTO unexpected
  FROM expected e
  LEFT JOIN pg_index i ON i.indexrelid = to_regclass('public.' || e.name)
  WHERE (e.required AND i.indexrelid IS NULL)
     OR NOT (i.indisvalid AND i.indisready AND i.indislive)
     OR pg_get_indexdef(i.indexrelid) <> format('CREATE INDEX %I ON %s', e.name, e.definition)
     OR (NOT e.required AND (i.indisclustered OR i.indisreplident OR
         EXISTS (SELECT FROM pg_constraint WHERE conindid = i.indexrelid)))
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Cannot consolidate indexes. Check public.%', unexpected;
  END IF;
END
$check$;

DROP INDEX IF EXISTS public.reviews_feed_cursor_idx,
                     public.reviews_dashboard_activity_idx,
                     public.idx_following_id;
COMMIT;
