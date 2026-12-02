// The App Store, behind one small interface. Screens never talk to a purchase SDK directly.
// Not connected yet: `store.available` is false, so the paywall shows "Membership opens at launch."
// To connect: install react-native-purchases, configure it with EXPO_PUBLIC_REVENUECAT_IOS_KEY,
// call logIn(<supabase user id>) and return a Store that implements these four calls.
// Membership itself is never decided here. The webhook writes it to the database (see docs/iap-plan.md).

export type Offer = { price: string };

export type Store = {
  available: boolean;
  /** Localized price from the App Store. Apple requires showing this, not a hard-coded number. */
  offer(): Promise<Offer | null>;
  buy(userId: string): Promise<'bought' | 'cancelled'>;
  restore(userId: string): Promise<void>;
};

const unavailable: Store = {
  available: false,
  offer: async () => null,
  buy: async () => 'cancelled',
  restore: async () => {},
};

export const store: Store = unavailable;
