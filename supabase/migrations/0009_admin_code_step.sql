-- Admin access needs the authenticator code: the session must be "aal2".
-- APPLY ONLY AFTER the admin page with the code step is live and the code is set up.
-- It stops with an error if no admin has a working code yet.
--
-- Lost phone, in the Supabase SQL editor (put the admin's user id in both lines),
-- then change the password and set the code up again straight away:
--   delete from auth.mfa_factors where user_id = '<user id>';
--   delete from auth.sessions where user_id = '<user id>';
do $$ begin
  if not exists (select 1 from auth.mfa_factors f join public.admins a on a.user_id = f.user_id where f.status = 'verified') then
    raise exception 'No admin has set up an authenticator code yet. Do that in /admin first.';
  end if;
end $$;

create or replace function private.is_admin() returns boolean
  language sql stable security definer set search_path = '' as
$$ select coalesce((select auth.jwt()) ->> 'aal' = 'aal2', false)
     and exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
