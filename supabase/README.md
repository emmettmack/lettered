# Supabase backend

Two migrations hold everything, run in order: `20261129000000_init.sql` (schema, rules, functions) then `20261129010000_grants_and_apply.sql` (table grants, `submit_application`, block fix). Both are already applied to the Lettered project.

## Set up (once)

1. Create a project at supabase.com (Settings > API has the URL and anon key).
2. Run the migration: SQL Editor > paste the file > Run. (Or `supabase link` then `supabase db push`.)
3. Auth > Providers: Email is on. The app signs in with an emailed code (8 digits), so the Magic Link email template must contain `{{ .Token }}`. Supabase only lets you edit templates once custom SMTP is set up (Auth > Emails > SMTP Settings). Use Resend. The default mail service also only emails your own team and is capped at a few an hour, so it can't be used for real members. Phone sign-in can replace this later (needs Twilio).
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

## What's wired

With `app/.env` set, the app signs in by email code, submits applications with real photo uploads, redeems codes, loads the daily deck, matches, chats in realtime, syncs travel windows and settings, blocks and reports, logs screenshot strikes, and signs out or deletes the account. Without `.env` it runs on mock data. **Never publish the web demo with `.env` present**: move it aside first so the build has no project keys.

## Not built (Apple IAP vs Stripe is still undecided, so `memberships` is written by hand or by code only), the app screens for phone sign-in, photo upload and report/block UI, push notifications. The typed calls for most of these are in `app/src/lib/api.ts`.

Both migrations were tested on an in-process Postgres under the `authenticated` and `anon` roles with row level security on: forging memberships, doors, senders and matches is refused, non-members get an empty deck, rejections read as received, blocks stop messages. Still do one end-to-end pass with real accounts before launch.
