# Golden Glass city guides

A region publishes a permanent city guide when an enabled Golden Glass
snapshot contains at least three ranked venues. This is separate from the app’s
member-review eligibility and ranking algorithm. Existing URLs survive smaller
snapshots, region renames, and region removal. The website reads the published
guide registry and the same current snapshot as the app. It does not create
new venue pages or call Google Places.

## Rollout

Apply `20261130195347_publish_qualified_martini_guides.sql` to the Supabase
production project used by the public website. That backfills already-eligible
regions without reranking and publishes future regions transactionally on
snapshot insert. If the migration has not run yet, the website
continues serving the existing Vancouver guide only. Run
`supabase test db supabase/tests/published_martini_guides.test.sql` in a disposable
local Supabase database before promotion.

## Check ranking freshness

The original Golden Glass migration registers
`golden-glass-daily-refresh` only if `pg_cron` is installed at that time.
The expected schedule is 08:15 UTC daily. In the intended project, check:

```sql
select extname from pg_extension where extname = 'pg_cron';
select max(refreshed_at) as last_snapshot_refresh from public.golden_glass_snapshot;
-- Run the following only if pg_cron exists:
select jobid, jobname, schedule, active
from cron.job where jobname = 'golden-glass-daily-refresh';
select d.status, d.start_time, d.end_time
from cron.job_run_details d join cron.job j using (jobid)
where j.jobname = 'golden-glass-daily-refresh'
order by d.start_time desc limit 10;
```

If the named job is missing, enable Supabase Cron and register that existing
job name with schedule `15 8 * * *` and SQL
`SELECT public.refresh_golden_glass_v1();`. If a job exists, diagnose or repair it
rather than adding a duplicate. Check the per-region count and timestamp:

```sql
select r.slug, count(s.location_id) as ranked_venues, max(s.refreshed_at) as refreshed_at
from public.regions r left join public.golden_glass_snapshot s on s.region_id = r.id
where r.enabled group by r.slug order by r.slug;
```

Confirm `/guides`, `/sitemap.xml`, and each newly published URL on the production
domain. Vancouver keeps its existing `vancouver_guide` campaign tag; future
cities use their own slug-based tag. Store-console attribution still needs
traffic and a valid campaign setup to show reporting.
