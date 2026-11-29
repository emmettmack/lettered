// Fired by a Database Webhook when applications.status changes to 'accepted'.
// Marks the person accepted and sends the acceptance email. Rejections send nothing, ever.
// Secrets: RESEND_API_KEY, FROM_EMAIL, WEBHOOK_SECRET (set with `supabase secrets set`).
import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) return new Response('no', { status: 401 });
  const { record, old_record } = await req.json();
  if (record?.status !== 'accepted' || old_record?.status === 'accepted') return new Response('ignored');

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: u } = await admin.auth.admin.getUserById(record.user_id);
  const email = u?.user?.email;
  if (!email) return new Response('no email');

  // The email says nothing else: no member count, no tenure, no link that exposes anyone.
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('FROM_EMAIL'),
      to: email,
      subject: 'You’re in.',
      text: 'You’re in.\n\nYour acceptance doesn’t expire. Open lettered whenever you’re ready.',
    }),
  });
  return new Response(res.ok ? 'sent' : 'failed', { status: res.ok ? 200 : 500 });
});
