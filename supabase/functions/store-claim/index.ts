// The app -> us. After a purchase (or "Restore purchases"), the app sends the signed transaction StoreKit gave it.
// We check Apple's signature, then attach the purchase to the signed-in person. First claim wins.
import { createClient } from '@supabase/supabase-js';
import { decodeTransaction } from '../_shared/apple.ts';
import { env, verifiers } from '../_shared/config.ts';
import { toEnv } from '../_shared/normalize.ts';

declare const Deno: { serve(h: (r: Request) => Response | Promise<Response>): void };
const json = (o: unknown, status = 200) => Response.json(o, { status });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  const url = env('SUPABASE_URL')!;

  // who is asking: the person's own login
  const asUser = createClient(url, env('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: who } = await asUser.auth.getUser();
  const uid = who?.user?.id;
  if (!uid) return json({ error: 'not signed in' }, 401);

  const body = await req.json().catch(() => null);
  if (typeof body?.signedTransaction !== 'string') return json({ error: 'bad request' }, 400);

  let tx;
  try { tx = await decodeTransaction(verifiers(), body.signedTransaction); }
  catch { return json({ error: 'not from Apple' }, 401); }
  if (!tx.originalTransactionId || !tx.productId || !tx.expiresDate) return json({ error: 'not a subscription' }, 400);
  // the app sets this to the person's id at purchase time. If it names someone else, refuse.
  if (tx.appAccountToken && tx.appAccountToken.toLowerCase() !== uid.toLowerCase()) return json({ error: 'wrong account' }, 403);

  const db = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db.rpc('store_claim', {
    p_user: uid, p_otid: tx.originalTransactionId, p_product: tx.productId, p_env: toEnv(tx.environment), p_expires_ms: tx.expiresDate,
  });
  if (error) return json({ error: 'failed' }, 500);
  return json({ status: data });   // claimed | already | conflict | rejected_product | rejected_user
});
