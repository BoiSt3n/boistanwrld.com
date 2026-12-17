-- Song pages keep their address (audit of 16 Dec 2026, M-5).
-- A song's page is /music/<slug>. The slug used to be worked out from the title on every visit, so
-- renaming a song in /admin changed its address and broke links Google already had. Now each song
-- keeps its slug: the site works it out from the title the first time the song is shown and stores
-- it here; renaming the song later doesn't change it.
--
-- Safe to apply before fix/audit-16-dec is merged: the live site doesn't read this column yet.

alter table public.releases
  add column slug text check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 90);
create unique index releases_slug on public.releases (slug);

-- Keep today's addresses (/music/duty-and-desire, /music/storm): same rule the site uses, oldest
-- song first, a later song with the same slug gets the start of its id added.
with base as (
  select id, created_at,
         left(trim(both '-' from regexp_replace(replace(lower(title), '&', ' and '), '[^a-z0-9]+', '-', 'g')), 80) as s
  from public.releases
), ranked as (
  select id, s, row_number() over (partition by s order by created_at, id) as n from base where s <> ''
)
update public.releases r
  set slug = case when ranked.n = 1 then ranked.s else ranked.s || '-' || left(r.id::text, 6) end
  from ranked where ranked.id = r.id;
