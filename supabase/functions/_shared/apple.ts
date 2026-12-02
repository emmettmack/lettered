// Checking that data really came from Apple. Uses Apple's own library and Apple's public root certificates.
// Never reads a notification or a purchase without verifying its signature chain first.
import { Buffer } from 'node:buffer';
import { Environment, SignedDataVerifier, VerificationException, VerificationStatus } from '@apple/app-store-server-library';
import { ROOTS_B64 } from './certs.ts';
import type { Notification, Renewal, Transaction } from './normalize.ts';

export type AppleConfig = {
  bundleId: string;
  appAppleId?: number;          // required for Production
  roots?: Buffer[];             // tests pass their own
  online?: boolean;             // OCSP revocation checks and date checks. On in production.
};

export type Verifiers = { Production?: SignedDataVerifier; Sandbox: SignedDataVerifier };

export function makeVerifiers(cfg: AppleConfig): Verifiers {
  const roots = cfg.roots ?? ROOTS_B64.map((b) => Buffer.from(b, 'base64'));
  const online = cfg.online ?? true;
  return {
    Production: cfg.appAppleId ? new SignedDataVerifier(roots, online, Environment.PRODUCTION, cfg.bundleId, cfg.appAppleId) : undefined,
    Sandbox: new SignedDataVerifier(roots, online, Environment.SANDBOX, cfg.bundleId),
  };
}

// A notice for the other environment can fail on the environment OR on the app id (Apple's library checks the app id first,
// and sandbox notices carry none). The signature chain is always checked before either, so trying the next one is safe.
const tryNext = (e: unknown) =>
  e instanceof VerificationException && (e.status === VerificationStatus.INVALID_ENVIRONMENT || e.status === VerificationStatus.INVALID_APP_IDENTIFIER);

/** Apple sends sandbox and production notices to the same address. Try production, then sandbox. If both refuse, refuse. */
async function either<T>(v: Verifiers, fn: (x: SignedDataVerifier) => Promise<T>): Promise<T> {
  const order = [v.Production, v.Sandbox].filter((x): x is SignedDataVerifier => !!x);
  let last: unknown;
  for (const x of order) {
    try { return await fn(x); } catch (e) { last = e; if (!tryNext(e)) throw e; }
  }
  throw last;
}

export type Decoded = { n: Notification; tx: Transaction | null; ren: Renewal | null };

export async function decodeNotification(v: Verifiers, signedPayload: string): Promise<Decoded> {
  return either(v, async (x) => {
    const n = (await x.verifyAndDecodeNotification(signedPayload)) as Notification & { data?: { signedTransactionInfo?: string; signedRenewalInfo?: string; environment?: string } };
    const tx = n.data?.signedTransactionInfo ? ((await x.verifyAndDecodeTransaction(n.data.signedTransactionInfo)) as Transaction) : null;
    const ren = n.data?.signedRenewalInfo ? ((await x.verifyAndDecodeRenewalInfo(n.data.signedRenewalInfo)) as Renewal) : null;
    return { n, tx, ren };
  });
}

export async function decodeTransaction(v: Verifiers, signedTransaction: string): Promise<Transaction> {
  return either(v, async (x) => (await x.verifyAndDecodeTransaction(signedTransaction)) as Transaction);
}

export async function decodeRenewal(v: Verifiers, signedRenewal: string): Promise<Renewal> {
  return either(v, async (x) => (await x.verifyAndDecodeRenewalInfo(signedRenewal)) as Renewal);
}
