// Pure functions: Apple's decoded data in, a ledger event out. No network, no Deno, so they run in tests.
// The ledger itself (the rules) lives in SQL: see migrations/20261202000000_accountant.sql.

export type Notification = { notificationType?: string; subtype?: string; notificationUUID?: string; signedDate?: number; data?: { environment?: string } };
export type Transaction = { originalTransactionId?: string; productId?: string; expiresDate?: number; appAccountToken?: string; environment?: string; bundleId?: string };
export type Renewal = { originalTransactionId?: string; autoRenewStatus?: number; gracePeriodExpiresDate?: number };

export type IngestEvent = {
  uuid: string; type: string; subtype: string | null; otid: string | null; product: string | null; env: 'Production' | 'Sandbox';
  expires_ms: number | null; grace_ms: number | null; signed_ms: number; auto_renew: boolean | null;
};

// Xcode and local testing are not the real store: treat them as sandbox.
export const toEnv = (e?: string): 'Production' | 'Sandbox' => (e === 'Production' ? 'Production' : 'Sandbox');

/** One verified App Store Server Notification V2 becomes one ledger event. */
export function toIngest(n: Notification, tx?: Transaction | null, ren?: Renewal | null): IngestEvent {
  return {
    uuid: String(n.notificationUUID ?? ''),
    type: String(n.notificationType ?? 'UNKNOWN'),
    subtype: n.subtype ?? null,
    otid: tx?.originalTransactionId ?? ren?.originalTransactionId ?? null,
    product: tx?.productId ?? null,
    env: toEnv(n.data?.environment ?? tx?.environment),
    expires_ms: tx?.expiresDate ?? null,
    grace_ms: ren?.gracePeriodExpiresDate ?? null,
    signed_ms: Number(n.signedDate ?? Date.now()),
    auto_renew: ren?.autoRenewStatus === undefined ? null : ren.autoRenewStatus === 1,
  };
}

// Apple's server API reports a status number for a subscription.
const STATUS = { 1: 'ACTIVE', 2: 'EXPIRED', 3: 'RETRY', 4: 'GRACE', 5: 'REVOKED' } as const;

/** What Apple says right now about one subscription (from getAllSubscriptionStatuses), as a ledger event. */
export function toResync(status: number, tx: Transaction, ren: Renewal | null | undefined, now = Date.now()): IngestEvent | null {
  const sub = STATUS[status as keyof typeof STATUS];
  if (!sub || !tx.originalTransactionId) return null;
  return {
    uuid: `resync:${tx.originalTransactionId}:${now}`,
    type: 'RESYNC', subtype: sub,
    otid: tx.originalTransactionId, product: tx.productId ?? null, env: toEnv(tx.environment),
    expires_ms: tx.expiresDate ?? null, grace_ms: ren?.gracePeriodExpiresDate ?? null, signed_ms: now,
    auto_renew: ren?.autoRenewStatus === undefined ? null : ren.autoRenewStatus === 1,
  };
}
