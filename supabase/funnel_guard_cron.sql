-- funnel-guard schedules (12-21). Copies the existing finance-sync job's command (same URL base + x-cron-secret header),
-- so no secret is ever typed or printed. Run once: supabase db query --remote=zfnpvcrnujxlycmqukqs --yes -f supabase/funnel_guard_cron.sql
select cron.schedule('funnel-guard-paid', '7-59/15 * * * *',
  replace(replace((select command from cron.job where jobname = 'finance-sync'), '/finance-sync', '/funnel-guard'),
          'body := ''{}''::jsonb', 'body := ''{"action":"paid","since_min":60}''::jsonb'));
select cron.schedule('funnel-guard-health', '*/15 * * * *',
  replace(replace((select command from cron.job where jobname = 'finance-sync'), '/finance-sync', '/funnel-guard'),
          'body := ''{}''::jsonb', 'body := ''{"action":"health"}''::jsonb'));
-- check: select jobname, schedule, position('/funnel-guard' in command) > 0 as ok, position('action' in command) > 0 as has_body from cron.job where jobname like 'funnel-guard%';
