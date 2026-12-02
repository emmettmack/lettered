// Tests the Accountant's database logic on a real Postgres (in memory). Run: npm install && npm test
import { makeDb } from './db.mjs';

const db = await makeDb();

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL:', msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
const section = (s) => console.log(s);

const DAY = 86400000;
const now = Date.now();
let seq = 0;
const mkuser = async (name, { accepted = true } = {}) => {
  const id = (await db.query(`insert into auth.users(email) values($1) returning id`, [name + '@example.com'])).rows[0].id;
  await db.query(`insert into profiles(id,name,birthdate) values($1,$2,'2000-01-01')`, [id, name]);
  if (accepted) await db.query(`insert into applications(user_id,categories,song,status) values($1,'{Pro}','x','accepted')`, [id]);
  return id;
};
const ingest = async (o) => (await db.query(`select store_ingest($1::jsonb) r`, [JSON.stringify({
  uuid: o.uuid ?? `n${++seq}`, type: o.type, subtype: o.subtype ?? null, otid: o.otid, product: 'lettered_monthly', env: o.env ?? 'Production',
  expires_ms: o.expires ?? null, grace_ms: o.grace ?? null, signed_ms: o.signed ?? now + 100000 + seq * 1000, auto_renew: o.auto ?? null })])).rows[0].r;
const claim = async (u, otid, expires, env = 'Production', product = 'lettered_monthly') =>
  (await db.query(`select store_claim($1,$2,$3,$4,$5) r`, [u, otid, product, env, expires])).rows[0].r;
const member = async (u) => { await db.exec(`set request.uid='${u}'`); return (await db.query(`select is_member() m`)).rows[0].m; };
const until = async (u) => (await db.query(`select active_until a, source s from memberships where user_id=$1`, [u])).rows[0];
const sub = async (otid) => (await db.query(`select status, expires_at, grace_until, user_id from subscriptions where original_transaction_id=$1`, [otid])).rows[0];
const open = async (checker, prefix = '') => (await db.query(`select key, severity from accountant_findings where checker=$1 and resolved_at is null and key like $2 order by key`, [checker, prefix + '%'])).rows;
const run = async () => (await db.query(`select accountant_run() r`)).rows[0].r;

const alice = await mkuser('alice'), bob = await mkuser('bob'), carol = await mkuser('carol', { accepted: false }), dave = await mkuser('dave');
const roster = await mkuser('roster');
await db.query(`insert into memberships(user_id,source) values($1,'roster')`, [roster]);

section('buying and renewing');
eq(await claim(alice, 'A1', now + 30 * DAY), 'claimed', 'first claim');
eq(await member(alice), true, 'alice is a member after buying');
eq((await until(alice)).s, 'apple', 'membership source is apple');
ok(Math.abs(new Date((await until(alice)).a) - (now + 30 * DAY)) < 2000, 'active until the paid-through date');
eq(await ingest({ type: 'DID_RENEW', otid: 'A1', expires: now + 60 * DAY }), 'applied', 'renewal applied');
ok(Math.abs(new Date((await until(alice)).a) - (now + 60 * DAY)) < 2000, 'renewal extends access');
const dup = { uuid: 'same-one', type: 'DID_RENEW', otid: 'A1', expires: now + 90 * DAY };
eq(await ingest(dup), 'applied', 'first delivery');
eq(await ingest(dup), 'duplicate', 'Apple retry is harmless');
eq(await ingest({ type: 'DID_RENEW', otid: 'A1', expires: now + 10 * DAY, signed: now - 100000 }), 'stale', 'a late old notice is ignored');
ok(Math.abs(new Date((await until(alice)).a) - (now + 90 * DAY)) < 2000, 'stale notice changed nothing');
eq(await claim(alice, 'A1', now + 90 * DAY), 'already', 'restore by the same person is a no-op');

section('a notice arrives before the app claims');
eq(await ingest({ type: 'SUBSCRIBED', subtype: 'INITIAL_BUY', otid: 'B1', expires: now + 30 * DAY }), 'applied', 'notice for unknown purchase');
eq(await member(bob), false, 'no access until the buyer proves it is theirs');
eq(await claim(bob, 'B1', now + 30 * DAY), 'claimed', 'bob claims');
eq(await member(bob), true, 'bob is in');

section('refunds');
eq(await ingest({ type: 'REFUND', otid: 'A1' }), 'applied', 'refund applied');
eq(await member(alice), false, 'refund ends access immediately');
eq(await ingest({ type: 'REFUND_REVERSED', otid: 'A1', expires: now + 90 * DAY }), 'applied', 'refund reversed');
eq(await member(alice), true, 'reversal restores access');
eq(await ingest({ type: 'REVOKE', otid: 'A1' }), 'applied', 'revoke');
eq(await member(alice), false, 'revoke ends access');
await ingest({ type: 'REFUND_REVERSED', otid: 'A1', expires: now + 90 * DAY });

section('failing payments');
const dgrace = now + 5 * DAY;
await ingest({ type: 'DID_FAIL_TO_RENEW', subtype: 'GRACE_PERIOD', otid: 'B1', expires: now - DAY, grace: dgrace });
eq((await sub('B1')).status, 'grace', 'in grace');
eq(await member(bob), true, 'grace keeps access past the paid date');
await run();
ok((await open('grace', 'risk:')).length === 1, 'at-risk member is listed');
await db.query(`update subscriptions set grace_until = now() - interval '1 hour' where original_transaction_id='B1'`);
await run();
eq((await sub('B1')).status, 'expired', 'grace window ended, subscription closed');
eq(await member(bob), false, 'access closed when grace ends');
eq((await open('grace', 'risk:')).length, 0, 'at-risk finding cleared');
await ingest({ type: 'DID_RENEW', otid: 'B1', expires: now + 30 * DAY });
eq(await member(bob), true, 'a late successful payment brings them back');
await ingest({ type: 'DID_FAIL_TO_RENEW', otid: 'B1', expires: now - DAY });
eq((await sub('B1')).status, 'retry', 'billing retry without grace');
eq(await member(bob), false, 'retry without grace: access stays closed');
await ingest({ type: 'DID_RENEW', otid: 'B1', expires: now + 30 * DAY });

section('two accounts');
eq(await claim(dave, 'A1', now + 90 * DAY), 'conflict', 'a second person cannot claim a taken purchase');
eq(await member(dave), false, 'the second person gets nothing');
eq(await member(alice), true, 'the owner is unaffected');
ok((await open('two_accounts', 'conflict:')).some((f) => f.severity === 'high'), 'conflict flagged as high');
await claim(bob, 'B2', now + 30 * DAY);
await run();
ok((await open('two_accounts', 'multi:')).length === 1, 'one person with two active subscriptions is flagged');

section('people who should not be paying');
eq(await claim(carol, 'C1', now + 30 * DAY), 'claimed', 'carol (not accepted) can claim');
eq(await member(carol), false, 'but gets no membership');
await run();
ok((await open('orphans', 'unaccepted:')).length === 1, 'flagged: paid without being accepted');
eq(await claim(carol, 'X1', now + DAY, 'Production', 'something_else'), 'rejected_product', 'wrong product refused');
eq(await claim('00000000-0000-0000-0000-000000000000', 'X2', now + DAY), 'rejected_user', 'unknown user refused');

section('roster members are never overwritten');
await claim(roster, 'R1', now - DAY);
eq((await until(roster)).s, 'roster', 'still roster');
eq(await member(roster), true, 'still a member');

section('drift heals');
await db.query(`update memberships set active_until = now() + interval '400 days' where user_id=$1`, [alice]);
await run();
ok(Math.abs(new Date((await until(alice)).a) - (now + 90 * DAY)) < 2000, 'membership rebuilt from the books');
ok((await db.query(`select 1 from accountant_findings where checker='drift' and auto_fixed`)).rows.length > 0, 'the fix was logged');

section('lost renewal notices');
await db.query(`insert into subscriptions(original_transaction_id,user_id,product_id,environment,status,expires_at,claimed_at)
  values('L1',$1,'lettered_monthly','Production','active', now() - interval '4 days', now() - interval '40 days')`, [dave]);
await run();
ok((await open('renewals', 'missing:')).some((f) => f.severity === 'high'), 'overdue active subscription flagged high');
eq(await member(dave), false, 'access is already closed (fails safe)');
ok((await db.query(`select accountant_needs_resync() r`)).rows.some((r) => r.r === 'L1'), 'listed for a resync with Apple');
await ingest({ type: 'DID_RENEW', otid: 'L1', expires: now + 30 * DAY });
await run();
eq((await open('renewals', 'missing:')).length, 0, 'finding closes once the renewal arrives');
eq(await member(dave), true, 'and the member is back');

section('a missed renewal is healed by Restore');
await db.query(`update subscriptions set status='expired', expires_at = now() - interval '1 day' where original_transaction_id='L1'`);
await db.query(`select recompute_membership($1)`, [dave]);
eq(await member(dave), false, 'expired');
eq(await claim(dave, 'L1', now + 20 * DAY), 'already', 'restore');
eq(await member(dave), true, 'restore picks up the renewal we missed');

section('owner deletes their account');
const erin = await mkuser('erin');
await claim(erin, 'E1', now + 30 * DAY);
await db.query(`delete from auth.users where id=$1`, [erin]);
await run();
ok((await open('orphans', 'deleted:')).some((f) => f.severity === 'high'), 'still-billing deleted owner flagged high');

section('notifications that stall or stop');
await db.query(`insert into store_events(notification_uuid,type,outcome,received_at) values('stuck1','DID_RENEW','pending', now() - interval '1 hour')`);
await run();
ok((await open('gaps', 'stuck:')).length === 1, 'stuck notification flagged');
await db.query(`delete from store_events`);
await run();
ok((await open('gaps', 'silent')).length === 1, 'paying members but no notifications in 40 days flagged');

section('sandbox');
const fay = await mkuser('fay');
await claim(fay, 'S1', now + 30 * DAY, 'Sandbox');
eq(await member(fay), true, 'sandbox grants access while testing');
await run();
ok((await open('sandbox', 'on')).length === 1, 'reminder to turn sandbox off before launch');
await db.query(`update accountant_settings set value='false' where key='allow_sandbox'`);
await run();
eq(await member(fay), false, 'sandbox purchase stops counting at launch');
eq((await open('sandbox', 'on')).length, 0, 'reminder cleared');
await db.query(`update accountant_settings set value='true' where key='allow_sandbox'`);

section('the app can reach none of it');
await db.exec(`set request.uid='${alice}'; set role authenticated`);
for (const q of [`select * from subscriptions`, `select store_ingest('{}')`, `select accountant_run()`, `select * from accountant_open`, `select recompute_membership('${alice}')`, `select store_claim('${alice}','Z','lettered_monthly','Production',1)`]) {
  let blocked = false; try { await db.query(q); } catch { blocked = true; }
  ok(blocked, `blocked for the app: ${q}`);
}
await db.exec(`reset role`);

section('the run log');
const r = await run();
ok(typeof r.open_high === 'number' && 'drift' in r && 'gaps' in r, 'run returns every checker');
ok((await db.query(`select count(*)::int c from accountant_runs`)).rows[0].c > 3, 'runs are logged');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
