-- Fixes from the security audit of 15 Dec 2026. Nothing here removes data or changes what the site shows.

-- 1. The admin can move or rename a picture only within the media bucket's own folders
--    (inserts were already limited; updates weren't checked).
alter policy media_admin_update on storage.objects
  using (bucket_id = 'media' and (select private.is_admin()))
  with check (bucket_id = 'media' and (select private.is_admin())
    and (storage.foldername(name))[1] in ('releases', 'videos', 'shows', 'press', 'gallery'));

-- 2. Trigger helpers run by themselves; nobody needs to call them. (Postgres checks this right when a
--    trigger is created, not each time it fires, so the triggers keep working.)
revoke execute on function private.letter_defaults(), private.log_letter(), private.touch(), private.touch_mailing()
  from public, anon, authenticated;

-- 3. rate_hit clears old rows on every call: index the column it scans. Mailing lookups by subscriber too.
create index if not exists rate_limits_window_start on public.rate_limits (window_start);
create index if not exists mailing_sends_subscriber on public.mailing_sends (subscriber_id);

-- 4. Count a mailing's recipients in the database instead of loading every address to count them
--    (the API also caps a response at 1,000 rows, which made the count wrong past 1,000 subscribers).
create function public.mailing_recipient_count(p_mailing uuid) returns int
  language sql stable set search_path = '' as
  $$ select count(*)::int from public.mailing_recipients(p_mailing, 2147483647) $$;
revoke all on function public.mailing_recipient_count(uuid) from public, anon, authenticated;
grant execute on function public.mailing_recipient_count(uuid) to service_role;
