-- Missed Money Audit (AUDIT magnet). NOT RUN YET: Simas's side applies it.
create table if not exists public.audit_runs (
  id uuid primary key,
  created_at timestamptz not null default now(),
  cache_key text not null,
  ip_hash text not null,
  link text,
  answers jsonb,
  channel_name text,
  low numeric,
  high numeric,
  report jsonb,
  input_tokens int,
  output_tokens int,
  cache_read_tokens int
);
create index if not exists audit_runs_created_idx on public.audit_runs (created_at);
create index if not exists audit_runs_cache_idx on public.audit_runs (cache_key, created_at desc);
create table if not exists public.audit_leads (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  first_name text not null,
  email text not null,
  audit_id text,
  link text,
  answers jsonb,
  low numeric,
  high numeric,
  headline_leak text,
  report_url text,
  video_id text,
  keyword text default 'audit',
  source text default 'audit',
  tags text[],
  ghl_status text
);
create index if not exists audit_leads_email_idx on public.audit_leads (email);
-- service role only (the function); no public policies
alter table public.audit_runs enable row level security;
alter table public.audit_leads enable row level security;
