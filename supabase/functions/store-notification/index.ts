// Apple -> us. App Store Server Notifications V2. Set this function's URL in App Store Connect,
// for both Production and Sandbox. Every notice is signature-checked before anything is believed.
import { createClient } from '@supabase/supabase-js';
import { decodeNotification } from '../_shared/apple.ts';
import { env, verifiers } from '../_shared/config.ts';
import { toIngest } from '../_shared/normalize.ts';

declare const Deno: { serve(h: (r: Request) => Response | Promise<Response>): void };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const body = await req.json().catch(() => null);
  const signed = body?.signedPayload;
  if (typeof signed !== 'string') return new Response('bad request', { status: 400 });

  let decoded;
  try { decoded = await decodeNotification(verifiers(), signed); }
  catch { return new Response('not from Apple', { status: 401 }); }       // never act on an unverified notice

  const event = toIngest(decoded.n, decoded.tx, decoded.ren);
  const db = createClient(env('SUPABASE_URL')!, env('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db.rpc('store_ingest', { p: event });
  if (error) return new Response('error', { status: 500 });                // Apple retries on anything but 200
  console.log(JSON.stringify({ type: event.type, result: data }));          // no ids, no emails
  return Response.json({ ok: true, result: data });
});
