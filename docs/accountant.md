# The Accountant

lettered's own subscription billing. No RevenueCat, no third party. Apple says what happened, the database keeps the books, and eight checkers make sure the books are right.

## How money becomes membership

1. The person taps Subscribe. The app buys through Apple (StoreKit 2) and stamps the purchase with their account id.
2. Apple signs the purchase. The app sends that proof to `store-claim`. The function checks Apple's signature, then attaches the purchase to the signed-in person. First claim wins.
3. Apple also sends a signed notice to `store-notification` for everything that happens afterwards: renewal, failed payment, refund, expiry. Every notice is signature-checked before it is believed. The notice's unique id makes Apple's retries harmless, and older notices arriving late are ignored.
4. All of it lands in the database (`subscriptions`, `store_events`). `recompute_membership` turns the books into the one thing the app reads, `memberships.active_until`.
5. The app never decides who is a member. It only reads.

Rule that runs through everything: when anything is unclear, access ends at the date Apple last promised. It never extends on a guess. Only people the committee accepted can become members by paying. Roster and code members are never touched.

## The checkers

The Accountant runs these every 30 minutes (inside the database, `accountant_run()`), in this order: fix the books first, then look for what is wrong with them.

| Worry | Checker | What it does |
| --- | --- | --- |
| Payments failing | `grace` | Moves failed payments through grace, then retry, then over. Closes access when the window ends. Lists everyone currently at risk. |
| Refunds | `refunds` | A refunded or revoked purchase can never still hold a membership. Closes it and logs it. |
| Testing | `sandbox` | Test purchases grant access only while `allow_sandbox` is on. Reminds you to turn it off before launch, and closes any that slip through after. |
| Drift | `drift` | Rebuilds every membership from the books. Any that differ are corrected and logged. |
| Renewals | `renewals` | A subscription past its paid-through date with no notice since means Apple's message got lost. Access is already closed (fails safe). Flags it, and the Accountant asks Apple directly. |
| Two accounts | `two_accounts` | One person paying on two Apple IDs. Someone claiming a purchase that is already taken. |
| Orphans | `orphans` | Paid but never claimed. Owner deleted their account but Apple still bills them. Paid but never accepted (refund needed). |
| Lost notices | `gaps` | A notice that arrived but did not apply. No notice at all in 40 days while people are paying. |

**Restore purchases** is the same claim step run again. It also heals a missed renewal.

## Reading it

In the Supabase SQL editor:

```sql
select * from accountant_open;     -- what needs you, worst first
select * from accountant_ledger;   -- every subscription: who, status, paid through
select * from accountant_runs order by ran_at desc limit 5;
```

Things marked `auto_fixed` were fixed by the Accountant and kept as a log. Everything open in `accountant_open` is yours.

## The runner (`functions/accountant`)

Does what SQL cannot: asks Apple's server API what is true right now about anything the checkers could not account for (`accountant_needs_resync`), applies the answer, re-runs the checkers, and emails you only when something new needs a person. Call it with the header `x-accountant-secret`. It is optional. Without it the SQL checkers still run and everything above works. It just cannot repair a lost notice by itself.

## What is tested

`cd supabase && npm install && npm test`

- `tests/accountant.mjs`: 67 checks on a real Postgres. Buy, renew, duplicate and late notices, refund and reversal, grace and retry, two accounts, unaccepted buyers, roster members untouched, drift, lost renewals healed by Restore, deleted owners, stuck and silent notifications, sandbox, and that the app can reach none of it.
- `tests/apple.mjs`: 23 checks of the signature logic. A stand-in "Apple" (a certificate chain made in the test, with Apple's markers) signs notifications. Real ones are accepted. Forged, edited, wrong-app and garbage ones are rejected. Verified data then goes through the database end to end.

Not tested, because it needs Apple: the real Apple certificate chain and keys, Apple's server API, and the StoreKit purchase sheet on a device. Test those in the sandbox before launch (below).

## Connecting it (you)

1. **Apple.** LLC, D-U-N-S, Developer Program as an organization, Paid Apps agreement, bank and tax.
2. **App Store Connect.** Create the app (`club.lettered.app`), a subscription group, and the product `lettered_monthly` at $7.99. Note the app's numeric Apple ID. Create an In-App Purchase API key (Users and Access > Integrations > In-App Purchase) and keep the `.p8`, key id and issuer id.
3. **Supabase.** Apply the migration. Turn on the `pg_cron` extension (Database > Extensions) so the 30-minute run happens. Then:

```bash
cd supabase
npx supabase login
npx supabase link --project-ref pexjmvvhdzierqzvdeki
npx supabase secrets set APPLE_BUNDLE_ID=club.lettered.app APPLE_APP_ID=<numeric id> ACCOUNTANT_SECRET=<long random string>
npx supabase secrets set APPLE_ISSUER_ID=<id> APPLE_KEY_ID=<id> APPLE_PRIVATE_KEY="$(cat AuthKey_XXXX.p8)"   # for resyncs
npx supabase functions deploy store-notification --no-verify-jwt
npx supabase functions deploy store-claim
npx supabase functions deploy accountant --no-verify-jwt
```

4. **App Store Connect > App Information > App Store Server Notifications.** Set both the Production and Sandbox URL to `https://pexjmvvhdzierqzvdeki.supabase.co/functions/v1/store-notification`, version 2. Use "Request a test notification" and check `select * from store_events`.
5. **Sandbox test** (TestFlight with a sandbox tester): buy, see membership appear; cancel and let it expire; refund from the sandbox tester settings; restore on a second device. Watch `accountant_open` stay empty.
6. **Before launch:** `update accountant_settings set value = 'false' where key = 'allow_sandbox';`
7. **Optional alerts:** `npx supabase secrets set RESEND_API_KEY=... FROM_EMAIL=hello@letteredclub.com ALERT_TO=<your email>`, then have `pg_cron` call the `accountant` function hourly with the secret header.

## Offer codes (replaces personal codes on iPhone)

Apple subscription offer codes are redeemed in the App Store and arrive as ordinary notifications (`OFFER_REDEEMED`, then renewals), so the Accountant already handles them. Decide in App Store Connect whether a code is a free period or a discount. A free first month conflicts with "no free trial", so that is your call.

## Known limits

- The Apple library is used in Deno through Supabase's Node compatibility. It is well supported but has not run against the real Apple chain here.
- Family Sharing revokes are handled (`REVOKE`). Win-back and promotional offers are not built.
- Android is not built. The store layer returns "not available" there.
