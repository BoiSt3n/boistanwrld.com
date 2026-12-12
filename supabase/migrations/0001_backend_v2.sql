-- Backend v2. Additive: leaves the old Prisma tables untouched.
create schema if not exists private;

create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create function private.is_admin() returns boolean
  language sql stable security definer set search_path = '' as
  $$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
revoke all on function private.is_admin() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

create table public.letter_categories (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 40),
  name text not null check (length(name) between 1 and 60),
  position int not null default 100,
  archived boolean not null default false
);
insert into public.letter_categories (slug, name, position) values
  ('heartbreak','Heartbreak',1),('healing','Healing',2),('love','Love',3),('hope','Hope',4),
  ('loneliness','Loneliness',5),('growth','Growth',6),('self-worth','Self worth',7),('ambition','Ambition',8);

create sequence public.letter_number_seq;

create table public.letters (
  id uuid primary key default gen_random_uuid(),
  number int unique,
  title text check (length(title) <= 200),
  body text not null check (length(btrim(body)) > 0 and length(body) <= 20000),
  category text not null references public.letter_categories(slug) on update cascade,
  tags text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','scheduled','published','archived')),
  publish_at timestamptz,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'scheduled' or publish_at is not null)
);
create index on public.letters (category);

-- Number on first publish or schedule; once given it never changes.
create function private.letter_defaults() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.number is not null then
    new.number := old.number;
  elsif new.number is null and new.status in ('published','scheduled') then
    new.number := nextval('public.letter_number_seq');
  end if;
  if new.status = 'published' and (new.publish_at is null or new.publish_at > now()) then
    new.publish_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger letter_defaults before insert or update on public.letters
  for each row execute function private.letter_defaults();

create table public.subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and length(email) <= 254),
  status text not null default 'pending' check (status in ('pending','confirmed','unsubscribed')),
  token uuid not null unique default gen_random_uuid(),
  wants_letters boolean not null default true,
  wants_music boolean not null default true,
  wants_shows boolean not null default true,
  wants_general boolean not null default true,
  city text check (length(city) <= 80),
  country text check (length(country) <= 80),
  consent_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text primary key,
  hits int not null,
  window_start timestamptz not null
);
create function public.rate_hit(p_key text, p_max int, p_seconds int) returns boolean
  language sql set search_path = '' as $$
  -- Old counters are dropped as new ones arrive, so nothing is kept for more than about a day.
  delete from public.rate_limits where window_start < now() - interval '1 day' and key <> p_key;
  insert into public.rate_limits as r (key, hits, window_start) values (p_key, 1, now())
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_seconds) then now() else r.window_start end
  returning hits <= p_max
$$;
revoke all on function public.rate_hit(text,int,int) from public, anon, authenticated;
grant execute on function public.rate_hit(text,int,int) to service_role;

create table public.admin_activity (
  id bigint generated always as identity primary key,
  admin_id uuid,
  action text not null,
  letter_id uuid,
  created_at timestamptz not null default now()
);
create function private.log_letter() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  insert into public.admin_activity (admin_id, action, letter_id)
  values (auth.uid(), lower(tg_op), coalesce(new.id, old.id));
  return null;
end $$;
create trigger log_letter after insert or update or delete on public.letters
  for each row execute function private.log_letter();

alter table public.admins enable row level security;
alter table public.letter_categories enable row level security;
alter table public.letters enable row level security;
alter table public.subscribers enable row level security;
alter table public.rate_limits enable row level security;
alter table public.admin_activity enable row level security;

revoke all on public.admins, public.letter_categories, public.letters, public.subscribers,
  public.rate_limits, public.admin_activity from anon, authenticated;
grant select on public.admins, public.subscribers, public.admin_activity to authenticated;
grant select, insert, update, delete on public.letters, public.letter_categories to authenticated;
grant all on public.admins, public.letter_categories, public.letters, public.subscribers,
  public.rate_limits, public.admin_activity to service_role;
grant usage on sequence public.letter_number_seq to service_role;

create policy own_row on public.admins for select to authenticated using (user_id = (select auth.uid()));
create policy admin_all on public.letters for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_all on public.letter_categories for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_read on public.subscribers for select to authenticated using ((select private.is_admin()));
create policy admin_read on public.admin_activity for select to authenticated using ((select private.is_admin()));

-- The Data API roles need to see the schema (access to each table is still granted one by one above).
grant usage on schema public to authenticated, service_role;
