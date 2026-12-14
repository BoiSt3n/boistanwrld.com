-- Music, videos and shows, edited in /admin. Fans read them only through /api/content
-- (server, secret key), which is what keeps unreleased songs out of reach.

create table public.releases (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  line text check (length(line) <= 120),               -- e.g. "Letter four · double-edged devotion"
  description text check (length(description) <= 600),
  cover_path text check (cover_path ~ '^releases/[A-Za-z0-9._-]+$'),
  release_date date,                                   -- null: out already, date not set yet
  spotify_url text check (spotify_url ~ '^https://[^\s<>"]+$' and length(spotify_url) <= 500),
  apple_url text check (apple_url ~ '^https://[^\s<>"]+$' and length(apple_url) <= 500),
  ytmusic_url text check (ytmusic_url ~ '^https://[^\s<>"]+$' and length(ytmusic_url) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  thumbnail_path text check (thumbnail_path ~ '^videos/[A-Za-z0-9._-]+$'),
  published_on date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shows (
  id uuid primary key default gen_random_uuid(),
  show_date date not null,
  city text not null check (length(btrim(city)) between 1 and 80),
  country text check (length(country) <= 80),
  venue text check (length(venue) <= 120),
  kind text not null default 'Show' check (length(btrim(kind)) between 1 and 40),
  ticket_url text check (ticket_url ~ '^https://[^\s<>"]+$' and length(ticket_url) <= 500),
  details text check (length(details) <= 200),         -- e.g. "Free entry"
  photo_path text check (photo_path ~ '^shows/[A-Za-z0-9._-]+$'),
  clip_url text check (clip_url ~ '^https://[^\s<>"]+$' and length(clip_url) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function private.touch() returns trigger
  language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch before update on public.releases for each row execute function private.touch();
create trigger touch before update on public.videos for each row execute function private.touch();
create trigger touch before update on public.shows for each row execute function private.touch();

alter table public.releases enable row level security;
alter table public.videos enable row level security;
alter table public.shows enable row level security;
revoke all on public.releases, public.videos, public.shows from anon, authenticated;
grant select, insert, update, delete on public.releases, public.videos, public.shows to authenticated;
grant all on public.releases, public.videos, public.shows to service_role;
create policy admin_all on public.releases for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_all on public.videos for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_all on public.shows for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Pictures: anyone can view (covers, thumbnails, show photos are public anyway); only admins upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/webp', 'image/jpeg', 'image/png']);
create policy media_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (select private.is_admin())
    and (storage.foldername(name))[1] in ('releases', 'videos', 'shows'));
create policy media_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'media' and (select private.is_admin()));
create policy media_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (select private.is_admin()));

-- Show alerts: a mailing can be limited to fans in one city.
alter table public.mailings add column city text check (length(btrim(city)) between 1 and 80);
create or replace function public.mailing_recipients(p_mailing uuid, p_limit int)
  returns table (id uuid, email text, token uuid)
  language sql stable set search_path = '' as $$
  select s.id, s.email, s.token
  from public.subscribers s, public.mailings m
  where m.id = p_mailing
    and s.status = 'confirmed'
    and case m.audience
      when 'letters' then s.wants_letters
      when 'music' then s.wants_music
      when 'shows' then s.wants_shows
      when 'general' then s.wants_general
      else true end
    and (m.city is null or lower(btrim(s.city)) = lower(btrim(m.city)))
    and not exists (select 1 from public.mailing_sends x where x.mailing_id = m.id and x.subscriber_id = s.id)
  order by s.confirmed_at nulls last, s.id
  limit p_limit
$$;

-- The two songs already on the site. Release dates are left for Stanley to set in /admin.
insert into public.releases (title, line, description, created_at) values
  ('STORM', 'Letter one · cold love, warm truth', null, now() - interval '1 minute'),
  ('Duty & Desire', 'Letter four · double-edged devotion',
   'An Afro Soul letter to the conflict of the heart: the pull of responsibility against the raw hunger of what we want, wrapped in a late-night groove.', now());
