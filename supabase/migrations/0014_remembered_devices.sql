-- Remembered devices for /admin, kept on the server (audit of 16 Dec 2026, H-1).
--
-- Before: Sign out on a remembered phone only hid the admin. The signed-in session (with its code
-- already passed) stayed alive in the browser, so anyone with that browser could use it.
-- After: Sign out really ends the session on Supabase. A phone or computer that has passed the code
-- gets its own random device key, kept on that device; only a hash of it is stored here. A new
-- session counts as admin without the code when it signs in with the password AND shows that key,
-- for up to 14 days after the device was last used. New device, or 14 days away: code again.
--
-- Safe to apply before the new admin page is live: the old page keeps working (sessions that
-- passed the code are still admin, exactly as before). Apply it BEFORE merging fix/audit-16-dec,
-- because the new admin page calls the functions below.

create table private.admin_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);
create index admin_devices_user on private.admin_devices (user_id);

-- Sessions that were let in by a device key instead of the code.
create table private.admin_trusted_sessions (
  session_id uuid primary key,
  device_id uuid not null references private.admin_devices (id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now()
);
create index admin_trusted_sessions_device on private.admin_trusted_sessions (device_id);

alter table private.admin_devices enable row level security;
alter table private.admin_trusted_sessions enable row level security;
revoke all on private.admin_devices, private.admin_trusted_sessions from public, anon, authenticated;

-- 64 hex characters in, its SHA-256 out. The key is 32 random bytes, so a plain hash is enough.
create function private.device_hash(p_key text) returns text
  language sql immutable set search_path = '' as
  $$ select encode(extensions.digest(p_key, 'sha256'), 'hex') $$;
revoke all on function private.device_hash(text) from public, anon, authenticated;

-- Admin = in the admins list AND (passed the code in this session OR this session was let in by a
-- device key that has been used in the last 14 days).
create or replace function private.is_admin() returns boolean
  language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = (select auth.uid()))
     and (
       coalesce((select auth.jwt()) ->> 'aal' = 'aal2', false)
       or exists (
         select 1
         from private.admin_trusted_sessions t
         join private.admin_devices d on d.id = t.device_id
         where t.session_id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
           and t.user_id = (select auth.uid())
           and d.user_id = (select auth.uid())
           and d.last_used_at > now() - interval '14 days'
       )
     ) $$;

-- Called right after the code is passed: gives this device a key. Returns the key once; only its
-- hash is kept. Also clears this account's devices that have gone quiet, and keeps at most 10.
create function public.admin_remember_device() returns text
  language plpgsql volatile security definer set search_path = '' as
$$
declare
  v_user uuid := (select auth.uid());
  v_key text;
begin
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2'
     or not exists (select 1 from public.admins where user_id = v_user) then
    raise exception 'The code must be passed first' using errcode = '42501';
  end if;
  v_key := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.admin_devices (user_id, key_hash) values (v_user, private.device_hash(v_key));

  delete from private.admin_devices where user_id = v_user and last_used_at < now() - interval '14 days';
  delete from private.admin_devices where id in (
    select id from private.admin_devices where user_id = v_user order by last_used_at desc offset 10
  );
  -- Sessions that have ended (signed out, forgotten, expired) no longer need their row.
  delete from private.admin_trusted_sessions t
    where t.user_id = v_user and not exists (select 1 from auth.sessions s where s.id = t.session_id);
  return v_key;
end
$$;

-- Called after signing in with the password, and about once an hour while the admin is open:
-- if the key belongs to this account and was used in the last 14 days, this session is let in
-- (no code needed) and the device's "last used" moves to now. False otherwise.
create function public.admin_trust_session(p_key text) returns boolean
  language plpgsql volatile security definer set search_path = '' as
$$
declare
  v_user uuid := (select auth.uid());
  v_session uuid;
  v_device uuid;
begin
  if v_user is null or p_key is null or p_key !~ '^[0-9a-f]{64}$' then return false; end if;
  if not exists (select 1 from public.admins where user_id = v_user) then return false; end if;

  update private.admin_devices set last_used_at = now()
    where key_hash = private.device_hash(p_key)
      and user_id = v_user
      and last_used_at > now() - interval '14 days'
    returning id into v_device;
  if v_device is null then return false; end if;

  v_session := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
  if v_session is not null and coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    insert into private.admin_trusted_sessions (session_id, device_id, user_id)
      values (v_session, v_device, v_user)
      on conflict (session_id) do nothing;
  end if;
  return true;
end
$$;

-- "Forget this device": this device's key stops working.
create function public.admin_forget_device(p_key text) returns void
  language sql volatile security definer set search_path = '' as
$$ delete from private.admin_devices
     where user_id = (select auth.uid()) and p_key ~ '^[0-9a-f]{64}$' and key_hash = private.device_hash(p_key) $$;

-- "Forget all devices": every device key of this account stops working.
create function public.admin_forget_devices() returns void
  language sql volatile security definer set search_path = '' as
$$ delete from private.admin_devices where user_id = (select auth.uid()) $$;

-- Lets the admin page (and the mailing function) ask "may this session act as admin?" with the
-- same rule the database uses everywhere else.
create function public.am_admin() returns boolean
  language sql stable security definer set search_path = '' as
$$ select private.is_admin() $$;

revoke all on function public.admin_remember_device(), public.admin_trust_session(text),
  public.admin_forget_device(text), public.admin_forget_devices(), public.am_admin()
  from public, anon;
grant execute on function public.admin_remember_device(), public.admin_trust_session(text),
  public.admin_forget_device(text), public.admin_forget_devices(), public.am_admin()
  to authenticated;
