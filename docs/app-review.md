# App Review

What Apple checks, what the app does about it, and what is still open. Written from memory of Apple's guidelines. Re-read them at developer.apple.com/app-store/review/guidelines before you submit.

## What the app already does

| Rule | What we do |
| --- | --- |
| 1.2 Report and block | "⋯" on every profile in Discover and in every chat. Report asks why, then reports and blocks in one step. Block works on its own. |
| 1.2 Act within 24 hours | Reports land in `open_reports` (SQL editor: `select * from open_reports;`). Someone checks it daily. Three people reporting one member pauses that member automatically until a person looks. |
| 1.2 Objectionable content | Every applicant's photos are reviewed by the committee before they can be seen by anyone. Nothing from a non-member is ever visible. No automatic image scanning yet. |
| 1.2 Contact info | letteredclub.com/support and hello@letteredclub.com. Linked in You, on the paywall and on the accepted screen. |
| 5.1.1 Account deletion | You > Delete my account. Two taps. Removes everything. |
| 5.1.1 Privacy policy | letteredclub.com/privacy, linked in the app and for App Store Connect. |
| Age | 18+ checked in the app and enforced in the database (`submit_application` rejects under 18). |
| Permissions | Photo library only, with a plain reason. No camera, no tracking, no device location. |
| 3.1.2 Subscription sheet | Price, renewal terms, Restore purchases, terms and privacy links. |
| 3.1.1 Codes | Personal codes are off in iOS builds (`lib/flags.ts`). Use Apple offer codes. |

## Still open before you submit

1. **In-app purchase.** The Subscribe button is a stand-in. Built (see `docs/accountant.md`) but not yet connected: needs the Apple account, the App Store Connect product, and the functions deployed. Without it Apple will reject the build.
2. **Business account.** LLC, D-U-N-S number, Apple Developer Program as an organization, Paid Apps agreement, bank and tax info.
3. **Reviewer account.** Reviewers can't read an emailed code. Make one Supabase user with a password (Auth > Users > Add user, auto-confirm), add a `memberships` row for it, and build with `EXPO_PUBLIC_REVIEW_EMAIL` set to that address. Only that address shows a password field. Give the email and password in the review notes.
4. **Demo content.** The reviewer must see people in Discover, a match and a chat. Seed a handful of members, with photos you have the right to use. Do this before submission. Not done.
5. **HTTPS.** Apple needs https URLs. GitHub is still issuing the certificate for letteredclub.com.
6. **hello@letteredclub.com** must receive mail. Not set up yet.
7. **Differentiation (4.3).** Dating is a crowded category. The listing has to say plainly what is different: members are athletes, admitted by a committee, nobody is on a public list. Today the app asks what you do and for photos. If the listing says "verified athletes", the app should collect something checkable (a school email or a roster link). Decide, then match the wording to what the app really does.
8. **Age rating.** Answer the questionnaire honestly: user-generated content, unrestricted chat between users, mature themes (dating). Expect 18+.
9. **Privacy label.** Collected and linked to the user: email, name, birthday, photos, other content (song, bio), coarse location (home city and trips), user content (messages), identifiers. Not used for tracking. Not sold.

## Review notes (paste into App Store Connect)

lettered is a private room for athletes. People apply, a committee reviews each application, and accepted members subscribe. Nothing about any person is visible outside the app.

To review: sign in with the account below. It is already accepted and subscribed, so it opens straight to Discover.

Email: (reviewer email)
Password: (reviewer password)

Safety: every profile and chat has a report and block control (the "⋯" menu). Reporting also blocks. Reports are reviewed within 24 hours and three reports on one member pause that member automatically. Account deletion is in You. Users must be 18 or older, enforced in the app and the database. Contact: hello@letteredclub.com.

## Moderation, daily

1. Open the Supabase SQL editor and run `select * from open_reports;`
2. For each row: look at the person. Remove them (delete the account) or clear the report.
3. Mark it done: `update reports set status = 'actioned', resolved_at = now() where id = '...';` (or `'dismissed'`).
4. Nothing older than 24 hours stays open.
