// Tests that we only believe real Apple data. A stand-in "Apple" (a certificate chain made here, with the
// markers Apple puts in its real certificates) signs notifications; our code and Apple's own library check them.
// The real Apple chain is not used here, so this proves the checking logic, not Apple's keys.
import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { makeDb } from './db.mjs';
import { decodeNotification, decodeTransaction, makeVerifiers } from '../functions/_shared/apple.ts';
import { toIngest, toResync } from '../functions/_shared/normalize.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
const rejects = async (fn, m) => { let threw = false; try { await fn(); } catch { threw = true; } ok(threw, m); };

// ---- a stand-in Apple: root -> intermediate -> leaf, with Apple's marker extensions ----
const sh = (...a) => execFileSync('openssl', a, { stdio: ['ignore', 'pipe', 'pipe'] });
function makePki(tag) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `pki-${tag}-`));
  const f = (n) => path.join(d, n);
  fs.writeFileSync(f('ext.cnf'), `
[ca]\nbasicConstraints=critical,CA:true\nkeyUsage=critical,keyCertSign,cRLSign
[int]\nbasicConstraints=critical,CA:true\nkeyUsage=critical,keyCertSign,cRLSign\n1.2.840.113635.100.6.2.1=ASN1:NULL
[leaf]\nbasicConstraints=critical,CA:false\nkeyUsage=critical,digitalSignature\n1.2.840.113635.100.6.11.1=ASN1:NULL
[req]\ndistinguished_name=dn\n[dn]\n`);
  for (const k of ['root', 'int', 'leaf']) sh('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', f(`${k}.key`));
  sh('req', '-new', '-x509', '-key', f('root.key'), '-subj', `/CN=Test Root ${tag}`, '-days', '3650', '-sha256', '-config', f('ext.cnf'), '-extensions', 'ca', '-out', f('root.pem'));
  const sign = (name, parent, subj, ext) => {
    sh('req', '-new', '-key', f(`${name}.key`), '-subj', subj, '-config', f('ext.cnf'), '-out', f(`${name}.csr`));
    sh('x509', '-req', '-in', f(`${name}.csr`), '-CA', f(`${parent}.pem`), '-CAkey', f(`${parent}.key`), '-CAcreateserial', '-days', '3000', '-sha256', '-extfile', f('ext.cnf'), '-extensions', ext, '-out', f(`${name}.pem`));
  };
  sign('int', 'root', `/CN=Test Intermediate ${tag}`, 'int');
  sign('leaf', 'int', `/CN=Test Leaf ${tag}`, 'leaf');
  const der = (n) => sh('x509', '-in', f(`${n}.pem`), '-outform', 'der');
  return { leafKey: fs.readFileSync(f('leaf.key'), 'utf8'), x5c: [der('leaf'), der('int'), der('root')], rootDer: der('root') };
}
const b64u = (b) => Buffer.from(b).toString('base64url');
const jws = (pki, payload, { tamper = false } = {}) => {
  const head = b64u(JSON.stringify({ alg: 'ES256', x5c: pki.x5c.map((c) => c.toString('base64')) }));
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: pki.leafKey, dsaEncoding: 'ieee-p1363' });
  const out = `${head}.${body}.${b64u(sig)}`;
  return tamper ? `${head}.${b64u(JSON.stringify({ ...payload, productId: 'free_for_all' }))}.${b64u(sig)}` : out;
};

const apple = makePki('apple'), mallory = makePki('mallory');
const BUNDLE = 'club.lettered.app', now = Date.now(), DAY = 86400000;
const v = makeVerifiers({ bundleId: BUNDLE, appAppleId: 123456789, roots: [apple.rootDer], online: false });

const txPayload = (o = {}) => ({
  originalTransactionId: '1000', transactionId: '1001', bundleId: BUNDLE, productId: 'lettered_monthly', purchaseDate: now, originalPurchaseDate: now,
  expiresDate: now + 30 * DAY, quantity: 1, type: 'Auto-Renewable Subscription', inAppOwnershipType: 'PURCHASED', signedDate: now, environment: 'Sandbox',
  appAccountToken: '11111111-1111-1111-1111-111111111111', ...o });
const renPayload = (o = {}) => ({ originalTransactionId: '1000', autoRenewProductId: 'lettered_monthly', productId: 'lettered_monthly', autoRenewStatus: 1, signedDate: now, environment: 'Sandbox', ...o });
const notice = (pki, { type = 'SUBSCRIBED', subtype = 'INITIAL_BUY', env = 'Sandbox', tx = txPayload(), ren = renPayload(), uuid = 'n-1', bundleId = BUNDLE, tamper = false } = {}) =>
  jws(pki, { notificationType: type, ...(subtype ? { subtype } : {}), notificationUUID: uuid, version: '2.0', signedDate: now,
    data: { environment: env, ...(env === 'Production' ? { appAppleId: 123456789 } : {}), bundleId, bundleVersion: '1', signedTransactionInfo: jws(pki, { ...tx, environment: env }), signedRenewalInfo: jws(pki, { ...ren, environment: env }), status: 1 } }, { tamper });

console.log('real notifications are accepted');
const good = await decodeNotification(v, notice(apple));
eq(good.n.notificationType, 'SUBSCRIBED', 'type decoded');
eq(good.tx.originalTransactionId, '1000', 'transaction decoded');
const ev = toIngest(good.n, good.tx, good.ren);
eq([ev.type, ev.subtype, ev.otid, ev.product, ev.env, ev.auto_renew], ['SUBSCRIBED', 'INITIAL_BUY', '1000', 'lettered_monthly', 'Sandbox', true], 'turned into a ledger event');
const prod = await decodeNotification(v, notice(apple, { env: 'Production', uuid: 'n-2' }));
eq(toIngest(prod.n, prod.tx, prod.ren).env, 'Production', 'production notice works when sandbox is also configured');
eq((await decodeTransaction(v, jws(apple, txPayload()))).productId, 'lettered_monthly', 'a purchase from the device decodes');

console.log('forgeries are rejected');
await rejects(() => decodeNotification(v, notice(mallory)), 'signed by someone who is not Apple');
await rejects(() => decodeNotification(v, notice(apple, { tamper: true })), 'edited after signing');
await rejects(() => decodeNotification(v, notice(apple, { bundleId: 'com.someone.else' })), 'meant for a different app');
await rejects(() => decodeNotification(v, 'not.a.jws'), 'garbage');
await rejects(() => decodeTransaction(v, jws(mallory, txPayload())), 'a forged purchase');
await rejects(() => decodeTransaction(v, jws(apple, txPayload(), { tamper: true })), 'a purchase edited to a different product');
const noProd = makeVerifiers({ bundleId: BUNDLE, roots: [apple.rootDer], online: false });
await rejects(() => decodeNotification(noProd, notice(apple, { env: 'Production', uuid: 'n-3' })), 'production notice refused when no production app id is configured');

console.log('resync from Apple\'s server API');
const rs = toResync(4, txPayload({ expiresDate: now - DAY }), renPayload({ gracePeriodExpiresDate: now + 3 * DAY }), now);
eq([rs.type, rs.subtype, rs.grace_ms], ['RESYNC', 'GRACE', now + 3 * DAY], 'grace status mapped');
eq(toResync(5, txPayload(), null, now).subtype, 'REVOKED', 'revoked mapped');
eq(toResync(99, txPayload(), null, now), null, 'unknown status ignored');

console.log('end to end: verified Apple data into the database');
const db = await makeDb();
const uid = (await db.query(`insert into auth.users(email) values('a@example.com') returning id`)).rows[0].id;
await db.query(`insert into profiles(id,name,birthdate) values($1,'a','2000-01-01')`, [uid]);
await db.query(`insert into applications(user_id,categories,song,status) values($1,'{Pro}','x','accepted')`, [uid]);
const ingest = async (signed) => { const d = await decodeNotification(v, signed); return (await db.query(`select store_ingest($1::jsonb) r`, [JSON.stringify(toIngest(d.n, d.tx, d.ren))])).rows[0].r; };
const member = async () => { await db.exec(`set request.uid='${uid}'`); return (await db.query(`select is_member() m`)).rows[0].m; };

eq(await ingest(notice(apple, { uuid: 'e-1', tx: txPayload({ originalTransactionId: '2000' }) })), 'applied', 'purchase notice');
eq(await member(), false, 'no access until the app claims it');
const claimTx = await decodeTransaction(v, jws(apple, txPayload({ originalTransactionId: '2000', appAccountToken: uid })));
eq((await db.query(`select store_claim($1,$2,$3,$4,$5) r`, [uid, claimTx.originalTransactionId, claimTx.productId, 'Sandbox', claimTx.expiresDate])).rows[0].r, 'claimed', 'claim');
eq(await member(), true, 'member after claim');
eq(await ingest(notice(apple, { type: 'DID_RENEW', subtype: null, uuid: 'e-2', tx: txPayload({ originalTransactionId: '2000', expiresDate: now + 60 * DAY }) })), 'applied', 'renewal');
eq(await ingest(notice(apple, { type: 'REFUND', subtype: null, uuid: 'e-3', tx: txPayload({ originalTransactionId: '2000' }) })), 'applied', 'refund');
eq(await member(), false, 'refund ends access');
eq(await ingest(notice(apple, { type: 'REFUND', subtype: null, uuid: 'e-3', tx: txPayload({ originalTransactionId: '2000' }) })), 'duplicate', 'Apple resending the same notice is harmless');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
