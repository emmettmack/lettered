// Secrets live in Supabase (Edge Functions > Secrets). Nothing here is in the repo.
//   APPLE_BUNDLE_ID   club.lettered.app
//   APPLE_APP_ID      the numeric Apple ID of the app (App Store Connect > App Information). Needed for production.
//   APPLE_ISSUER_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY   an App Store Connect API key (.p8 contents). Needed for resyncs only.
//   ACCOUNTANT_SECRET a long random string. Whoever calls the Accountant must send it.
//   RESEND_API_KEY, FROM_EMAIL, ALERT_TO   optional: email when something needs a person.
import { makeVerifiers } from './apple.ts';

declare const Deno: { env: { get(k: string): string | undefined } };
export const env = (k: string) => Deno.env.get(k);

let cached: ReturnType<typeof makeVerifiers> | null = null;
export function verifiers() {
  if (!cached) {
    const bundleId = env('APPLE_BUNDLE_ID');
    if (!bundleId) throw new Error('APPLE_BUNDLE_ID is not set');
    const app = env('APPLE_APP_ID');
    cached = makeVerifiers({ bundleId, appAppleId: app ? Number(app) : undefined });
  }
  return cached;
}
