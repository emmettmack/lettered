# Lettered

Read this file, then `docs/product.md` and `docs/brand.md`, before changing anything. Where they disagree with this file, this file wins and the doc should be fixed.

## What it is

A members-only dating app for athletes. It sits between Surf Dating and Raya, with Raya-level prestige and a strong sense of lore. Emmett's partner (based in Colorado) founded it. It is being formed as a Colorado LLC. Emmett (USC sprinter, PR major) runs the build and can reach many D1 athletes through USC.

Tone: if I don't want you, you want me.

## Who gets in

- **The Roster.** Olympians, pros and top D1 athletes. Invited directly, approved fast after a roster check.
- **Everyone else applies and waits blind.** Gym workers, fitness influencers, surfers, skaters, other collegiate athletes. Nobody sees a waitlist position. Approval arrives as a surprise acceptance email, and then they pay.
- Growth is word of mouth only. No ads, no press.

## Locked decisions

- Nobody uses it free. Entry is a credit card or a personal code Emmett gives to friends.
- $7.99/month. The paywall comes before any access. No free trial.
- Acceptance never expires.
- Friends mode stays.
- Waitlist UI and networking/career features are cut for now.
- Discretion is mandatory. No public member counts, no tenure badges, nothing that publicly marks someone as being on a dating app.
- The prototype is rebuilt from scratch. Do not patch the old one.

## Priorities

1. An extremely refined look. Goal #1. Every screen premium and minimal, never template-like.
2. Retention. Give people a reason to keep opening the app after they match.
3. Launch in LA first (pro and D1 athletes), then expand to all collegiate.

## Timeline

Off the ground within 30 days of 2026-11-23. Must be out before Christmas break.

## Open issue

An interest survey promised early-access signups (email/phone) their first month free at launch. That conflicts with "no free trial". The proposed fix is in the plan and needs Emmett's sign-off before anything is built on it. Until then, add no free-month logic anywhere.

## Repo state

- `app/`: the real product. Expo (React Native, SDK 58) with Expo Router, TypeScript. Every screen is navigable on mock data: cover, invite, apply, received, the email, accepted, subscription sheet, code, Discover (Date/Friends), match, messages, chat, You. See `app/README.md`.
- `assets/logo/`: the torch, as SVG. `torch.svg` is the square app icon, `torch-transparent.svg` is the mark alone.
- `prototype/index.html`: the old single-file prototype. Reference only. Delete once Ben and Emmett agree the app has replaced it.
- `index.html`: redirects GitHub Pages to the old prototype.
- `docs/product.md`, `docs/brand.md`: accurate. Brand colors, fonts and approved copy are binding. `docs/palette.html` is superseded by brand.md.
- `supabase/`: schema, access rules, acceptance-email function. Supabase is the backend. The app calls it through `app/src/lib/api.ts` once `app/.env` has a project URL and key; without them it runs on mock data. See `supabase/README.md`.
- `replica/`: recon of Raya (what makes it feel exclusive). Reference only.
- The app is wired to Supabase (email-code sign-in, apply with photos, codes, deck, matches, chat, travel, block/report, account deletion). Live test needs Resend SMTP first.
- App Store prep is in `docs/app-review.md`. Report/block live on every profile and chat, 18+ is enforced in the database, personal codes are off in iOS builds (`app/src/lib/flags.ts`), and one password-only reviewer account is supported via `EXPO_PUBLIC_REVIEW_EMAIL`.
- Billing is lettered's own, no third party: `docs/accountant.md` (StoreKit 2 in the app, signed Apple notifications into Supabase, eight checkers). Built and tested, not yet connected to an Apple account.
- Not built yet: connecting payments to Apple (accounts, product, deploying the three billing functions), phone sign-in, push, the acceptance-email function deploy. Without `app/.env` everything is mocked in `app/src/lib/store.tsx` and `app/src/lib/data.ts`.
- letteredclub.com: `/` is a static landing page (`site/`), `/app/` is the real app (built with `app/.env`; the Supabase URL and publishable key are meant to be public), `/demo/` is the mock demo (built without `.env`, unlisted, reached from You > Application demo, password in `you.tsx`), plus `/privacy/`, `/terms/`, `/support/`. Publish everything with `bash scripts/publish.sh`. Never put a secret key in `.env`.
- No Xcode on Emmett's Mac yet. Verify with `npx expo start --web`; ship iOS builds with Expo's cloud build (`eas build`).

## How to work with Emmett

- Don't repeat his requests back. Do the work, then say what changed in a line or two.
- Ask before big rebuilds. Small fixes, just make them.
- Short, direct sentences. Opinion first.
- He wants work that looks extremely refined and doesn't read as AI-made.

## Rules

- Follow the brand colors and fonts exactly (`docs/brand.md`). Copy follows its voice rules.
- Never add a free trial, waitlist numbers, member numbers, tenure badges or public counts. See "Ruled out" in `docs/product.md`.
- Never tell a rejected applicant anything. No status updates, no timelines.
- No analytics, logs or emails that expose who is a member.
- Verify UI changes in a real browser or simulator before committing.
- Emmett approved building the Expo app on mock data. Payments, backend and submission still wait on his answers to the open decisions.
