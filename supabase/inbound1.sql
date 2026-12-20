-- Inbound funnel tracking + call prep (INBOUND_SYSTEM_v1 §2, §4). NOT RUN YET: apply before deploying inbound-events.
-- Additive and idempotent: safe to run twice. Service role only (RLS on, no public policies; views are security_invoker).

-- One row per GHL event (BJ 16 event mirror + BJ 10 booking). Written only by the inbound-events function.
create table if not exists public.funnel_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  email text,                 -- lower(trim()), null only when GHL sent a contact id without an email
  event text not null,        -- optin, engaged, sample_ordered, sample_delivered, call_booked, call_rescheduled, call_cancelled,
                              -- showed, no_show, proposal_sent, won, lost, sample_abandoned (from page tracking),
                              -- unknown (kept for debugging the GHL mapping)
  stage text,                 -- pipeline "BJ Inbound" stage name, when known
  source text,                -- lead_keyword, else src (audit, engine, ...)
  tier text,                  -- hot / warm / cold
  contact_id text,
  appointment_id text,
  data jsonb,                 -- trimmed GHL fields (start time, statuses, workflow name); never the full payload
  dedupe_key text             -- BJ 10 + BJ 16 both fire on a booking, and GHL retries: one row per key
);
alter table public.funnel_events add column if not exists dedupe_key text;
create unique index if not exists funnel_events_dedupe_idx on public.funnel_events (dedupe_key);
create index if not exists funnel_events_email_at_idx on public.funnel_events (email, at desc);
create index if not exists funnel_events_event_at_idx on public.funnel_events (event, at desc);
alter table public.funnel_events enable row level security;

-- First-party page analytics (action "track", public, no third-party cookies). ip_hash only, never a raw IP.
create table if not exists public.page_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  event text not null,        -- whitelist in normalize.ts TRACK_EVENTS
  page text,                  -- path, query PII (email/name/phone) stripped
  sid text,                   -- session id (first-party, set by our page)
  cid text,                   -- client id (first-party, long-lived)
  email text,                 -- lowercased, only when the page sends it
  audit_id text,
  src text, kw text, vid text,
  utm_source text, utm_medium text, utm_campaign text,
  ref text,                   -- referrer without query string
  step text,
  ip_hash text not null
);
create index if not exists page_events_at_idx on public.page_events (at desc);
create index if not exists page_events_event_at_idx on public.page_events (event, at desc);
create index if not exists page_events_ip_at_idx on public.page_events (ip_hash, at desc);
create index if not exists page_events_sid_idx on public.page_events (sid, at);
alter table public.page_events add column if not exists step text;
alter table public.page_events add column if not exists shared boolean not null default false; -- report opened from a share link
alter table public.page_events add column if not exists reopen boolean not null default false; -- own report reopened
alter table public.page_events add column if not exists test boolean not null default false;   -- localhost / ?test: excluded from views
alter table public.page_events enable row level security;

-- One call-prep brief per GHL appointment. Posted to Slack 45–75 min before the call by action "post_due".
create table if not exists public.call_briefs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text,
  appointment_id text not null unique,
  starts_at timestamptz,
  brief jsonb,                -- {first_name, numbers, who, leaks, pitch, objection, questions, flags, usage}
  brief_md text,
  posted_at timestamptz,
  cancelled_at timestamptz    -- set on call_cancelled; cancelled briefs are never posted
);
alter table public.call_briefs add column if not exists cancelled_at timestamptz;
create index if not exists call_briefs_due_idx on public.call_briefs (starts_at) where posted_at is null;
alter table public.call_briefs enable row level security;

-- Everything the call-prep brief needs for one email, in one call. POST body only, so the email never lands in a URL.
-- Reads: audit_leads + audit_runs (audit_magnet1/2), funnel_events, briefs (sample intake form, CRM).
create or replace function public.inbound_context(p_email text)
returns jsonb
language sql stable
set search_path = public
as $$
  with e as (select lower(trim(p_email)) as email),
  lead as (
    select l.first_name, l.audit_id, l.link, l.created_at
    from public.audit_leads l, e where l.email = e.email
    order by l.created_at desc limit 1
  ),
  run as (
    select r.id, r.channel_name, r.answers, r.report, r.tier, r.score, r.total_low, r.total_high, r.created_at
    from public.audit_runs r join lead on r.id::text = lead.audit_id
  ),
  sample as (
    select b.submitted_at, b.channel, b.sells, b.post_freq, b.needs, b.cta, b.captions, b.busyness, b.brand, b.dream_short, b.found_us, b.verdict
    from public.briefs b, e where lower(trim(b.email)) = e.email
    order by b.submitted_at desc nulls last limit 1
  ),
  hist as (
    select f.at, f.event, f.stage, f.source, f.tier
    from public.funnel_events f, e where f.email = e.email
    order by f.at desc limit 40
  )
  select jsonb_build_object(
    'lead',   (select to_jsonb(lead) from lead),
    'audit',  (select to_jsonb(run) from run),
    'sample', (select to_jsonb(sample) from sample),
    'events', coalesce((select jsonb_agg(to_jsonb(hist) order by hist.at) from hist), '[]'::jsonb)
  )
$$;
revoke all on function public.inbound_context(text) from public, anon, authenticated;
grant execute on function public.inbound_context(text) to service_role;

-- Put the brief on the CRM calls row, only when exactly one row matches the email and start (±10 min)
-- and that row has no prep yet (never overwrite a prep a founder or HQ wrote). Returns rows updated (0 or 1).
create or replace function public.inbound_attach_prep(p_email text, p_start timestamptz, p_md text)
returns int
language plpgsql
set search_path = public
as $$
declare n int; v_uid text;
begin
  select count(*), min(uid::text) into n, v_uid from public.calls
  where lower(trim(email)) = lower(trim(p_email))
    and start_at between p_start - interval '10 minutes' and p_start + interval '10 minutes';
  if n <> 1 then return 0; end if;
  update public.calls set prep_md = p_md, prep_at = now() where uid::text = v_uid and prep_md is null;
  get diagnostics n = row_count;
  return n;
end
$$;
revoke all on function public.inbound_attach_prep(text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.inbound_attach_prep(text, timestamptz, text) to service_role;

-- Per day (Vilnius calendar day): distinct leads per step (funnel_events) + page-side counts (page_events, distinct sessions).
-- drop first: create or replace cannot reorder columns if an older version exists.
drop view if exists public.funnel_daily;
create view public.funnel_daily with (security_invoker = true) as
with d as (
  select (at at time zone 'Europe/Vilnius')::date as day, email, event, coalesce(source, '-') as source, tier
  from public.funnel_events where event <> 'unknown'
),
src as (
  select day, jsonb_object_agg(source, n) as optins_by_source
  from (select day, source, count(distinct email) as n from d where event = 'optin' group by day, source) s
  group by day
),
f as (
  select d.day,
    count(distinct email) filter (where event = 'optin') as optins,
    count(distinct email) filter (where event = 'optin' and tier = 'hot') as hot,
    count(distinct email) filter (where event = 'optin' and tier = 'warm') as warm,
    count(distinct email) filter (where event = 'optin' and tier = 'cold') as cold,
    count(distinct email) filter (where event = 'engaged') as engaged,
    count(distinct email) filter (where event = 'sample_ordered') as sample_ordered,
    count(distinct email) filter (where event = 'sample_delivered') as sample_delivered,
    count(distinct email) filter (where event = 'sample_abandoned') as sample_abandoned,
    count(distinct email) filter (where event = 'call_booked') as call_booked,
    count(distinct email) filter (where event = 'call_cancelled') as call_cancelled,
    count(distinct email) filter (where event = 'showed') as showed,
    count(distinct email) filter (where event = 'no_show') as no_show,
    count(distinct email) filter (where event = 'proposal_sent') as proposal_sent,
    count(distinct email) filter (where event = 'won') as won,
    count(distinct email) filter (where event = 'lost') as lost
  from d group by d.day
),
p as (
  select (at at time zone 'Europe/Vilnius')::date as day, event, coalesce(kw, '-') as kw, coalesce(vid, '-') as vid,
         coalesce(sid, ip_hash) as who
  from public.page_events where not test
),
pd as (
  select day,
    count(distinct who) filter (where event = 'page_view') as visitors,
    count(distinct who) filter (where event = 'quiz_start') as quiz_starts,
    count(distinct who) filter (where event = 'quiz_done') as quiz_done,
    count(distinct who) filter (where event = 'gate_view') as gate_views,
    count(distinct who) filter (where event = 'lead_submit') as lead_submits,
    count(distinct who) filter (where event = 'book_click') as book_clicks,
    count(distinct who) filter (where event = 'sample_start') as sample_starts,
    count(distinct who) filter (where event = 'sample_submit') as sample_submits
  from p group by day
),
pk as ( -- per keyword: {kw: {quiz_starts, quiz_done, gate_views, lead_submits, book_clicks}}
  select day, jsonb_object_agg(kw, c) as page_by_kw from (
    select day, kw, jsonb_build_object(
      'quiz_starts', count(distinct who) filter (where event = 'quiz_start'),
      'quiz_done', count(distinct who) filter (where event = 'quiz_done'),
      'gate_views', count(distinct who) filter (where event = 'gate_view'),
      'lead_submits', count(distinct who) filter (where event = 'lead_submit'),
      'book_clicks', count(distinct who) filter (where event = 'book_click')) as c
    from p group by day, kw) x group by day
),
pv as ( -- per video id (the video that sent them)
  select day, jsonb_object_agg(vid, c) as page_by_vid from (
    select day, vid, jsonb_build_object(
      'quiz_starts', count(distinct who) filter (where event = 'quiz_start'),
      'quiz_done', count(distinct who) filter (where event = 'quiz_done'),
      'gate_views', count(distinct who) filter (where event = 'gate_view'),
      'lead_submits', count(distinct who) filter (where event = 'lead_submit'),
      'book_clicks', count(distinct who) filter (where event = 'book_click')) as c
    from p where vid <> '-' group by day, vid) x group by day
),
days as (select day from f union select day from pd)
select days.day,
  coalesce(f.optins, 0) as optins, coalesce(src.optins_by_source, '{}'::jsonb) as optins_by_source,
  coalesce(f.hot, 0) as hot, coalesce(f.warm, 0) as warm, coalesce(f.cold, 0) as cold,
  coalesce(f.engaged, 0) as engaged, coalesce(f.sample_ordered, 0) as sample_ordered,
  coalesce(f.sample_delivered, 0) as sample_delivered, coalesce(f.sample_abandoned, 0) as sample_abandoned,
  coalesce(f.call_booked, 0) as call_booked, coalesce(f.call_cancelled, 0) as call_cancelled,
  coalesce(f.showed, 0) as showed, coalesce(f.no_show, 0) as no_show, coalesce(f.proposal_sent, 0) as proposal_sent,
  coalesce(f.won, 0) as won, coalesce(f.lost, 0) as lost,
  coalesce(pd.visitors, 0) as visitors, coalesce(pd.quiz_starts, 0) as quiz_starts, coalesce(pd.quiz_done, 0) as quiz_done,
  coalesce(pd.gate_views, 0) as gate_views, coalesce(pd.lead_submits, 0) as lead_submits, coalesce(pd.book_clicks, 0) as book_clicks,
  coalesce(pd.sample_starts, 0) as sample_starts, coalesce(pd.sample_submits, 0) as sample_submits,
  coalesce(pk.page_by_kw, '{}'::jsonb) as page_by_kw, coalesce(pv.page_by_vid, '{}'::jsonb) as page_by_vid
from days
left join f on f.day = days.day left join src on src.day = days.day
left join pd on pd.day = days.day left join pk on pk.day = days.day left join pv on pv.day = days.day;

-- Per lead: latest stage + when each step first happened (call_booked = latest booking).
create or replace view public.funnel_by_lead with (security_invoker = true) as
select f.email,
  (array_agg(f.stage order by f.at desc) filter (where f.stage is not null))[1] as stage,
  (array_agg(f.event order by f.at desc))[1] as last_event,
  max(f.at) as last_at,
  (array_agg(f.source order by f.at) filter (where f.source is not null))[1] as source,
  (array_agg(f.tier order by f.at desc) filter (where f.tier is not null))[1] as tier,
  min(f.at) filter (where f.event = 'optin') as optin_at,
  min(f.at) filter (where f.event = 'engaged') as engaged_at,
  min(f.at) filter (where f.event = 'sample_ordered') as sample_ordered_at,
  min(f.at) filter (where f.event = 'sample_delivered') as sample_delivered_at,
  max(f.at) filter (where f.event in ('call_booked', 'call_rescheduled')) as call_booked_at,
  max(f.at) filter (where f.event = 'call_cancelled') as call_cancelled_at,
  min(f.at) filter (where f.event = 'showed') as showed_at,
  max(f.at) filter (where f.event = 'no_show') as no_show_at,
  min(f.at) filter (where f.event = 'proposal_sent') as proposal_sent_at,
  min(f.at) filter (where f.event = 'won') as won_at,
  min(f.at) filter (where f.event = 'lost') as lost_at,
  count(*) as events
from public.funnel_events f
where f.email is not null and f.event <> 'unknown'
group by f.email;

revoke all on public.funnel_daily, public.funnel_by_lead from anon, authenticated;
grant select on public.funnel_daily, public.funnel_by_lead to service_role;
