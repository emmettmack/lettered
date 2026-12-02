-- The door is shut. Until `members_open` is 'true', nobody counts as a member, whatever rows exist.
-- That means no deck, no matching, no messages, no member photos: the database refuses, not just the app.
-- Membership rows (roster, codes, Apple) keep accumulating underneath. Opening the door is one line:
--   update accountant_settings set value = 'true' where key = 'members_open';
insert into accountant_settings values ('members_open', 'false') on conflict (key) do nothing;

create or replace function is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select value = 'true' from accountant_settings where key = 'members_open'), false)
     and exists (
       select 1 from memberships m
       where m.user_id = auth.uid() and (m.active_until is null or m.active_until > now())
     );
$$;
