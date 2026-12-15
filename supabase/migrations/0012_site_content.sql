-- About, Gallery and the footer's social links, edited in /admin. Fans read them only through
-- /api/content (server, secret key). Seeded with what the homepage shows today, so nothing changes
-- on the site until Stanley edits it; the homepage's own HTML stays as the fallback.

-- Each About line is {"title": ..., "line": ...}; up to six.
create function private.valid_pillars(p jsonb) returns boolean
  language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 6 then false
    else coalesce((select bool_and(case
      when jsonb_typeof(e) = 'object' and jsonb_typeof(e -> 'title') = 'string' and jsonb_typeof(e -> 'line') = 'string'
      then length(btrim(e ->> 'title')) between 1 and 60 and length(btrim(e ->> 'line')) between 1 and 200
           and (select count(*) from jsonb_object_keys(e)) = 2
      else false end) from jsonb_array_elements(p) e), true) end
$$;
grant execute on function private.valid_pillars(jsonb) to authenticated, service_role;

create table public.site_about (
  id boolean primary key default true check (id),
  lede text not null check (length(btrim(lede)) between 1 and 1200),
  pillars jsonb not null default '[]' check (private.valid_pillars(pillars)),
  updated_at timestamptz not null default now()
);

-- A photo has a black-and-white file, a colour file, or both. Files are either uploads in the
-- media bucket (gallery/...) or the site's own images (/Images/gallery/...).
create table public.gallery_photos (
  id uuid primary key default gen_random_uuid(),
  bw_path text check (bw_path ~ '^(gallery/[A-Za-z0-9._-]+|/Images/gallery/[a-z0-9-]+\.webp)$'),
  colour_path text check (colour_path ~ '^(gallery/[A-Za-z0-9._-]+|/Images/gallery/[a-z0-9-]+\.webp)$'),
  alt text not null check (length(btrim(alt)) between 1 and 200),
  width int check (width between 1 and 10000),
  height int check (height between 1 and 10000),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (bw_path is not null or colour_path is not null)
);

create table public.social_links (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 40),
  url text not null check (url ~ '^https://[^\s<>"]+$' and length(url) <= 500),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger touch before update on public.site_about for each row execute function private.touch();
create trigger touch before update on public.gallery_photos for each row execute function private.touch();
create trigger touch before update on public.social_links for each row execute function private.touch();

alter table public.site_about enable row level security;
alter table public.gallery_photos enable row level security;
alter table public.social_links enable row level security;
revoke all on public.site_about, public.gallery_photos, public.social_links from anon, authenticated;
grant all on public.site_about, public.gallery_photos, public.social_links to service_role;

grant select on public.site_about to authenticated;
grant update (lede, pillars) on public.site_about to authenticated;
create policy admin_read on public.site_about for select to authenticated using ((select private.is_admin()));
create policy admin_edit on public.site_about for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

grant select, insert, update, delete on public.gallery_photos, public.social_links to authenticated;
create policy admin_all on public.gallery_photos for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_all on public.social_links for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- The Links tab saves the whole list at once, so a half-finished save can't empty the footer.
-- Runs as the caller: row-level security still decides.
create function public.save_social_links(p_links jsonb) returns setof public.social_links
  language plpgsql security invoker set search_path = '' as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Only the admin can change the links.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 12 then
    raise exception 'Up to 12 links.' using errcode = '22023';
  end if;
  delete from public.social_links where id is not null;
  insert into public.social_links (label, url, sort)
    select btrim(e ->> 'label'), btrim(e ->> 'url'), (n - 1)::int
    from jsonb_array_elements(p_links) with ordinality as t(e, n);
  return query select * from public.social_links order by sort;
end $$;
revoke all on function public.save_social_links(jsonb) from public, anon;
grant execute on function public.save_social_links(jsonb) to authenticated;

-- What the homepage shows today.
insert into public.site_about (id, lede, pillars) values (true,
  'I write because silence is too heavy. Every song is an envelope carrying the things I was too proud, too scared, or too broken to say out loud. My music is a way to find you in the dark.',
  '[{"title": "The envelope", "line": "Melody is the paper, rhythm is the stamp."},
    {"title": "The vulnerability", "line": "Looking my ghosts in the eye, scars and all."},
    {"title": "The narrative", "line": "Every verse is a direct address. No generic stories."},
    {"title": "The connection", "line": "So your private storms are heard and sung back to you."}]');

insert into public.gallery_photos (bw_path, colour_path, alt, width, height, sort) values
  ('/Images/gallery/dsc1978-bw-960.webp', '/Images/gallery/dsc1978-960.webp', 'BOI ST#N seated side-on in a wooden chair, legs crossed, fist to his chin', 960, 1440, 0),
  ('/Images/gallery/dsc1983-bw-960.webp', '/Images/gallery/dsc1983-960.webp', 'BOI ST#N leaning back in a chair in a black vest and cross chain, looking straight at you', 960, 1440, 1),
  (null, '/Images/gallery/dsc2014-960.webp', 'Close-up of BOI ST#N resting his face on his forearm, eyes on the camera', 960, 1440, 2),
  ('/Images/gallery/dsc1969-bw-960.webp', '/Images/gallery/dsc1969-960.webp', 'BOI ST#N standing in black, head bowed, hands behind his back', 960, 1440, 3),
  ('/Images/gallery/dsc2021-bw-960.webp', '/Images/gallery/dsc2021-960.webp', 'BOI ST#N in side profile, arms resting on his knees, in warm light', 960, 1344, 4),
  ('/Images/gallery/dsc1997-bw-960.webp', '/Images/gallery/dsc1997-960.webp', 'BOI ST#N leaning back in a chair, one hand covering his face', 960, 1440, 5),
  ('/Images/gallery/dsc2024-bw-960.webp', '/Images/gallery/dsc2024-960.webp', 'BOI ST#N crouched on a black plinth in a white vest, looking into the lens', 960, 1440, 6),
  ('/Images/gallery/dsc1964-bw-960.webp', '/Images/gallery/dsc1964-960.webp', 'BOI ST#N in glasses and a black vest, looking to his left', 960, 1440, 7),
  ('/Images/gallery/dsc1982-bw-960.webp', '/Images/gallery/dsc1982-960.webp', 'BOI ST#N slumped in a chair, looking down', 960, 1440, 8),
  ('/Images/gallery/dsc1968-bw-960.webp', '/Images/gallery/dsc1968-960.webp', 'BOI ST#N standing with a hand over his face, looking up', 960, 1440, 9),
  ('/Images/gallery/dsc2004-960.webp', null, 'BOI ST#N sitting on the floor against a chair, barefoot', 960, 1344, 10);

insert into public.social_links (label, url, sort) values
  ('Instagram', 'https://www.instagram.com/lettersfromboistn', 0),
  ('TikTok', 'https://www.tiktok.com/@lettersfromboistn', 1),
  ('X', 'https://x.com/letterfroboistn', 2),
  ('YouTube', 'https://www.youtube.com/@lettersfromboistn', 3),
  ('Linktree', 'https://linktr.ee/lettersfromboi_stn', 4);
