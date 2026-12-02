// RevenueCat -> Supabase. Keeps `memberships` in step with the App Store.
// Secrets: REVENUECAT_WEBHOOK_SECRET (set the same value as the Authorization header in RevenueCat).
// Supabase provides SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Every one of these carries the date the paid period ends. Cancelling keeps access until then.
const TYPES = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'CANCELLATION', 'BILLING_ISSUE', 'EXPIRATION']);

Deno.serve(async (req) => {
  const secret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('unauthorized', { status: 401 });

  const { event } = await req.json().catch(() => ({ event: null }));
  const user = String(event?.app_user_id ?? '');
  if (!event || !TYPES.has(event.type) || !UUID.test(user) || !event.expiration_at_ms) {
    return Response.json({ ok: true, ignored: event?.type ?? 'bad body' });
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db.rpc('apply_store_event', {
    p_user: user,
    p_until: new Date(event.expiration_at_ms).toISOString(),
    p_ref: String(event.original_transaction_id ?? event.transaction_id ?? ''),
  });
  if (error) return new Response('error', { status: 500 }); // RevenueCat retries on a 5xx
  // Deliberately no user id or email in the log.
  console.log(JSON.stringify({ type: event.type, applied: data }));
  return Response.json({ ok: true, applied: data });
});
