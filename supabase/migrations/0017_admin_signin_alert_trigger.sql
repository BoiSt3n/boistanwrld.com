-- Admin sign-in alert, sent by the database instead of the browser (audit M-1).
-- When an admin account's password sign-in creates a session, the database calls
-- /api/admin/session-alert, which emails the official inbox. The browser can no longer skip it.
--
-- Safe to apply before it is switched on: it does nothing until BOTH Vault secrets exist
--   signin_alert_url     e.g. https://boistanwrld.com/api/admin/session-alert
--   signin_alert_secret  the same value as SIGNIN_HOOK_SECRET in Vercel (24+ characters)
-- and it never blocks or fails a sign-in (any error is swallowed).

create extension if not exists pg_net with schema extensions;

create or replace function private.notify_admin_signin() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.admins where user_id = new.user_id) then return new; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'signin_alert_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'signin_alert_secret';
  if v_url is null or v_secret is null then return new; end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Hook-Secret', v_secret),
    body := jsonb_build_object('user_id', new.user_id, 'session_id', new.id, 'ip', host(new.ip), 'user_agent', new.user_agent),
    timeout_milliseconds := 3000
  );
  return new;
exception when others then
  return new; -- an alert problem must never stop a sign-in
end $$;
revoke all on function private.notify_admin_signin() from public, anon, authenticated;

drop trigger if exists admin_signin_alert on auth.sessions;
create trigger admin_signin_alert after insert on auth.sessions
  for each row execute function private.notify_admin_signin();
