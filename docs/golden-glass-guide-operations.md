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

Production refreshes weekly on Monday at 08:15 UTC (`15 8 * * 1`).
The original migration's daily job is historical. A missing job named
`golden-glass-daily-refresh` is expected. Never register a replacement based
on the name alone. A second daily job would overlap the Monday refresh.

In the target project's Supabase SQL editor, use a role with visibility into
all cron jobs and run [the scheduled job checks](../supabase/checks/scheduled_jobs.sql).
This is an on-demand, read-only report. Read the **production** or **development**
column for the selected project. A query error (including missing Cron or
insufficient permissions) means health is unknown.

- `ok` means the check passed. Expect exactly one active job per function
  with the documented schedule and a UTC or GMT cron clock.
- `info` covers development without a ranking schedule or configured welcome
  host. Check the snapshot date before ranking QA. A manual refresh can
  change fixture rankings and publish guides.
- `check` needs investigation. Starting Monday at 08:30 UTC, both a successful
  scheduled run starting at or after 08:15 UTC and a fresh snapshot are
  required. An empty snapshot also warrants review. A manual refresh alone
  cannot establish that the schedule works.

For a schedule or run warning, inspect active and disabled jobs by function
across job names. The checks match direct calls in the current database.
Inspect wrappers separately if the implementation changes.

```sql
select j.jobid, j.jobname, j.schedule, j.active,
       d.status, d.start_time, d.end_time
from cron.job j
left join lateral (
  select status, start_time, end_time
  from cron.job_run_details where jobid = j.jobid
  order by start_time desc limit 3
) d on true
where j.database = current_database()
  and j.command ~* '(refresh_golden_glass_v1|post_due_club_welcomes)'
order by j.jobid, d.start_time desc;
```

Confirm the target project, job owner, run history and any manual refresh
before deciding on a repair. Resolve duplicates before enabling another job.

The welcome worker runs every minute. Investigate if no successful run
finished in the last five minutes, the production club host is unavailable,
or any pending comment is over five minutes late. Check database logs for
`queue_club_welcome failed` and inspect the oldest pending due time before
restarting a worker. Old comments may still post. Successful runs alone
do not verify delivery.

For a snapshot warning, check the per-region count and timestamp:

```sql
select r.slug, count(s.location_id) as ranked_venues, max(s.refreshed_at) as refreshed_at
from public.regions r left join public.golden_glass_snapshot s on s.region_id = r.id
where r.enabled group by r.slug order by r.slug;
```

Confirm `/guides`, `/sitemap.xml`, and each newly published URL on the production
domain. Vancouver keeps its existing `vancouver_guide` campaign tag; future
cities use their own slug-based tag. Store-console attribution still needs
traffic and a valid campaign setup to show reporting.
