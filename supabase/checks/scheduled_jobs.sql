-- Run in the target project's SQL editor with full cron visibility.
-- Read the status column for that environment. No jobs are invoked.
with clock as (
  select now() as checked_at,
    -- Allow 15 minutes after Monday 08:15 UTC before requiring this week's run.
    date_trunc('week', (now() at time zone 'UTC') - interval '8 hours 30 minutes')
      at time zone 'UTC' + interval '8 hours 15 minutes' as required_since
),
jobs as (
  select j.jobid, j.schedule, routine.name
  from cron.job j
  cross join (values ('post_due_club_welcomes'), ('refresh_golden_glass_v1')) routine(name)
  where j.active and j.database = current_database()
    and j.command ~* ('\m' || routine.name || '"?[[:space:]]*\(')
),
schedules as (
  select
    count(*) filter (where name = 'post_due_club_welcomes') as workers,
    count(*) filter (where name = 'refresh_golden_glass_v1') as refreshers,
    bool_and(schedule = '* * * * *') filter (where name = 'post_due_club_welcomes') as every_minute,
    bool_and(schedule = '15 8 * * 1') filter (where name = 'refresh_golden_glass_v1') as weekly
  from jobs
),
runs as (
  select
    max(d.end_time) filter (where j.name = 'post_due_club_welcomes') as worker_success,
    max(d.start_time) filter (where j.name = 'refresh_golden_glass_v1') as refresh_success
  from jobs j join cron.job_run_details d using (jobid)
  where d.status = 'succeeded'
),
facts as (
  select *,
    current_setting('cron.timezone', true) as cron_zone,
    exists (
      select 1 from public.club_welcome_settings s
      join public.profiles p on p.id = s.account_id
      where s.enabled and not coalesce(p.deleted, false) and p.username = 'Tini Time Club'
    ) as host_ready,
    (select count(*) from public.club_welcome_queue
     where processed_at is null and due_at < checked_at - interval '5 minutes') as overdue,
    (select min(refreshed_at) from public.golden_glass_snapshot) as oldest_snapshot
  from clock cross join schedules cross join runs
)
select checked_at, required_since, check_name, observed,
  case when healthy then 'ok' else 'check' end as production,
  case when optional_in_dev then 'info' when healthy then 'ok' else 'check' end as development
from facts
cross join lateral (values
  ('Cron timezone', cron_zone, cron_zone in ('GMT', 'UTC'), false),
  ('Welcome active jobs', workers::text, workers = 1 and every_minute, false),
  ('Welcome last success', worker_success::text, worker_success >= checked_at - interval '5 minutes', false),
  ('Welcome host ready', host_ready::text, host_ready, not host_ready),
  ('Welcomes overdue by >5 minutes', overdue::text, overdue = 0, false),
  ('Golden Glass active jobs', refreshers::text, refreshers = 1 and weekly, refreshers = 0),
  ('Golden Glass last successful start', refresh_success::text, refresh_success >= required_since, refreshers = 0),
  ('Golden Glass oldest snapshot row', oldest_snapshot::text, oldest_snapshot >= required_since, refreshers = 0)
) checks(check_name, observed, healthy, optional_in_dev)
order by check_name;
