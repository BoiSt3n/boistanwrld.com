-- Stats tab in /admin: listening numbers from Spotify / Apple Music exports,
-- audience figures typed in by the admin, sound tags per song and a city per site visit.
create table public.stats_daily (
  source text not null check (source in ('spotify')),
  song text not null default '' check (length(song) <= 120),   -- '' means all songs together
  day date not null,
  streams int not null check (streams >= 0),
  listeners int check (listeners >= 0),
  saves int check (saves >= 0),
  followers int check (followers >= 0),
  primary key (source, song, day)
);

-- A picture of one moment: an Apple Music song list, or the audience figures typed in.
create table public.stats_snapshots (
  kind text not null check (kind in ('apple', 'audience')),
  taken_on date not null,
  data jsonb not null check (pg_column_size(data) <= 20000),
  primary key (kind, taken_on)
);

alter table public.stats_daily enable row level security;
alter table public.stats_snapshots enable row level security;
revoke all on public.stats_daily, public.stats_snapshots from anon, authenticated;
grant select, insert, update, delete on public.stats_daily, public.stats_snapshots to authenticated;
grant all on public.stats_daily, public.stats_snapshots to service_role;
create policy admin_all on public.stats_daily for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_all on public.stats_snapshots for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- How the admin describes each song's sound. Kept apart from releases, so tagging a song
-- never adds or changes anything on the public site.
create table public.stats_songs (
  key text primary key check (length(key) between 1 and 120),   -- the title, letters and numbers only
  tags text[] not null default '{}'
    check (cardinality(tags) <= 8 and length(array_to_string(tags, ',')) <= 200)
);
alter table public.stats_songs enable row level security;
revoke all on public.stats_songs from anon, authenticated;
grant select, insert, update, delete on public.stats_songs to authenticated;
grant all on public.stats_songs to service_role;
create policy admin_all on public.stats_songs for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

alter table public.site_events add column city text check (char_length(city) <= 80);
