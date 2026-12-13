-- Visit tracking for the new backend (replaces the old Railway analytics).
-- Matches the privacy page: no IP address, no visitor id. Only the API (secret key) writes here.
create table public.site_events (
  id bigint generated always as identity primary key,
  type text not null check (type ~ '^[A-Z_]{2,32}$'),
  path text check (char_length(path) <= 200),
  referrer text check (char_length(referrer) <= 120),
  device text check (device in ('phone', 'tablet', 'desktop')),
  country text check (country ~ '^[A-Z]{2}$'),
  entity text check (char_length(entity) <= 32),
  entity_id text check (char_length(entity_id) <= 64),
  meta jsonb check (pg_column_size(meta) <= 1000),
  created_at timestamptz not null default now()
);
create index site_events_created_at on public.site_events (created_at desc);
create index site_events_type on public.site_events (type, created_at desc);

alter table public.site_events enable row level security;
revoke all on public.site_events from anon, authenticated;
grant select, insert on public.site_events to service_role;

-- Signed-in admins can read the numbers (for a future stats view in /admin).
grant select on public.site_events to authenticated;
create policy admin_read on public.site_events for select to authenticated using ((select private.is_admin()));

-- Tighten the auto-RLS helper: it runs as an event trigger and nobody needs to call it directly.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
