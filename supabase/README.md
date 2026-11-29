# Supabase backend

One migration holds the whole schema: `migrations/20261129000000_init.sql`.

## Set up (once)

1. Create a project at supabase.com (Settings > API has the URL and anon key).
2. Run the migration: SQL Editor > paste the file > Run. (Or `supabase link` then `supabase db push`.)
3. Auth > Providers: turn on Phone (needs a Twilio account) and Email.
4. Put the URL and anon key in `app/.env` (copy `app/.env.example`). Without them the app runs on mock data.
5. Deploy the email function and set its secrets:
   `supabase functions deploy accept-application`
   `supabase secrets set RESEND_API_KEY=... FROM_EMAIL=... WEBHOOK_SECRET=...`
6. Database > Webhooks: on `applications` UPDATE, call the function with header `x-webhook-secret`.

## How it works

- Clients never read other people's rows. They call `discover_deck`, `my_matches` and friends, which return safe columns only.
- `my_application_state()` returns `none`, `received` or `accepted`. A rejection reads as `received` forever.
- Review applications in the Table Editor: set `applications.status` to `accepted`. The webhook sends the email. Rejecting sends nothing.
- Add a member by hand: insert into `memberships` with `source = 'roster'`.
- Codes: insert `encode(digest('the-code','sha256'),'hex')` into `codes.code_hash`. Plain codes are never stored. Five tries an hour per user.
- Two screenshot strikes pause a profile.
- `delete_my_account()` is the in-app deletion Apple requires.

## Not built

Payments (Apple IAP vs Stripe is still undecided, so `memberships` is written by hand or by code only), the app screens for phone sign-in, photo upload and report/block UI, push notifications. The typed calls for most of these are in `app/src/lib/api.ts`.

The migration was checked by running it on an in-process Postgres with mock auth. Row level security was not exercised there, so test the policies against a real project before launch.
