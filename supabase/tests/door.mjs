// The door is shut: no membership row, code or purchase gets anyone in until members_open is 'true'.
import { makeDb } from './db.mjs';

const db = await makeDb({ open: false });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);

const mk = async (name, status) => {
  const id = (await db.query(`insert into auth.users(email) values($1) returning id`, [name + '@x.com'])).rows[0].id;
  await db.query(`insert into profiles(id,name,birthdate,home_city,home_lat,home_lng) values($1,$2,'2000-01-01','Los Angeles, CA',34.05,-118.24)`, [id, name]);
  if (status) await db.query(`insert into applications(user_id,categories,song,status) values($1,'{Pro}','x',$2)`, [id, status]);
  return id;
};
const as = async (id, sql) => { await db.exec(`reset role; set request.uid='${id}'`); return db.query(sql); };

const roster = await mk('roster', 'accepted'), old = await mk('old', 'accepted'), code = await mk('code', 'accepted'), pending = await mk('pending', 'received'), buyer = await mk('buyer', 'accepted');
await db.query(`insert into memberships(user_id,source) values($1,'roster'),($2,'roster')`, [roster, old]);
await db.query(`insert into photos(user_id,path,position) values($1,$2,0)`, [old, old + '/0.jpg']);

console.log('a membership row does not count');
eq((await as(roster, `select is_member() m`)).rows[0].m, false, 'roster member with a row');
eq((await as(roster, `select count(*)::int c from discover_deck('date')`)).rows[0].c, 0, 'deck is empty');
eq((await as(roster, `select count(*)::int c from my_matches()`)).rows[0].c, 0, 'no matches');

console.log('a code cannot open it');
await db.query(`insert into codes(code_hash) values(encode(digest('friend1','sha256'),'hex'))`);
eq((await as(pending, `select redeem_code('friend1') r`)).rows[0].r, false, 'code from someone not accepted');
const r = (await as(code, `select redeem_code('friend1') r`)).rows[0].r;
eq((await as(code, `select is_member() m`)).rows[0].m, false, `code from an accepted person (redeemed=${r}) still not a member`);

console.log('paying cannot open it');
await db.query(`select store_claim($1,'T1','lettered_monthly','Production',$2)`, [buyer, Date.now() + 30 * 86400000]);
eq((await as(buyer, `select is_member() m`)).rows[0].m, false, 'a purchase');
await db.exec('reset role');
eq((await db.query(`select count(*)::int c from memberships where user_id=$1`, [buyer])).rows[0].c, 1, 'the membership row still accumulates underneath');

console.log('messaging and reporting are shut');
for (const q of [`select report_user('${old}','x','profile')`]) {
  let blocked = false; try { await as(roster, q); } catch { blocked = true; }
  ok(blocked, 'report_user needs a member');
}

console.log('one line opens it');
await db.exec(`reset role; update accountant_settings set value='true' where key='members_open'`);
eq((await as(roster, `select is_member() m`)).rows[0].m, true, 'roster member is in once open');
eq((await as(buyer, `select is_member() m`)).rows[0].m, true, 'buyer is in once open');
eq((await as(pending, `select is_member() m`)).rows[0].m, false, 'someone with no membership stays out');
await db.exec(`reset role; update accountant_settings set value='false' where key='members_open'`);
eq((await as(roster, `select is_member() m`)).rows[0].m, false, 'and it shuts again');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
