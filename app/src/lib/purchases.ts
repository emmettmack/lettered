// Web and anywhere without the App Store: purchases are not available.
// The real thing is purchases.ios.ts. Both share the types in purchases.types.ts.
import type { Store } from './purchases.types';
export type { Offer, Store } from './purchases.types';

export const store: Store = {
  available: false,
  offer: async () => null,
  buy: async () => 'cancelled',
  restore: async () => 'nothing',
};
