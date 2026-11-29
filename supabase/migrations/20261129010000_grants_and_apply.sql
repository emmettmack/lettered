-- Explicit grants (new Supabase projects don't grant tables to API roles by default),
-- plus the one function that creates a profile and an application together.

alter table applications add column if not exists vouch_name text;

-- Signing up creates the profile and the application in one step. Clients can't insert profiles directly.
create function submit_application(
  p_name text, p_birthdate date, p_categories text[], p_song text, p_answer text, p_vouch text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into profiles (id, name, birthdate, sports, song, what)
  values (auth.uid(), trim(p_name), p_birthdate, p_categories, trim(p_song), array_to_string(p_categories, ', '))
  on conflict (id) do update set name = excluded.name, sports = excluded.sports, song = excluded.song, what = excluded.what;
  insert into applications (user_id, categories, song, answer, vouch_name)
  values (auth.uid(), p_categories, trim(p_song), nullif(trim(coalesce(p_answer, '')), ''), nullif(trim(coalesce(p_vouch, '')), ''))
  on conflict (user_id) do nothing;
end $$;

-- Blocks are invisible to the person blocked, so the send rule must look them up as the system.
create function blocked_between(mid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from matches m join blocks b
      on (b.blocker = m.a and b.blocked = m.b) or (b.blocker = m.b and b.blocked = m.a)
    where m.id = mid);
$$;
drop policy messages_send on messages;
create policy messages_send on messages for insert with check (
  sender = auth.uid() and is_member()
  and exists (select 1 from matches m where m.id = match_id and auth.uid() in (m.a, m.b))
  and not blocked_between(match_id)
);

-- ---------- grants ----------
grant usage on schema public to authenticated;

grant select on profiles to authenticated;
grant select, insert, update, delete on photos to authenticated;
grant insert on applications to authenticated;
grant select on memberships to authenticated;
grant select, insert, update, delete on trips to authenticated;
grant insert on decisions to authenticated;
grant select on matches to authenticated;
grant select, insert on messages to authenticated;
grant select, insert, delete on blocks to authenticated;
grant insert on reports to authenticated;
grant insert on screenshot_events to authenticated;

-- Functions: signed-in users only. Anonymous callers get nothing.
revoke execute on all functions in schema public from public, anon;
grant execute on function
  is_member(), blocked_between(uuid), my_application_state(), redeem_code(text), discover_deck(mode, int), my_matches(),
  mark_read(uuid), log_screenshot(), delete_my_account(),
  submit_application(text, date, text[], text, text, text)
to authenticated;
