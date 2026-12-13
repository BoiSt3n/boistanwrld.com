-- Mailings: letters sent to the list from /admin.
-- The admin writes drafts directly (row-level security); only the server (secret key) sends,
-- changes status and records who got what.
create table public.mailings (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (length(btrim(subject)) between 1 and 150),
  body text not null check (length(btrim(body)) between 1 and 20000),
  button_label text check (length(button_label) <= 40),
  button_url text check (button_url ~ '^https://[^\s<>"]+$' and length(button_url) <= 500),
  audience text not null default 'all' check (audience in ('all', 'letters', 'music', 'shows', 'general')),
  status text not null default 'draft' check (status in ('draft', 'sending', 'paused', 'sent')),
  total int,
  sent_count int not null default 0,
  last_error text check (length(last_error) <= 300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  check ((button_label is null) = (button_url is null))
);

-- One row per person per mailing: nobody gets the same mailing twice.
create table public.mailing_sends (
  mailing_id uuid not null references public.mailings(id) on delete cascade,
  subscriber_id uuid not null references public.subscribers(id) on delete cascade,
  email_id text check (length(email_id) <= 100),
  sent_at timestamptz not null default now(),
  primary key (mailing_id, subscriber_id)
);

create function private.touch_mailing() returns trigger
  language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch_mailing before update on public.mailings
  for each row execute function private.touch_mailing();

-- Who still needs this mailing: confirmed, opted in to its audience, not sent yet.
create function public.mailing_recipients(p_mailing uuid, p_limit int)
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
    and not exists (select 1 from public.mailing_sends x where x.mailing_id = m.id and x.subscriber_id = s.id)
  order by s.confirmed_at nulls last, s.id
  limit p_limit
$$;
revoke all on function public.mailing_recipients(uuid, int) from public, anon, authenticated;
grant execute on function public.mailing_recipients(uuid, int) to service_role;

-- Marks a mailing as sending, unless it is already going (or finished). Returns it when claimed.
create function public.claim_mailing(p_mailing uuid)
  returns setof public.mailings
  language sql volatile set search_path = '' as $$
  update public.mailings set
    status = 'sending',
    last_error = null,
    started_at = coalesce(started_at, now())
  where id = p_mailing
    and (status in ('draft', 'paused') or (status = 'sending' and updated_at < now() - interval '10 minutes'))
  returning *
$$;
revoke all on function public.claim_mailing(uuid) from public, anon, authenticated;
grant execute on function public.claim_mailing(uuid) to service_role;

alter table public.mailings enable row level security;
alter table public.mailing_sends enable row level security;
revoke all on public.mailings, public.mailing_sends from anon, authenticated;
grant select, insert, update, delete on public.mailings to authenticated;
grant select on public.mailing_sends to authenticated;
grant all on public.mailings, public.mailing_sends to service_role;

-- Admins see everything, but can only write or delete drafts. Sending is the server's job.
create policy admin_read on public.mailings for select to authenticated using ((select private.is_admin()));
create policy admin_draft_insert on public.mailings for insert to authenticated
  with check ((select private.is_admin()) and status = 'draft' and sent_count = 0 and total is null);
create policy admin_draft_update on public.mailings for update to authenticated
  using ((select private.is_admin()) and status = 'draft')
  with check ((select private.is_admin()) and status = 'draft' and sent_count = 0 and total is null);
create policy admin_draft_delete on public.mailings for delete to authenticated
  using ((select private.is_admin()) and status = 'draft');
create policy admin_read on public.mailing_sends for select to authenticated using ((select private.is_admin()));
