-- Last name, phone and Instagram on the application. Private: other members only ever see the first name.
alter table profiles add column if not exists last_name text;
alter table profiles add column if not exists phone text;
alter table profiles add column if not exists phone_verified boolean not null default false;
alter table profiles add column if not exists instagram text;

drop function if exists submit_application(text, date, text[], text, text, text);
create function submit_application(
  p_name text, p_birthdate date, p_categories text[], p_song text, p_answer text, p_vouch text default null,
  p_last_name text default null, p_phone text default null, p_instagram text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_birthdate is null or p_birthdate < date '1900-01-01' or p_birthdate > (current_date - interval '18 years')::date then
    raise exception 'must be 18 or older';
  end if;
  insert into profiles (id, name, last_name, phone, instagram, birthdate, sports, song, what)
  values (auth.uid(), trim(p_name), nullif(trim(coalesce(p_last_name, '')), ''), nullif(trim(coalesce(p_phone, '')), ''),
          nullif(regexp_replace(trim(coalesce(p_instagram, '')), '^@', ''), ''), p_birthdate, p_categories, trim(p_song), array_to_string(p_categories, ', '))
  on conflict (id) do update set name = excluded.name, last_name = excluded.last_name, phone = excluded.phone,
    instagram = excluded.instagram, sports = excluded.sports, song = excluded.song, what = excluded.what;
  insert into applications (user_id, categories, song, answer, vouch_name)
  values (auth.uid(), p_categories, trim(p_song), nullif(trim(coalesce(p_answer, '')), ''), nullif(trim(coalesce(p_vouch, '')), ''))
  on conflict (user_id) do nothing;
end $$;
revoke execute on function submit_application(text, date, text[], text, text, text, text, text, text) from public, anon;
grant execute on function submit_application(text, date, text[], text, text, text, text, text, text) to authenticated;
