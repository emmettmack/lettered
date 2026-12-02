-- The Accountant: lettered's own subscription billing, no third party.
--
-- Apple tells us what happened (App Store Server Notifications, verified in the edge function).
-- The database keeps the books. Every change lands in `subscriptions`, and `recompute_membership`
-- turns the books into the one thing the app reads: `memberships.active_until`.
-- Eight checkers (one per worry) run every 30 minutes, fix what is safe, and flag the rest.
--
-- Nothing here is callable from the app. Only the edge functions (service role) can reach it.
-- Design rule: when anything is unclear, access ends at the date Apple last promised. It never extends on a guess.

drop function if exists apply_store_event(uuid, timestamptz, text);

-- memberships can now come from Apple
alter table memberships drop constraint if exists memberships_source_check;
alter table memberships add constraint memberships_source_check check (source in ('card', 'code', 'roster', 'apple'));

-- ---------- settings ----------
create table accountant_settings (key text primary key, value text not null);
insert into accountant_settings values
  ('allow_sandbox', 'true'),           -- set to 'false' at launch. Sandbox purchases must not grant real membership.
  ('product_ids', 'lettered_monthly'), -- comma separated. Purchases of anything else are refused.
  ('retry_days', '60');                -- how long a failing payment is retried before we call it over

-- ---------- the books ----------
create type sub_status as enum ('active', 'grace', 'retry', 'expired', 'refunded', 'revoked');

create table subscriptions (
  original_transaction_id text primary key,          -- Apple's id for the whole subscription, across renewals
  user_id uuid references auth.users(id) on delete set null,
  product_id text not null,
  environment text not null check (environment in ('Production', 'Sandbox')),
  status sub_status not null default 'active',
  expires_at timestamptz not null,                   -- the date Apple last said it is paid through
  grace_until timestamptz,                           -- while a payment is failing but access continues
  auto_renew boolean not null default true,
  claimed_at timestamptz,                            -- when the app proved this purchase belongs to user_id
  last_event_at timestamptz,                         -- signed date of the newest notification applied
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index subscriptions_user_idx on subscriptions (user_id);

create table store_events (                          -- every notification Apple sends. The uuid makes retries harmless.
  notification_uuid text primary key,
  type text not null,
  subtype text,
  original_transaction_id text,
  environment text,
  signed_at timestamptz,
  received_at timestamptz not null default now(),
  outcome text not null default 'pending' check (outcome in ('pending', 'applied', 'ignored', 'stale', 'error')),
  detail text
);
create index store_events_received_idx on store_events (received_at);

create table accountant_findings (
  id bigserial primary key,
  checker text not null,
  severity text not null check (severity in ('info', 'warn', 'high')),
  key text not null,                                 -- one open finding per problem
  user_id uuid,
  original_transaction_id text,
  message text not null,
  auto_fixed boolean not null default false,
  opened_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index accountant_findings_open_idx on accountant_findings (checker, key) where resolved_at is null;

create table accountant_runs (
  id bigserial primary key,
  ran_at timestamptz not null default now(),
  results jsonb not null,
  open_high int not null default 0
);

alter table accountant_settings enable row level security;
alter table subscriptions enable row level security;
alter table store_events enable row level security;
alter table accountant_findings enable row level security;
alter table accountant_runs enable row level security;
-- no policies: the app can never read or write any of this.

-- ---------- rules ----------
-- How long a subscription grants access.
create function sub_entitled_until(s subscriptions) returns timestamptz
language sql stable as $$
  select case s.status
    when 'active'  then s.expires_at
    when 'grace'   then greatest(s.expires_at, coalesce(s.grace_until, s.expires_at))
    when 'retry'   then s.expires_at                -- payment failing, no grace: access ends where it already ended
    when 'expired' then s.expires_at
    else null                                       -- refunded or revoked: no access
  end
$$;

-- Turns the books into membership for one person. Roster and code members are never touched.
create function recompute_membership(p_user uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  until timestamptz; cur memberships; allow boolean;
begin
  select value = 'true' into allow from accountant_settings where key = 'allow_sandbox';
  select max(sub_entitled_until(s)) into until
    from subscriptions s
    where s.user_id = p_user and (s.environment = 'Production' or coalesce(allow, false));

  select * into cur from memberships where user_id = p_user;
  if found and cur.source not in ('apple', 'card') then return false; end if;

  if not found then
    if until is null or until <= now() then return false; end if;
    -- only people the committee accepted can become members by paying
    if not exists (select 1 from applications where user_id = p_user and status = 'accepted') then return false; end if;
    insert into memberships (user_id, source, active_until) values (p_user, 'apple', until);
    return true;
  end if;

  if until is null then until := least(cur.active_until, now()); end if;   -- nothing entitles them: end it (once)
  if cur.active_until is distinct from until or cur.source <> 'apple' then
    update memberships set source = 'apple', active_until = until, updated_at = now() where user_id = p_user;
    return true;
  end if;
  return false;
end $$;

-- ---------- findings helpers ----------
create function accountant_flag(p_checker text, p_severity text, p_key text, p_user uuid, p_otid text, p_message text, p_fixed boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_fixed then   -- a fix is a log line, closed on arrival
    insert into accountant_findings (checker, severity, key, user_id, original_transaction_id, message, auto_fixed, resolved_at)
    values (p_checker, p_severity, p_key, p_user, p_otid, p_message, true, now());
  else
    insert into accountant_findings (checker, severity, key, user_id, original_transaction_id, message)
    values (p_checker, p_severity, p_key, p_user, p_otid, p_message)
    on conflict (checker, key) where resolved_at is null do nothing;
  end if;
end $$;

-- Closes open findings (with this key prefix) that are no longer true.
create function accountant_close(p_checker text, p_prefix text, p_keep text[]) returns void
language sql security definer set search_path = public as $$
  update accountant_findings set resolved_at = now()
  where checker = p_checker and resolved_at is null and key like p_prefix || '%' and key <> all(coalesce(p_keep, '{}'));
$$;

-- ---------- ingest: one verified Apple notification ----------
-- p: { uuid, type, subtype, otid, product, env, expires_ms, grace_ms, signed_ms, auto_renew }
-- type RESYNC (subtype ACTIVE | GRACE | RETRY | EXPIRED | REVOKED) is what Apple's server API says right now.
create function store_ingest(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  s subscriptions; signed timestamptz; new_status sub_status; ty text := p->>'type'; sub text := p->>'subtype';
  exp timestamptz; grace timestamptz; n int; otid text := p->>'otid';
begin
  signed := to_timestamp((p->>'signed_ms')::bigint / 1000.0);
  insert into store_events (notification_uuid, type, subtype, original_transaction_id, environment, signed_at)
  values (p->>'uuid', ty, sub, otid, p->>'env', signed) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return 'duplicate'; end if;                    -- Apple retried. Already handled.

  if ty in ('TEST', 'CONSUMPTION_REQUEST', 'REFUND_DECLINED', 'PRICE_INCREASE', 'PRICE_CHANGE',
            'EXTERNAL_PURCHASE_TOKEN', 'ONE_TIME_CHARGE', 'RESCIND_CONSENT', 'METADATA_UPDATE', 'MIGRATION')
     or otid is null then
    update store_events set outcome = 'ignored' where notification_uuid = p->>'uuid';
    return 'ignored';
  end if;

  exp := case when p ? 'expires_ms' and p->>'expires_ms' is not null then to_timestamp((p->>'expires_ms')::bigint / 1000.0) end;
  grace := case when p ? 'grace_ms' and p->>'grace_ms' is not null then to_timestamp((p->>'grace_ms')::bigint / 1000.0) end;

  new_status := case
    when ty in ('SUBSCRIBED', 'DID_RENEW', 'OFFER_REDEEMED', 'RENEWAL_EXTENDED', 'RENEWAL_EXTENSION', 'REFUND_REVERSED', 'DID_CHANGE_RENEWAL_PREF') then 'active'
    when ty = 'DID_FAIL_TO_RENEW' and sub = 'GRACE_PERIOD' then 'grace'
    when ty = 'DID_FAIL_TO_RENEW' then 'retry'
    when ty in ('EXPIRED', 'GRACE_PERIOD_EXPIRED') then 'expired'
    when ty = 'REFUND' then 'refunded'
    when ty = 'REVOKE' then 'revoked'
    when ty = 'RESYNC' then (case sub when 'ACTIVE' then 'active' when 'GRACE' then 'grace' when 'RETRY' then 'retry' when 'EXPIRED' then 'expired' when 'REVOKED' then 'revoked' end)
    else null                                                  -- DID_CHANGE_RENEWAL_STATUS and anything new: status unchanged
  end::sub_status;

  select * into s from subscriptions where original_transaction_id = otid for update;
  if not found then
    insert into subscriptions (original_transaction_id, product_id, environment, status, expires_at, grace_until, auto_renew, last_event_at)
    values (otid, coalesce(p->>'product', 'unknown'), coalesce(p->>'env', 'Production'), coalesce(new_status, 'active'),
            coalesce(exp, signed), grace, coalesce((p->>'auto_renew')::boolean, true), signed);
    update store_events set outcome = 'applied', detail = 'new, waiting to be claimed' where notification_uuid = p->>'uuid';
    return 'applied';
  end if;

  if s.last_event_at is not null and signed < s.last_event_at then   -- an old notice arriving late
    update store_events set outcome = 'stale' where notification_uuid = p->>'uuid';
    return 'stale';
  end if;

  update subscriptions set
    status = coalesce(new_status, status),
    expires_at = case when new_status in ('refunded', 'revoked') then expires_at else coalesce(exp, expires_at) end,
    grace_until = case when new_status = 'grace' then coalesce(grace, grace_until)
                       when new_status in ('active', 'expired', 'refunded', 'revoked') then null
                       else grace_until end,
    auto_renew = case when ty = 'DID_CHANGE_RENEWAL_STATUS' then sub = 'AUTO_RENEW_ENABLED'
                      else coalesce((p->>'auto_renew')::boolean, auto_renew) end,
    product_id = coalesce(p->>'product', product_id),
    last_event_at = signed, updated_at = now()
  where original_transaction_id = otid;

  if s.user_id is not null then perform recompute_membership(s.user_id); end if;
  update store_events set outcome = 'applied' where notification_uuid = p->>'uuid';
  return 'applied';
end $$;

-- ---------- claim: the app proves a purchase is theirs (also how "Restore purchases" works) ----------
-- Apple already verified the signed transaction in the edge function. First person to claim wins.
create function store_claim(p_user uuid, p_otid text, p_product text, p_env text, p_expires_ms bigint)
returns text language plpgsql security definer set search_path = public as $$
declare s subscriptions; exp timestamptz := to_timestamp(p_expires_ms / 1000.0); ok_products text[];
begin
  select string_to_array(value, ',') into ok_products from accountant_settings where key = 'product_ids';
  if p_product <> all(coalesce(ok_products, '{}')) then return 'rejected_product'; end if;
  if not exists (select 1 from auth.users where id = p_user) then return 'rejected_user'; end if;

  select * into s from subscriptions where original_transaction_id = p_otid for update;
  if not found then
    insert into subscriptions (original_transaction_id, user_id, product_id, environment, status, expires_at, claimed_at)
    values (p_otid, p_user, p_product, p_env, (case when exp > now() then 'active' else 'expired' end)::sub_status, exp, now());
    perform recompute_membership(p_user);
    return 'claimed';
  end if;

  if s.user_id is not null and s.user_id <> p_user then
    perform accountant_flag('two_accounts', 'high', 'conflict:' || p_otid || ':' || p_user, p_user, p_otid,
      'This purchase is already attached to a different account. Someone tried to claim it a second time.');
    return 'conflict';
  end if;

  -- same person (restore) or first claim. A later date than we knew means a renewal we missed: take it.
  update subscriptions set
    user_id = p_user, claimed_at = coalesce(claimed_at, now()),
    expires_at = case when status in ('refunded', 'revoked') then expires_at else greatest(expires_at, exp) end,
    status = (case when status = 'expired' and exp > now() then 'active' else status::text end)::sub_status,
    updated_at = now()
  where original_transaction_id = p_otid;
  perform recompute_membership(p_user);
  return case when s.user_id = p_user then 'already' else 'claimed' end;
end $$;

-- ================= the checkers =================
-- Each returns how many problems it found right now. Each closes its own findings once they stop being true.

-- 1. BILLING FAILURES. Payment failing means a grace window, then retries, then over. Move people along and show who is at risk.
create function accountant_check_grace() returns int
language plpgsql security definer set search_path = public as $$
declare r record; retry_days int; risk text[] := '{}'; moved int := 0;
begin
  select value::int into retry_days from accountant_settings where key = 'retry_days';
  for r in select * from subscriptions where status = 'grace' and grace_until < now() loop
    update subscriptions set status = 'expired', updated_at = now() where original_transaction_id = r.original_transaction_id;
    if r.user_id is not null then perform recompute_membership(r.user_id); end if;
    perform accountant_flag('grace', 'info', 'ended:' || r.original_transaction_id || ':' || now()::date, r.user_id, r.original_transaction_id,
      'Grace period ended without payment. Membership closed.', true);
    moved := moved + 1;
  end loop;
  for r in select * from subscriptions where status = 'retry' and expires_at < now() - make_interval(days => coalesce(retry_days, 60)) loop
    update subscriptions set status = 'expired', updated_at = now() where original_transaction_id = r.original_transaction_id;
    perform accountant_flag('grace', 'info', 'gaveup:' || r.original_transaction_id, r.user_id, r.original_transaction_id,
      'Payment kept failing past the retry window. Closed.', true);
    moved := moved + 1;
  end loop;
  for r in select * from subscriptions where status in ('grace', 'retry') loop
    risk := risk || ('risk:' || r.original_transaction_id);
    perform accountant_flag('grace', 'info', 'risk:' || r.original_transaction_id, r.user_id, r.original_transaction_id,
      case r.status when 'grace' then 'Payment is failing. Still has access until ' || r.grace_until::date || '.'
                    else 'Payment is failing and access has already ended. Apple is retrying.' end);
  end loop;
  perform accountant_close('grace', 'risk:', risk);
  return coalesce(array_length(risk, 1), 0) + moved;
end $$;

-- 2. REFUNDS. A refunded or revoked purchase must never still hold a membership.
create function accountant_check_refunds() returns int
language plpgsql security definer set search_path = public as $$
declare r record; fixed int := 0;
begin
  for r in select distinct user_id, original_transaction_id from subscriptions where status in ('refunded', 'revoked') and user_id is not null loop
    if recompute_membership(r.user_id) then
      perform accountant_flag('refunds', 'warn', 'ended:' || r.original_transaction_id || ':' || now()::date, r.user_id, r.original_transaction_id,
        'A refunded purchase still held a membership. Membership closed.', true);
      fixed := fixed + 1;
    end if;
  end loop;
  return fixed;
end $$;

-- 3. SANDBOX. Test purchases must not grant real membership once we launch.
create function accountant_check_sandbox() returns int
language plpgsql security definer set search_path = public as $$
declare allow boolean; r record; n int := 0; keep text[] := '{}';
begin
  select value = 'true' into allow from accountant_settings where key = 'allow_sandbox';
  if allow then
    perform accountant_flag('sandbox', 'warn', 'on', null, null,
      'Sandbox purchases grant membership. Before launch run: update accountant_settings set value = ''false'' where key = ''allow_sandbox'';');
    return 1;
  end if;
  perform accountant_close('sandbox', 'on', '{}');
  for r in select distinct user_id, original_transaction_id from subscriptions where environment = 'Sandbox' and user_id is not null loop
    if recompute_membership(r.user_id) then
      perform accountant_flag('sandbox', 'high', 'closed:' || r.original_transaction_id, r.user_id, r.original_transaction_id,
        'A sandbox purchase held a real membership. Closed.', true);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- 4. DRIFT. The membership must always equal what the books say. Rebuild every one and fix any that differ.
create function accountant_check_drift() returns int
language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0;
begin
  for u in select user_id from subscriptions where user_id is not null
           union select user_id from memberships where source = 'apple' loop
    if recompute_membership(u) then
      perform accountant_flag('drift', 'warn', 'fixed:' || u || ':' || now()::date, u, null,
        'Membership did not match the books. Corrected.', true);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- 5. RENEWALS. An active subscription past its date with no notice since: Apple's message got lost. Needs a resync.
create function accountant_check_renewals() returns int
language plpgsql security definer set search_path = public as $$
declare r record; keep text[] := '{}';
begin
  for r in select * from subscriptions
           where status = 'active' and expires_at < now() - interval '2 hours' and (last_event_at is null or last_event_at < expires_at) loop
    keep := keep || ('missing:' || r.original_transaction_id);
    perform accountant_flag('renewals', case when r.expires_at < now() - interval '3 days' then 'high' else 'warn' end,
      'missing:' || r.original_transaction_id, r.user_id, r.original_transaction_id,
      'Past its paid-through date (' || r.expires_at::date || ') with no renewal or expiry notice. Access already closed. Needs a resync with Apple.');
  end loop;
  perform accountant_close('renewals', 'missing:', keep);
  return coalesce(array_length(keep, 1), 0);
end $$;

-- 6. TWO ACCOUNTS. One person paying on two accounts, or someone claiming a purchase that is already taken.
create function accountant_check_two_accounts() returns int
language plpgsql security definer set search_path = public as $$
declare r record; keep text[] := '{}';
begin
  for r in select user_id, count(*) c from subscriptions
           where user_id is not null and status in ('active', 'grace') and expires_at > now() group by user_id having count(*) > 1 loop
    keep := keep || ('multi:' || r.user_id);
    perform accountant_flag('two_accounts', 'warn', 'multi:' || r.user_id, r.user_id, null,
      'Has ' || r.c || ' active subscriptions. Likely paying twice on two Apple IDs. Ask them to cancel one.');
  end loop;
  perform accountant_close('two_accounts', 'multi:', keep);
  return coalesce(array_length(keep, 1), 0) + (select count(*)::int from accountant_findings where checker = 'two_accounts' and key like 'conflict:%' and resolved_at is null);
end $$;

-- 7. ORPHANS. Money with nobody to give it to, or someone paid who should not have been able to.
create function accountant_check_orphans() returns int
language plpgsql security definer set search_path = public as $$
declare r record; keep text[] := '{}';
begin
  for r in select * from subscriptions where user_id is null and claimed_at is null and created_at < now() - interval '1 hour' loop
    keep := keep || ('unclaimed:' || r.original_transaction_id);
    perform accountant_flag('orphans', 'warn', 'unclaimed:' || r.original_transaction_id, null, r.original_transaction_id,
      'Apple says someone bought this, but the app never claimed it. The buyer may be stuck at the paywall.');
  end loop;
  for r in select * from subscriptions where user_id is null and claimed_at is not null and status in ('active', 'grace') and sub_entitled_until(subscriptions) > now() loop
    keep := keep || ('deleted:' || r.original_transaction_id);
    perform accountant_flag('orphans', 'high', 'deleted:' || r.original_transaction_id, null, r.original_transaction_id,
      'The owner deleted their account but Apple is still billing them. Tell them to cancel in Apple settings, or refund.');
  end loop;
  for r in select s.* from subscriptions s
           where s.user_id is not null and s.status in ('active', 'grace')
             and not exists (select 1 from applications a where a.user_id = s.user_id and a.status = 'accepted')
             and not exists (select 1 from memberships m where m.user_id = s.user_id and m.source in ('roster', 'code')) loop
    keep := keep || ('unaccepted:' || r.original_transaction_id);
    perform accountant_flag('orphans', 'high', 'unaccepted:' || r.original_transaction_id, r.user_id, r.original_transaction_id,
      'Paid, but the committee has not accepted them. No membership was given. Refund in App Store Connect.');
  end loop;
  perform accountant_close('orphans', 'unclaimed:', keep);
  perform accountant_close('orphans', 'deleted:', keep);
  perform accountant_close('orphans', 'unaccepted:', keep);
  return coalesce(array_length(keep, 1), 0);
end $$;

-- 8. GAPS. Notifications that failed halfway, or stopped arriving at all.
create function accountant_check_gaps() returns int
language plpgsql security definer set search_path = public as $$
declare r record; keep text[] := '{}';
begin
  for r in select * from store_events where outcome in ('pending', 'error') and received_at < now() - interval '10 minutes' loop
    keep := keep || ('stuck:' || r.notification_uuid);
    perform accountant_flag('gaps', 'high', 'stuck:' || r.notification_uuid, null, r.original_transaction_id,
      'A notification (' || r.type || ') was received but not applied. ' || coalesce(r.detail, ''));
  end loop;
  perform accountant_close('gaps', 'stuck:', keep);

  if exists (select 1 from subscriptions where status in ('active', 'grace') and expires_at > now() and environment = 'Production')
     and not exists (select 1 from store_events where received_at > now() - interval '40 days') then
    keep := keep || array['silent'];
    perform accountant_flag('gaps', 'high', 'silent', null, null,
      'There are paying members but no notification from Apple in 40 days. Check the notification URL in App Store Connect.');
  else
    perform accountant_close('gaps', 'silent', '{}');
  end if;
  return coalesce(array_length(keep, 1), 0);
end $$;

-- ================= the Accountant =================
-- Runs the checkers in order: fix the books first, then look for what is wrong with them.
create function accountant_run() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb := '{}'::jsonb; high int;
begin
  r := r || jsonb_build_object('grace', accountant_check_grace());
  r := r || jsonb_build_object('refunds', accountant_check_refunds());
  r := r || jsonb_build_object('sandbox', accountant_check_sandbox());
  r := r || jsonb_build_object('drift', accountant_check_drift());
  r := r || jsonb_build_object('renewals', accountant_check_renewals());
  r := r || jsonb_build_object('two_accounts', accountant_check_two_accounts());
  r := r || jsonb_build_object('orphans', accountant_check_orphans());
  r := r || jsonb_build_object('gaps', accountant_check_gaps());
  select count(*) into high from accountant_findings where resolved_at is null and severity = 'high';
  insert into accountant_runs (results, open_high) values (r, high);
  delete from accountant_runs where ran_at < now() - interval '60 days';
  return r || jsonb_build_object('open_high', high);
end $$;

-- Which subscriptions to ask Apple about directly (see functions/accountant).
create function accountant_needs_resync() returns setof text
language sql stable security definer set search_path = public as $$
  select original_transaction_id from subscriptions
  where original_transaction_id in (select original_transaction_id from accountant_findings where checker = 'renewals' and resolved_at is null)
     or status in ('grace', 'retry')
$$;

-- For people: run these in the SQL editor.
create view accountant_open as
  select f.id, f.severity, f.checker, f.message, u.email, f.original_transaction_id, f.opened_at
  from accountant_findings f left join auth.users u on u.id = f.user_id
  where f.resolved_at is null
  order by case f.severity when 'high' then 0 when 'warn' then 1 else 2 end, f.opened_at;

create view accountant_ledger as
  select u.email, s.status, s.product_id, s.environment, s.expires_at, s.grace_until, s.auto_renew, s.claimed_at, s.last_event_at
  from subscriptions s left join auth.users u on u.id = s.user_id
  order by s.expires_at desc;

-- ---------- locked to the server ----------
revoke all on accountant_settings, subscriptions, store_events, accountant_findings, accountant_runs, accountant_open, accountant_ledger from anon, authenticated;
grant all on accountant_settings, subscriptions, store_events, accountant_findings, accountant_runs to service_role;
grant usage, select on all sequences in schema public to service_role;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'accountant\_%' or p.proname in ('store_ingest', 'store_claim', 'recompute_membership', 'sub_entitled_until')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- Run every 30 minutes. (Needs the pg_cron extension: Database > Extensions in Supabase.)
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('accountant', '*/30 * * * *', 'select accountant_run()');
  end if;
end $$;
