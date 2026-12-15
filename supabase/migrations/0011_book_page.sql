-- The /book page: show, collaboration and press requests, and the press kit.
-- Requests are written only by /api/book (server, secret key); the admin reads and files them.
-- The press kit is edited in /admin and read by fans only through /api/book.

create table public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('show', 'collab', 'press')),
  name text not null check (length(btrim(name)) between 1 and 120),
  email text not null check (length(email) <= 254 and email ~ '^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$'),
  show_date date,
  city text check (length(city) <= 80),
  venue text check (length(venue) <= 120),
  work_url text check (work_url ~ '^https://[^\s<>"]+$' and length(work_url) <= 500),
  outlet text check (length(outlet) <= 120),
  deadline date,
  message text not null check (length(btrim(message)) between 1 and 3000),
  status text not null default 'new' check (status in ('new', 'replied', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index booking_requests_status on public.booking_requests (status, created_at desc);

-- One row only: the bio journalists and promoters copy, and the credit for the photos.
create table public.press_kit (
  id boolean primary key default true check (id),
  bio text check (length(bio) <= 4000),
  photo_credit text check (length(photo_credit) <= 120),
  updated_at timestamptz not null default now()
);
insert into public.press_kit (id, bio, photo_credit) values (true, null, 'SHOTS BY KELpro');

-- Each photo is kept twice: a light WebP for the page, a large JPEG for download.
create table public.press_photos (
  id uuid primary key default gen_random_uuid(),
  path text not null check (path ~ '^press/[A-Za-z0-9._-]+$'),
  full_path text not null check (full_path ~ '^press/[A-Za-z0-9._-]+$'),
  alt text not null check (length(btrim(alt)) between 1 and 200),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger touch before update on public.booking_requests for each row execute function private.touch();
create trigger touch before update on public.press_kit for each row execute function private.touch();
create trigger touch before update on public.press_photos for each row execute function private.touch();

alter table public.booking_requests enable row level security;
alter table public.press_kit enable row level security;
alter table public.press_photos enable row level security;
revoke all on public.booking_requests, public.press_kit, public.press_photos from anon, authenticated;
grant all on public.booking_requests, public.press_kit, public.press_photos to service_role;

-- The admin reads requests, changes only their status, and can delete them. Nobody inserts but the server.
grant select, delete on public.booking_requests to authenticated;
grant update (status) on public.booking_requests to authenticated;
create policy admin_read on public.booking_requests for select to authenticated
  using ((select private.is_admin()));
create policy admin_status on public.booking_requests for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_delete on public.booking_requests for delete to authenticated
  using ((select private.is_admin()));

-- The press kit row can be edited, never added or removed.
grant select on public.press_kit to authenticated;
grant update (bio, photo_credit) on public.press_kit to authenticated;
create policy admin_read on public.press_kit for select to authenticated using ((select private.is_admin()));
create policy admin_edit on public.press_kit for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

grant select, insert, update, delete on public.press_photos to authenticated;
create policy admin_all on public.press_photos for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Pictures: the admin may also upload to press/ (and gallery/, for the gallery editor).
drop policy media_admin_insert on storage.objects;
create policy media_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (select private.is_admin())
    and (storage.foldername(name))[1] in ('releases', 'videos', 'shows', 'press', 'gallery'));
