// The Accountant. Runs every checker, asks Apple directly about anything that looks lost, and
// emails you only when a person needs to act. Call it with the header  x-accountant-secret: <ACCOUNTANT_SECRET>
// Every 30 minutes the database also runs the checkers by itself (pg_cron). This adds the parts that need the network.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppStoreServerAPIClient, Environment } from '@apple/app-store-server-library';
import { decodeRenewal, decodeTransaction } from '../_shared/apple.ts';
import { env, verifiers } from '../_shared/config.ts';
import { toResync } from '../_shared/normalize.ts';

declare const Deno: { serve(h: (r: Request) => Response | Promise<Response>): void };
// deno-lint-ignore no-explicit-any
type Db = SupabaseClient<any, any, any>;

Deno.serve(async (req) => {
  const secret = env('ACCOUNTANT_SECRET');
  if (!secret || req.headers.get('x-accountant-secret') !== secret) return new Response('unauthorized', { status: 401 });
  const db = createClient(env('SUPABASE_URL')!, env('SUPABASE_SERVICE_ROLE_KEY')!);

  const first = await db.rpc('accountant_run');
  if (first.error) return Response.json({ error: 'run failed' }, { status: 500 });

  const resynced = await resync(db);
  const second = resynced.applied > 0 ? await db.rpc('accountant_run') : first;
  const emailed = await alert(db);

  return Response.json({ checks: second.data, resync: resynced, emailed });
});

// Ask Apple what is true right now about the subscriptions the checkers could not account for.
async function resync(db: Db) {
  const out = { asked: 0, applied: 0, skipped: '' };
  const [issuerId, keyId, key, bundleId] = [env('APPLE_ISSUER_ID'), env('APPLE_KEY_ID'), env('APPLE_PRIVATE_KEY'), env('APPLE_BUNDLE_ID')];
  if (!issuerId || !keyId || !key || !bundleId) { out.skipped = 'no App Store Connect API key set'; return out; }

  const { data: ids } = await db.rpc('accountant_needs_resync');
  const list: string[] = (ids ?? []) as string[];
  if (!list.length) return out;
  const { data: rows } = await db.from('subscriptions').select('original_transaction_id, environment').in('original_transaction_id', list);

  for (const r of rows ?? []) {
    out.asked++;
    try {
      const client = new AppStoreServerAPIClient(key, keyId, issuerId, bundleId, r.environment === 'Production' ? Environment.PRODUCTION : Environment.SANDBOX);
      const res = await client.getAllSubscriptionStatuses(r.original_transaction_id);
      const item = (res.data ?? []).flatMap((g) => g.lastTransactions ?? []).find((t) => t.originalTransactionId === r.original_transaction_id);
      if (!item?.signedTransactionInfo || item.status === undefined) continue;
      const tx = await decodeTransaction(verifiers(), item.signedTransactionInfo);
      const ren = item.signedRenewalInfo ? await decodeRenewal(verifiers(), item.signedRenewalInfo) : null;
      const event = toResync(Number(item.status), tx, ren);
      if (!event) continue;
      const { data } = await db.rpc('store_ingest', { p: event });
      if (data === 'applied') out.applied++;
    } catch { /* leave it flagged; the next run tries again */ }
  }
  return out;
}

// Email only what is new and needs a person. Silent when all is well.
async function alert(db: Db) {
  const key = env('RESEND_API_KEY'), from = env('FROM_EMAIL'), to = env('ALERT_TO');
  if (!key || !from || !to) return false;
  const { data } = await db.from('accountant_findings').select('checker, message, opened_at')
    .eq('severity', 'high').is('resolved_at', null).gt('opened_at', new Date(Date.now() - 35 * 60_000).toISOString());
  if (!data?.length) return false;
  const text = data.map((f) => `[${f.checker}] ${f.message}`).join('\n\n') + '\n\nOpen the SQL editor and run:  select * from accountant_open;';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject: `lettered billing: ${data.length} thing${data.length > 1 ? 's' : ''} need you`, text }),
  });
  return res.ok;
}
