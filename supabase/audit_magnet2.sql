-- Missed Money Audit v2 (additive; apply BEFORE deploying the v2 function). Safe to run twice.
-- v2 function also works without it (falls back to v1 columns), but then score/tier/reach are not stored and rescan has no table.
alter table public.audit_runs
  add column if not exists score int,
  add column if not exists tier text,
  add column if not exists score_reasons jsonb,
  add column if not exists reach jsonb,
  add column if not exists total_low numeric,
  add column if not exists total_high numeric;
create index if not exists audit_runs_tier_idx on public.audit_runs (tier, created_at desc);

alter table public.audit_leads
  add column if not exists score int,
  add column if not exists tier text,
  add column if not exists total_low numeric,
  add column if not exists total_high numeric;
create index if not exists audit_leads_tier_idx on public.audit_leads (tier, created_at desc);

-- weekly re-check rows (action "rescan", local cron)
create table if not exists public.audit_rescans (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  audit_id text,
  email text,
  channel_id text,
  channel_name text,
  shorts_last_7d int,
  long_last_7d int,
  views_last_7d bigint,
  missed_low numeric,
  missed_high numeric,
  data jsonb
);
create index if not exists audit_rescans_audit_idx on public.audit_rescans (audit_id, created_at desc);
create index if not exists audit_rescans_email_idx on public.audit_rescans (email, created_at desc);
alter table public.audit_rescans enable row level security; -- service role only, no public policies

-- rescan by email: called with a POST body so the email never appears in a URL or access log
create or replace function public.audit_latest_for_email(p_email text)
returns table (audit_id text, link text, answers jsonb)
language sql stable
set search_path = public
as $$
  select l.audit_id, l.link, l.answers
  from public.audit_leads l
  where l.email = lower(trim(p_email))
  order by l.created_at desc
  limit 1
$$;
revoke all on function public.audit_latest_for_email(text) from public, anon, authenticated;
grant execute on function public.audit_latest_for_email(text) to service_role;

-- hot Slack alert dedupe: true if this email already left a hot lead in the last 24 h (POST body, email never in a URL)
create or replace function public.audit_hot_recent(p_email text)
returns boolean
language sql stable
set search_path = public
as $$
  select exists (
    select 1 from public.audit_leads l
    where l.email = lower(trim(p_email)) and l.tier = 'hot' and l.created_at > now() - interval '24 hours'
  )
$$;
revoke all on function public.audit_hot_recent(text) from public, anon, authenticated;
grant execute on function public.audit_hot_recent(text) to service_role;
