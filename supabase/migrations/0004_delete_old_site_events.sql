-- The privacy page says usage events are kept for 24 months and then deleted.
-- This makes that happen: a daily job inside the database.
create extension if not exists pg_cron;

select cron.schedule(
  'delete-old-site-events',
  '17 3 * * *',
  $$delete from public.site_events where created_at < now() - interval '24 months'$$
);
