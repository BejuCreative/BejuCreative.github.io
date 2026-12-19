-- 12-19 CRM redesign phase 1 (Automations page). Applied live 12-19. Final state = ddl part 1 (tables, rollup cron) + part 2 (select-only policies, hardened definer functions).
-- 12-19 CRM redesign phase 1 (Automations page)
create table if not exists public.job_runs (
  id bigserial primary key,
  job text not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  ok boolean not null,
  detail text
);
create index if not exists job_runs_job_started on public.job_runs (job, started_at desc);
alter table public.job_runs enable row level security;
drop policy if exists "founders all" on public.job_runs;
create policy "founders all" on public.job_runs for all using ((select public.is_admin())) with check ((select public.is_admin()));
revoke all on public.job_runs from anon;
grant select on public.job_runs to authenticated;

-- cron.job_run_details is purged after 3 days (cron job purge-cron-log): keep a per-day count that survives it
create table if not exists public.cron_runs_daily (
  day date not null,
  jobname text not null,
  runs int not null,
  ok_runs int not null,
  primary key (day, jobname)
);
alter table public.cron_runs_daily enable row level security;
drop policy if exists "founders all" on public.cron_runs_daily;
create policy "founders all" on public.cron_runs_daily for all using ((select public.is_admin())) with check ((select public.is_admin()));
revoke all on public.cron_runs_daily from anon;

create or replace function public.cron_runs_rollup() returns void
language sql security definer set search_path = public, cron as $$
  insert into public.cron_runs_daily (day, jobname, runs, ok_runs)
  select (d.start_time at time zone 'Europe/Vilnius')::date, j.jobname, count(*), count(*) filter (where d.status = 'succeeded')
  from cron.job_run_details d join cron.job j using (jobid)
  where d.start_time >= now() - interval '3 days' and d.status in ('succeeded','failed')
  group by 1, 2
  on conflict (day, jobname) do update set runs = greatest(cron_runs_daily.runs, excluded.runs), ok_runs = greatest(cron_runs_daily.ok_runs, excluded.ok_runs);
$$;
revoke all on function public.cron_runs_rollup() from public, anon, authenticated;

-- admin-only read of the Supabase cron jobs: never returns the command text
create or replace function public.admin_cron_stats()
returns table (jobname text, schedule text, active boolean, runs_month int, ok_month int, since date,
               last_start timestamptz, last_end timestamptz, last_status text, last_message text, runs_24h int, ok_24h int)
language plpgsql stable security definer set search_path = public, cron as $$
begin
  if not public.is_admin() then raise exception 'founders only'; end if;
  return query
  with m as (
    select r.jobname, sum(r.runs)::int runs, sum(r.ok_runs)::int ok, min(r.day) since
    from public.cron_runs_daily r
    where r.day >= date_trunc('month', now() at time zone 'Europe/Vilnius')::date group by r.jobname
  ), l as (
    select distinct on (d.jobid) d.jobid, d.start_time, d.end_time, d.status, left(d.return_message, 160) msg
    from cron.job_run_details d order by d.jobid, d.start_time desc
  ), h as (
    select d.jobid, count(*)::int n, count(*) filter (where d.status = 'succeeded')::int ok
    from cron.job_run_details d where d.start_time >= now() - interval '24 hours' group by d.jobid
  )
  select j.jobname::text, j.schedule::text, j.active, coalesce(m.runs, 0), coalesce(m.ok, 0), m.since,
         l.start_time, l.end_time, l.status::text, l.msg, coalesce(h.n, 0), coalesce(h.ok, 0)
  from cron.job j left join m on m.jobname = j.jobname left join l on l.jobid = j.jobid left join h on h.jobid = j.jobid
  order by j.jobname;
end $$;
revoke all on function public.admin_cron_stats() from public, anon;
grant execute on function public.admin_cron_stats() to authenticated;

select cron.schedule('cron-runs-rollup', '50 * * * *', 'select public.cron_runs_rollup()');

-- part 2: hardening after the Astra review
drop policy if exists "founders all" on public.job_runs;
drop policy if exists "founders read" on public.job_runs;
create policy "founders read" on public.job_runs for select using ((select public.is_admin()));
revoke insert, update, delete, truncate on public.job_runs from anon, authenticated;
drop policy if exists "founders all" on public.cron_runs_daily;
drop policy if exists "founders read" on public.cron_runs_daily;
create policy "founders read" on public.cron_runs_daily for select using ((select public.is_admin()));
revoke insert, update, delete, truncate on public.cron_runs_daily from anon, authenticated;
grant select on public.cron_runs_daily to authenticated;

create or replace function public.cron_runs_rollup() returns void
language sql security definer set search_path = pg_catalog, pg_temp as $$
  insert into public.cron_runs_daily (day, jobname, runs, ok_runs)
  select (d.start_time at time zone 'Europe/Vilnius')::date, j.jobname, count(*), count(*) filter (where d.status = 'succeeded')
  from cron.job_run_details d join cron.job j on j.jobid = d.jobid
  where d.start_time >= now() - interval '3 days' and d.status in ('succeeded','failed')
  group by 1, 2
  on conflict (day, jobname) do update set runs = greatest(public.cron_runs_daily.runs, excluded.runs), ok_runs = greatest(public.cron_runs_daily.ok_runs, excluded.ok_runs);
$$;
revoke all on function public.cron_runs_rollup() from public, anon, authenticated;

create or replace function public.admin_cron_stats()
returns table (jobname text, schedule text, active boolean, runs_month int, ok_month int, since date,
               last_start timestamptz, last_end timestamptz, last_status text, last_message text, runs_24h int, ok_24h int)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if public.is_admin() is not true then raise exception 'founders only'; end if;
  return query
  with m as (
    select r.jobname, sum(r.runs)::int runs, sum(r.ok_runs)::int ok, min(r.day) since
    from public.cron_runs_daily r
    where r.day >= date_trunc('month', now() at time zone 'Europe/Vilnius')::date group by r.jobname
  ), l as (
    select distinct on (d.jobid) d.jobid, d.start_time, d.end_time, d.status, left(d.return_message, 160) msg
    from cron.job_run_details d order by d.jobid, d.start_time desc
  ), h as (
    select d.jobid, count(*)::int n, count(*) filter (where d.status = 'succeeded')::int ok
    from cron.job_run_details d where d.start_time >= now() - interval '24 hours' and d.status in ('succeeded','failed') group by d.jobid
  )
  select j.jobname::text, j.schedule::text, j.active, coalesce(m.runs, 0), coalesce(m.ok, 0), m.since,
         l.start_time, l.end_time, l.status::text, l.msg, coalesce(h.n, 0), coalesce(h.ok, 0)
  from cron.job j left join m on m.jobname = j.jobname left join l on l.jobid = j.jobid left join h on h.jobid = j.jobid
  order by j.jobname;
end $$;
revoke all on function public.admin_cron_stats() from public, anon;
grant execute on function public.admin_cron_stats() to authenticated;
-- 12-19 coordinator rule: cron.job.command holds the x-cron-secret header. admin_cron_stats never returns command;
-- return_message is shown only when it cannot carry the secret (pattern check + not a piece of the command text), else '[hidden]'.
create or replace function public.admin_cron_stats()
returns table (jobname text, schedule text, active boolean, runs_month int, ok_month int, since date,
               last_start timestamptz, last_end timestamptz, last_status text, last_message text, runs_24h int, ok_24h int)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if public.is_admin() is not true then raise exception 'founders only'; end if;
  return query
  with m as (
    select r.jobname, sum(r.runs)::int runs, sum(r.ok_runs)::int ok, min(r.day) since
    from public.cron_runs_daily r
    where r.day >= date_trunc('month', now() at time zone 'Europe/Vilnius')::date group by r.jobname
  ), l as (
    select distinct on (d.jobid) d.jobid, d.start_time, d.end_time, d.status, left(d.return_message, 160) msg
    from cron.job_run_details d order by d.jobid, d.start_time desc
  ), h as (
    select d.jobid, count(*)::int n, count(*) filter (where d.status = 'succeeded')::int ok
    from cron.job_run_details d where d.start_time >= now() - interval '24 hours' and d.status in ('succeeded','failed') group by d.jobid
  )
  select j.jobname::text, j.schedule::text, j.active, coalesce(m.runs, 0), coalesce(m.ok, 0), m.since,
         l.start_time, l.end_time, l.status::text,
         case when l.msg is null then null
              when l.msg ~* '(secret|x-cron|bearer|authorization|apikey|api_key|token|password|eyJ[A-Za-z0-9_-]{8,}|[A-Za-z0-9_+/=-]{24,}|http_post|headers)'
                or (length(l.msg) >= 8 and strpos(j.command, l.msg) > 0) then '[message hidden: may contain a secret]'
              else l.msg end,
         coalesce(h.n, 0), coalesce(h.ok, 0)
  from cron.job j left join m on m.jobname = j.jobname left join l on l.jobid = j.jobid left join h on h.jobid = j.jobid
  order by j.jobname;
end $$;
revoke all on function public.admin_cron_stats() from public, anon;
grant execute on function public.admin_cron_stats() to authenticated;
