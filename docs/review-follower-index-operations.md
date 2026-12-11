# Review and follower index consolidation

Migration `20261211223000_consolidate_review_follower_indexes.sql` keeps
`reviews_admin_state_date_idx` for feed and admin paging and
`followers_following_id_idx` for lookups by followed account. It removes
three redundant B-trees. No application or row changes are needed.

## Rollout

Follow the hosted branch checks in AGENTS.md. Confirm the target and review
the dry run for unrelated migrations. Validate development before production.
Use a quiet window. Regular index drops can briefly block readers and writers.
A lock wait exceeding two seconds or a failed definition check aborts the
transaction. Investigate before retrying.

After applying, run the following read-only check. Expect one matching
review index and one follower index, both valid and ready. Check feed paging,
admin review ordering and follower lookups against the same backend.

```sql
SELECT pg_get_indexdef(indexrelid), indisvalid, indisready
FROM pg_index
WHERE indexrelid IN (
  to_regclass('public.reviews_admin_state_date_idx'),
  to_regclass('public.reviews_feed_cursor_idx'),
  to_regclass('public.reviews_dashboard_activity_idx'),
  to_regclass('public.followers_following_id_idx'),
  to_regclass('public.idx_following_id')
);
```

The pgTAP contract is in `supabase/tests/review_follower_indexes.test.sql`.

## Rollback

If the consolidation must be reversed, first confirm that the three dropped
names are absent. Put the following in a new timestamped migration and follow
the same rollout checks. These builds can block writes. Leave the applied
migration intact.

```sql
BEGIN;
SET LOCAL lock_timeout = '2s';
CREATE INDEX reviews_feed_cursor_idx ON public.reviews (state, inserted_at DESC, id DESC);
CREATE INDEX reviews_dashboard_activity_idx ON public.reviews (state, inserted_at DESC, id DESC);
CREATE INDEX idx_following_id ON public.followers (following_id);
COMMIT;
```

Repeat the catalog check. Expect five valid, ready indexes with identical
definitions within each group apart from names. The two uniqueness-of-coverage
tests will now report duplicates by design.
