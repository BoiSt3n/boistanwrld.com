-- Sign-ups nobody confirms (a typo, or an address someone else typed) aren't fans: after 7 days
-- they're deleted, and /admin can remove one sooner. The 7 days count from the latest sign-up
-- (consent_at), so signing up again gives a fresh week.
--
-- Someone who unsubscribed and was then signed up again (by themselves or by someone typing their
-- address) keeps their unsubscribe date while pending. If that sign-up isn't confirmed, they go back
-- to unsubscribed rather than being deleted, so the privacy page stays true: "we keep it marked as
-- unsubscribed". Confirmed and unsubscribed rows are never deleted here.

create function private.tidy_signups() returns void
  language sql set search_path = '' as $$
  update public.subscribers set status = 'unsubscribed'
    where status = 'pending' and unsubscribed_at is not null and consent_at < now() - interval '7 days';
  delete from public.subscribers
    where status = 'pending' and unsubscribed_at is null and consent_at < now() - interval '7 days';
$$;
revoke all on function private.tidy_signups() from public, anon, authenticated;

-- A daily job inside the database, like delete-old-site-events (0004).
select cron.schedule('tidy-unconfirmed-signups', '23 3 * * *', $$select private.tidy_signups()$$);

-- /admin: remove a sign-up that's still waiting to confirm, and only those. A confirmed fan, an
-- unsubscribe record, or a former fan waiting to confirm again can't be deleted from the browser.
grant delete on public.subscribers to authenticated;
create policy admin_remove_unconfirmed on public.subscribers for delete to authenticated
  using ((select private.is_admin()) and status = 'pending' and unsubscribed_at is null);
