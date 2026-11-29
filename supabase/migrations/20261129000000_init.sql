-- Lettered. Schema, access rules and the few functions the app needs.
-- Principles:
--   * Clients never read other people's rows directly. They call functions that return safe columns.
--   * A rejected applicant is never told. The status column is not readable by clients.
--   * Nothing exposes join dates, member counts or who is a member.

create extension if not exists btree_gist;
create extension if not exists pgcrypto;

-- ---------- enums ----------
create type mode as enum ('date', 'friends');
create type door as enum ('roster', 'applicant');
create type app_status as enum ('received', 'accepted', 'rejected');

-- ---------- profiles ----------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  birthdate date not null check (birthdate <= (current_date - interval '18 years')),
  sports text[] not null default '{}',
  school text,
  what text not null default '',            -- "Track, USC"
  note text not null default '' check (char_length(note) <= 140),
  song text not null default '',
  door door not null default 'applicant',
  home_city text not null default 'Los Angeles, CA',
  home_lat numeric(4,1) not null default 34.1,   -- city level only
  home_lng numeric(5,1) not null default -118.2,
  hide_from_school boolean not null default false,
  paused boolean not null default false,
  vouches_left int not null default 2 check (vouches_left >= 0),
  noticed_privacy boolean not null default false,
  strikes int not null default 0,
  created_at timestamptz not null default now()
);

create table photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  path text not null,                         -- storage object path: <uid>/<file>
  position int not null check (position between 0 and 5),
  unique (user_id, position)
);

-- ---------- applications ----------
create table applications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  categories text[] not null,
  song text not null,
  vouched_by uuid references profiles(id),
  answer text check (char_length(answer) <= 400),
  status app_status not null default 'received',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- ---------- membership and codes ----------
create table memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  source text not null check (source in ('card', 'code', 'roster')),
  active_until timestamptz,                   -- null = no end (code / roster)
  provider_ref text,
  updated_at timestamptz not null default now()
);

create table codes (
  code_hash text primary key,                 -- sha256 of the code, never the code
  note text,                                  -- who it was for
  uses_left int not null default 1,
  created_at timestamptz not null default now()
);

create table code_attempts (
  user_id uuid not null,
  at timestamptz not null default now()
);

-- ---------- places ----------
create table trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  place text not null,
  lat numeric(4,1) not null,
  lng numeric(5,1) not null,
  start_on date not null,
  end_on date not null,
  reason text not null default '',
  check (end_on >= start_on),
  check (end_on - start_on < 14),
  exclude using gist (user_id with =, daterange(start_on, end_on, '[]') with &&)
);

-- ---------- decisions, matches, messages ----------
create table decisions (
  user_id uuid not null references profiles(id) on delete cascade,
  target_id uuid not null references profiles(id) on delete cascade,
  mode mode not null,
  yes boolean not null,
  day date not null default current_date,
  primary key (user_id, target_id, mode),
  check (user_id <> target_id)
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references profiles(id) on delete cascade,
  b uuid not null references profiles(id) on delete cascade,
  mode mode not null,
  created_at timestamptz not null default now(),
  check (a < b),
  unique (a, b, mode)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches(id) on delete cascade,
  sender uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on messages (match_id, created_at);

-- ---------- safety (App Store requires report and block) ----------
create table blocks (
  blocker uuid not null references profiles(id) on delete cascade,
  blocked uuid not null references profiles(id) on delete cascade,
  primary key (blocker, blocked)
);

create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references profiles(id) on delete cascade,
  target uuid not null references profiles(id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now()
);

create table screenshot_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  at timestamptz not null default now()
);

-- ---------- helpers ----------
create function is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and (m.active_until is null or m.active_until > now())
  );
$$;

create function effective_city(uid uuid) returns table (lat numeric, lng numeric)
language sql stable security definer set search_path = public as $$
  select coalesce(t.lat, p.home_lat), coalesce(t.lng, p.home_lng)
  from profiles p
  left join trips t on t.user_id = p.id and current_date between t.start_on and t.end_on
  where p.id = uid;
$$;

-- ---------- row level security ----------
alter table profiles enable row level security;
alter table photos enable row level security;
alter table applications enable row level security;
alter table memberships enable row level security;
alter table codes enable row level security;
alter table code_attempts enable row level security;
alter table trips enable row level security;
alter table decisions enable row level security;
alter table matches enable row level security;
alter table messages enable row level security;
alter table blocks enable row level security;
alter table reports enable row level security;
alter table screenshot_events enable row level security;

-- profiles: you see and edit only yourself. Others come through discover_deck / my_matches.
create policy profiles_self_select on profiles for select using (id = auth.uid());
create policy profiles_self_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());
-- door, strikes and vouches are not client-writable
revoke update on profiles from authenticated;
grant update (name, sports, school, what, note, song, home_city, home_lat, home_lng, hide_from_school, paused, noticed_privacy) on profiles to authenticated;

create policy photos_self on photos for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- applications: no direct reads. Insert only, own row. Use my_application_state().
revoke select, update, delete on applications from authenticated;
create policy applications_insert on applications for insert with check (user_id = auth.uid() and status = 'received');

create policy memberships_self on memberships for select using (user_id = auth.uid());
-- codes, code_attempts: no client policies at all. Functions only.

create policy trips_self on trips for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy decisions_self on decisions for insert with check (user_id = auth.uid() and is_member());
create policy matches_party on matches for select using (auth.uid() in (a, b));
create policy messages_read on messages for select using (exists (select 1 from matches m where m.id = match_id and auth.uid() in (m.a, m.b)));
create policy messages_send on messages for insert with check (
  sender = auth.uid() and is_member() and
  exists (select 1 from matches m where m.id = match_id and auth.uid() in (m.a, m.b))
  and not exists (
    select 1 from matches m join blocks b
      on (b.blocker = m.a and b.blocked = m.b) or (b.blocker = m.b and b.blocked = m.a)
    where m.id = match_id)
);
create policy blocks_self on blocks for all using (blocker = auth.uid()) with check (blocker = auth.uid());
create policy reports_insert on reports for insert with check (reporter = auth.uid());
create policy screenshots_insert on screenshot_events for insert with check (user_id = auth.uid());

-- ---------- match on mutual yes ----------
create function on_decision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.yes and exists (
    select 1 from decisions d where d.user_id = new.target_id and d.target_id = new.user_id and d.mode = new.mode and d.yes
  ) then
    insert into matches (a, b, mode)
    values (least(new.user_id, new.target_id), greatest(new.user_id, new.target_id), new.mode)
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger decisions_match after insert on decisions for each row execute function on_decision();

-- ---------- application state: the only thing an applicant can learn ----------
-- 'none', 'received' or 'accepted'. A rejection reads as 'received', forever.
create function my_application_state() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select case status when 'accepted' then 'accepted' else 'received' end from applications where user_id = auth.uid()),
    'none');
$$;

-- ---------- redeem a personal code ----------
create function redeem_code(input text) returns boolean
language plpgsql security definer set search_path = public as $$
declare h text := encode(digest(lower(trim(input)), 'sha256'), 'hex');
begin
  if auth.uid() is null then return false; end if;
  -- five tries an hour, so codes can't be guessed
  if (select count(*) from code_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 5 then
    return false;
  end if;
  insert into code_attempts (user_id) values (auth.uid());
  update codes set uses_left = uses_left - 1 where code_hash = h and uses_left > 0;
  if not found then return false; end if;
  insert into memberships (user_id, source) values (auth.uid(), 'code')
  on conflict (user_id) do update set source = 'code', active_until = null, updated_at = now();
  return true;
end $$;

-- ---------- the daily deck ----------
-- Ten people, in your place, in this mode. Safe columns only. No ages in dates, no join dates.
create function discover_deck(m mode, lim int default 10)
returns table (id uuid, name text, age int, what text, note text, song text, photo_paths text[])
language plpgsql stable security definer set search_path = public as $$
declare me profiles; mylat numeric; mylng numeric;
begin
  if not is_member() then return; end if;
  select * into me from profiles where profiles.id = auth.uid();
  if me.paused then return; end if;
  select lat, lng into mylat, mylng from effective_city(auth.uid());

  return query
  select p.id, p.name, extract(year from age(p.birthdate))::int, p.what, p.note, p.song,
         coalesce((select array_agg(ph.path order by ph.position) from photos ph where ph.user_id = p.id), '{}')
  from profiles p
  join memberships mem on mem.user_id = p.id and (mem.active_until is null or mem.active_until > now())
  cross join lateral effective_city(p.id) c
  where p.id <> auth.uid()
    and not p.paused
    and abs(c.lat - mylat) < 0.6 and abs(c.lng - mylng) < 0.6           -- same metro
    and not exists (select 1 from decisions d where d.user_id = auth.uid() and d.target_id = p.id and d.mode = m)
    and not exists (select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = p.id) or (b.blocker = p.id and b.blocked = auth.uid()))
    and not (coalesce(me.hide_from_school, false) and me.school is not null and p.school = me.school)
    and not (p.hide_from_school and p.school is not null and p.school = me.school)
  order by (p.door = 'roster') desc, md5(p.id::text || current_date::text)   -- stable daily shuffle, Roster first
  limit lim;
end $$;

-- ---------- matches with the other person's safe profile ----------
create function my_matches() returns table (match_id uuid, mode mode, other_id uuid, name text, what text, last_body text, last_at timestamptz, unread int)
language sql stable security definer set search_path = public as $$
  select m.id, m.mode, o.id, o.name, o.what,
         (select body from messages x where x.match_id = m.id order by created_at desc limit 1),
         (select created_at from messages x where x.match_id = m.id order by created_at desc limit 1),
         (select count(*)::int from messages x where x.match_id = m.id and x.sender <> auth.uid() and x.read_at is null)
  from matches m
  join profiles o on o.id = case when m.a = auth.uid() then m.b else m.a end
  where auth.uid() in (m.a, m.b)
  order by 6 desc nulls last;
$$;

create function mark_read(mid uuid) returns void
language sql security definer set search_path = public as $$
  update messages set read_at = now()
  where match_id = mid and sender <> auth.uid() and read_at is null
    and exists (select 1 from matches m where m.id = mid and auth.uid() in (m.a, m.b));
$$;

-- ---------- screenshot strikes: first is a warning, second removes ----------
create function log_screenshot() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into screenshot_events (user_id) values (auth.uid());
  update profiles set strikes = strikes + 1 where id = auth.uid() returning strikes into n;
  if n >= 2 then update profiles set paused = true where id = auth.uid(); end if;
  return n;
end $$;

-- ---------- delete my account (App Store requires it in-app) ----------
create function delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  delete from auth.users where id = auth.uid();
end $$;

-- ---------- storage: private photo bucket ----------
insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict do nothing;
create policy photos_owner_write on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy photos_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
-- members may view photos (clients ask for short-lived signed URLs)
create policy photos_members_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and is_member());

-- ---------- realtime for chat ----------
alter publication supabase_realtime add table messages;
alter publication supabase_realtime add table matches;
