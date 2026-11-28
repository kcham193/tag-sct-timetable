-- =============================================================================
--  University Students Class Timetable  -  Supabase database setup
-- =============================================================================
--  HOW TO USE
--    1. Open your Supabase project -> "SQL Editor" -> "New query".
--    2. Paste this WHOLE file and click "Run".
--    3. It is safe to run again later (for example after you edit it):
--       nothing is deleted and no rows are duplicated.
--
--  WHAT IT CREATES
--    * sessions         - one row per class (date, speaker, theme, ...)
--    * editors          - the allow-list of leaders who may edit
--    * session_history  - an automatic log of every change ("who changed what")
--    * security rules (Row Level Security) that decide who can read / write
--    * the Sundays from 2026-11-22 to 2027-12-26 as starting data
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

-- One row per class meeting.
create table if not exists public.sessions (
  id           uuid primary key default gen_random_uuid(),
  session_date date not null unique,              -- unique = no two rows on the same date
  start_time   time not null default '09:30',
  end_time     time not null default '10:30',
  speaker      text,                              -- who preaches / speaks
  theme        text,
  scripture    text,
  moderator    text,
  status       text not null default 'Pending'
               check (status in ('Pending', 'Confirmed', 'Done', 'Cancelled')),
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references auth.users (id) on delete set null
);

-- The allow-list: only people whose email is in this table can edit.
-- Add / remove people in the Supabase dashboard (Table Editor or SQL Editor).
create table if not exists public.editors (
  email    text primary key,
  name     text,
  added_at timestamptz not null default now()
);

-- The change log. Rows are written automatically by a trigger (see below);
-- nobody can write to it from the website.
create table if not exists public.session_history (
  id               bigint generated always as identity primary key,
  session_id       uuid not null,                 -- which session changed
  action           text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_row          jsonb,                         -- the row BEFORE the change (null for INSERT)
  new_row          jsonb,                         -- the row AFTER the change (null for DELETE)
  changed_by       uuid,                          -- the user's id (null = SQL editor / dashboard)
  changed_by_email text,
  changed_at       timestamptz not null default now()
);

create index if not exists session_history_changed_at_idx
  on public.session_history (changed_at desc);
create index if not exists session_history_session_idx
  on public.session_history (session_id, changed_at desc);


-- -----------------------------------------------------------------------------
-- 2. HELPER FUNCTION: is the logged-in person an editor?
-- -----------------------------------------------------------------------------
-- Reads the email of the logged-in user from their login token (the same value
-- as auth.email()) and looks it up in "editors". Upper/lower case is ignored.
-- "security definer" lets it read the editors table even though that table is
-- locked down; it only ever returns true or false.
-- The website also calls this (supabase.rpc('is_editor')) to decide whether to
-- show the editing tools.
create or replace function public.is_editor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.editors e
    where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;


-- -----------------------------------------------------------------------------
-- 3. TRIGGER: keep updated_at and updated_by current
-- -----------------------------------------------------------------------------
create or replace function public.set_session_updated_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();   -- null when the change comes from the SQL editor
  return new;
end;
$$;

drop trigger if exists sessions_set_updated_fields on public.sessions;
create trigger sessions_set_updated_fields
  before insert or update on public.sessions
  for each row execute function public.set_session_updated_fields();


-- -----------------------------------------------------------------------------
-- 4. TRIGGER: write every insert / update / delete into session_history
-- -----------------------------------------------------------------------------
-- "security definer" = this function may write to session_history even though
-- normal users cannot.
create or replace function public.log_session_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  who_id    uuid := auth.uid();
  who_email text := auth.jwt() ->> 'email';
begin
  if tg_op = 'INSERT' then
    insert into public.session_history (session_id, action, old_row, new_row, changed_by, changed_by_email)
    values (new.id, 'INSERT', null, to_jsonb(new), who_id, who_email);
    return new;

  elsif tg_op = 'UPDATE' then
    -- Skip "saves" where nothing real changed (only the timestamps moved).
    if (to_jsonb(old) - 'updated_at' - 'updated_by') = (to_jsonb(new) - 'updated_at' - 'updated_by') then
      return new;
    end if;
    insert into public.session_history (session_id, action, old_row, new_row, changed_by, changed_by_email)
    values (new.id, 'UPDATE', to_jsonb(old), to_jsonb(new), who_id, who_email);
    return new;

  else -- DELETE
    insert into public.session_history (session_id, action, old_row, new_row, changed_by, changed_by_email)
    values (old.id, 'DELETE', to_jsonb(old), null, who_id, who_email);
    return old;
  end if;
end;
$$;

drop trigger if exists sessions_log_change on public.sessions;
create trigger sessions_log_change
  after insert or update or delete on public.sessions
  for each row execute function public.log_session_change();


-- -----------------------------------------------------------------------------
-- 5. FUNCTION: rebuild the timetable as it was at a given moment
-- -----------------------------------------------------------------------------
-- For each session it takes the last logged change made on or before "as_of".
-- If that last change was a delete, the session did not exist at that time.
-- "security invoker" = the caller's own permissions apply, so only editors
-- (who can read session_history) get any rows back.
create or replace function public.timetable_as_of(as_of timestamptz)
returns setof public.sessions
language sql
stable
security invoker
set search_path = ''
as $$
  select s.*
  from (
    select distinct on (h.session_id) h.action, h.new_row
    from public.session_history h
    where h.changed_at <= as_of
    order by h.session_id, h.changed_at desc, h.id desc
  ) latest
  cross join lateral jsonb_populate_record(null::public.sessions, latest.new_row) s
  where latest.action <> 'DELETE'
  order by s.session_date;
$$;


-- -----------------------------------------------------------------------------
-- 6. PERMISSIONS (which database roles may even try to touch each table)
-- -----------------------------------------------------------------------------
-- "anon" = visitors who are not logged in; "authenticated" = logged-in users.
-- Row Level Security (next section) then decides exactly which rows.
revoke all on table public.sessions, public.editors, public.session_history from anon, authenticated;

grant usage on schema public to anon, authenticated;
grant select                 on public.sessions        to anon, authenticated;
grant insert, update, delete on public.sessions        to authenticated;
grant select                 on public.editors         to authenticated;
grant select                 on public.session_history to authenticated;

-- Functions: remove Supabase's automatic "everyone may run it" grant, then
-- allow only what the website needs. (Triggers still run their functions.)
revoke all on function public.is_editor()                   from public, anon, authenticated;
revoke all on function public.timetable_as_of(timestamptz)  from public, anon, authenticated;
revoke all on function public.log_session_change()          from public, anon, authenticated;
revoke all on function public.set_session_updated_fields()  from public, anon, authenticated;
grant execute on function public.is_editor()                  to anon, authenticated;
grant execute on function public.timetable_as_of(timestamptz) to authenticated;


-- -----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------
alter table public.sessions        enable row level security;
alter table public.editors         enable row level security;
alter table public.session_history enable row level security;

-- (Policies are dropped first so this file can be re-run safely.)
drop policy if exists "Public can view the timetable"     on public.sessions;
drop policy if exists "Editors can add sessions"          on public.sessions;
drop policy if exists "Editors can change sessions"       on public.sessions;
drop policy if exists "Editors can delete sessions"       on public.sessions;
drop policy if exists "Editors can view the editor list"  on public.editors;
drop policy if exists "Editors can view the history"      on public.session_history;

-- =============================================================================
-- >>> WHO CAN SEE THE TIMETABLE?  (the one policy to change) <<<
-- -----------------------------------------------------------------------------
-- RIGHT NOW: everyone, including visitors who are not logged in.
--
-- To make the timetable visible to LOGGED-IN USERS ONLY:
--   change   to anon, authenticated
--   into     to authenticated
--   and run this file again.
-- (Visitors who are not logged in will then see an empty timetable.)
-- =============================================================================
create policy "Public can view the timetable"
  on public.sessions
  for select
  to anon, authenticated
  using (true);
-- =============================================================================

-- Only editors may add, change or delete sessions.
create policy "Editors can add sessions"
  on public.sessions for insert
  to authenticated
  with check (public.is_editor());

create policy "Editors can change sessions"
  on public.sessions for update
  to authenticated
  using (public.is_editor())
  with check (public.is_editor());

create policy "Editors can delete sessions"
  on public.sessions for delete
  to authenticated
  using (public.is_editor());

-- The editor list: only editors can read it. There are deliberately NO insert/
-- update/delete policies, so it can only be changed from the Supabase dashboard.
create policy "Editors can view the editor list"
  on public.editors for select
  to authenticated
  using (public.is_editor());

-- The history: only editors can read it. No write policies: only the trigger
-- (which is "security definer") can add rows, and nobody can change them.
create policy "Editors can view the history"
  on public.session_history for select
  to authenticated
  using (public.is_editor());


-- -----------------------------------------------------------------------------
-- 8. STARTING DATA: every Sunday from 2026-11-22 to 2027-12-26
-- -----------------------------------------------------------------------------
-- "on conflict do nothing" = if a date already exists it is left untouched,
-- so running this again never overwrites your edits.

-- The first class, which has already happened.
insert into public.sessions (session_date, speaker, theme, status)
values ('2026-11-22', 'Mafyisi', 'Spiritual Leadership in Campus', 'Done')
on conflict (session_date) do nothing;

-- All the other Sundays: empty speaker/theme, status 'Pending'.
insert into public.sessions (session_date)
select d::date
from generate_series('2026-11-22'::date, '2027-12-26'::date, interval '7 days') as d
on conflict (session_date) do nothing;


-- -----------------------------------------------------------------------------
-- 9. YOUR EDITORS  (fill in, then run just these lines)
-- -----------------------------------------------------------------------------
-- Real email addresses are NOT kept in this file because the GitHub repository
-- is public. Instead, copy the lines below into a new SQL Editor query, remove
-- the "--" at the start, put in the real names and emails, and run it.
-- (Each person must ALSO have a login: Authentication -> Users -> Add user.)
--
-- insert into public.editors (email, name) values
--   ('first.leader@example.com',  'First Leader'),
--   ('second.leader@example.com', 'Second Leader')
-- on conflict (email) do nothing;
--
-- To remove someone:
-- delete from public.editors where email = 'first.leader@example.com';
