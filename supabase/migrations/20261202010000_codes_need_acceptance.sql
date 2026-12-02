-- No one is let in until the committee accepts them, code or not.
-- A valid code now only works for someone whose application is accepted. Codes stay in the table for later.
-- NOT YET APPLIED to the live project: run it with the other migrations.
create or replace function redeem_code(input text) returns boolean
language plpgsql security definer set search_path = public as $$
declare h text := encode(digest(lower(trim(input)), 'sha256'), 'hex');
begin
  if auth.uid() is null then return false; end if;
  if not exists (select 1 from applications where user_id = auth.uid() and status = 'accepted') then return false; end if;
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
