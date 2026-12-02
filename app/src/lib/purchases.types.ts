export type Offer = { price: string };

export type Store = {
  /** False where purchases can't happen (web, Expo Go, Android for now). The paywall then shows "Membership opens at launch." */
  available: boolean;
  /** Localized price straight from the App Store. Apple requires showing this, not a hard-coded number. */
  offer(): Promise<Offer | null>;
  /**
   * Buys, then tells our server about it. Never grants anything itself: the server decides.
   * 'unclaimed' = Apple took the money but our server could not be reached yet. Restore finishes the job.
   */
  buy(userId: string): Promise<'bought' | 'cancelled' | 'unclaimed'>;
  /** Re-attaches purchases Apple says this Apple ID owns. Also heals a missed renewal. */
  restore(userId: string): Promise<'restored' | 'nothing'>;
};
