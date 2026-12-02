-- Paid membership from the App Store. A RevenueCat webhook (functions/revenuecat-webhook) calls
-- apply_store_event with the user and the date their paid period ends. The server decides, never the app.

alter table memberships drop constraint if exists memberships_source_check;
alter table memberships add constraint memberships_source_check check (source in ('card', 'code', 'roster', 'apple'));

-- Returns false when nothing changed: nobody with that id, someone the committee hasn't accepted,
-- or a roster or code member (those are never overwritten).
create or replace function apply_store_event(p_user uuid, p_until timestamptz, p_ref text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from auth.users where id = p_user) then return false; end if;
  if not exists (select 1 from applications where user_id = p_user and status = 'accepted')
     and not exists (select 1 from memberships where user_id = p_user) then
    return false;
  end if;
  insert into memberships (user_id, source, active_until, provider_ref)
  values (p_user, 'apple', p_until, p_ref)
  on conflict (user_id) do update
    set active_until = excluded.active_until, provider_ref = excluded.provider_ref, source = 'apple', updated_at = now()
    where memberships.source in ('apple', 'card');
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function apply_store_event(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function apply_store_event(uuid, timestamptz, text) to service_role;
