-- App Store review readiness.
--   * 18+ is enforced here, not only in the app.
--   * One call reports and blocks. Three people reporting the same member pauses them until a human looks.
--   * open_reports is the moderation queue. Reports are answered within 24 hours.

create or replace function submit_application(
  p_name text, p_birthdate date, p_categories text[], p_song text, p_answer text, p_vouch text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_birthdate is null or p_birthdate < date '1900-01-01' or p_birthdate > (current_date - interval '18 years')::date then
    raise exception 'must be 18 or older';
  end if;
  insert into profiles (id, name, birthdate, sports, song, what)
  values (auth.uid(), trim(p_name), p_birthdate, p_categories, trim(p_song), array_to_string(p_categories, ', '))
  on conflict (id) do update set name = excluded.name, sports = excluded.sports, song = excluded.song, what = excluded.what;
  insert into applications (user_id, categories, song, answer, vouch_name)
  values (auth.uid(), p_categories, trim(p_song), nullif(trim(coalesce(p_answer, '')), ''), nullif(trim(coalesce(p_vouch, '')), ''))
  on conflict (user_id) do nothing;
end $$;

alter table reports add column if not exists status text not null default 'open' check (status in ('open', 'actioned', 'dismissed'));
alter table reports add column if not exists context text;
alter table reports add column if not exists resolved_at timestamptz;
create index if not exists reports_open_idx on reports (created_at) where status = 'open';

create or replace function report_user(p_target uuid, p_reason text, p_context text default 'profile')
returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or not is_member() then raise exception 'not allowed'; end if;
  if p_target = auth.uid() then return; end if;
  insert into reports (reporter, target, reason, context)
  values (auth.uid(), p_target, left(coalesce(p_reason, ''), 200), left(coalesce(p_context, 'profile'), 20));
  insert into blocks (blocker, blocked) values (auth.uid(), p_target) on conflict do nothing;
  select count(distinct reporter) into n from reports where target = p_target and status = 'open';
  if n >= 3 then update profiles set paused = true where id = p_target; end if;
end $$;
revoke execute on function report_user(uuid, text, text) from public, anon;
grant execute on function report_user(uuid, text, text) to authenticated;
revoke insert on reports from authenticated;

-- The queue. Not readable by the app. Open it in the Supabase SQL editor: select * from open_reports;
create or replace view open_reports as
  select r.id, r.created_at, now() - r.created_at as open_for, r.reason, r.context,
         r.reporter, r.target, p.name as target_name
  from reports r join profiles p on p.id = r.target
  where r.status = 'open'
  order by r.created_at;
revoke all on open_reports from anon, authenticated;
