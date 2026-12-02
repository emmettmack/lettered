# In-app purchase plan

One subscription, `lettered_monthly`, $7.99 a month. Apple takes 15% under the Small Business Program, 30% otherwise.

## How it fits

1. The accepted screen opens the membership sheet (`app/src/app/membership.tsx`).
2. The sheet asks the store (`app/src/lib/purchases.ts`) for the localized price and buys.
3. RevenueCat tells our webhook (`supabase/functions/revenuecat-webhook`).
4. The webhook calls `apply_store_event` (migration `20261201010000_store_membership.sql`), which writes the `memberships` row with the date the paid period ends. Renewals extend it, expiry ends it.
5. The app polls `isMember()` after a purchase and moves in once the row exists. The server decides. The app never marks anyone a member.

Rules built in: only accepted applicants can become members this way, roster and code members are never overwritten, and the function can only be called by the webhook (service role).

## Built and tested

- Migration and function, tested on an in-memory Postgres: buy, renew, expire, not-accepted ignored, roster untouched, app can't call it.
- Webhook function written, not deployed.
- Membership sheet: buy, price from the store, Restore, waiting for the server. Inactive until the store is connected (`store.available` is false).

## Not built (needs accounts)

Order matters. The first three block everything after them.

1. **Apple.** LLC, D-U-N-S, Developer Program as an organization, Paid Apps agreement, bank and tax.
2. **App Store Connect.** Create the app (bundle `club.lettered.app`), a "lettered membership" subscription group, product `lettered_monthly` at $7.99, a paywall screenshot for review.
3. **RevenueCat.** Project, iOS app, entitlement `member`, a default offering with the product, the iOS public key.
4. **Connect the store.** `npx expo install react-native-purchases`, configure with `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, call `logIn(<supabase user id>)`, return a real `Store` from `purchases.ts`. This needs a dev build (`eas build --profile development`), not Expo Go.
5. **Deploy.** Apply the migration. `supabase functions deploy revenuecat-webhook`. Set `REVENUECAT_WEBHOOK_SECRET`, then add the webhook in RevenueCat with `Authorization: Bearer <same secret>`.
6. **Test.** Sandbox tester accounts, then TestFlight: buy, renew, cancel, restore, delete account while subscribed.
7. **Offer codes.** Apple subscription offer codes replace personal codes. Decide first whether a code is a free month or a discount (a free month conflicts with "no free trial").

## Watch for

- A paid user who was never accepted is ignored by the server. The app should never show them the paywall, but if it happens they paid Apple and got nothing. Refund through App Store Connect.
- Deleting an account does not cancel the subscription. Tell people in the confirmation, and link to Apple subscription settings.
