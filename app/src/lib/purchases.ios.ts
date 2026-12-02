// The App Store on iPhone, through StoreKit 2 (expo-iap). Runs only in a real build (not Expo Go, not web).
// The flow:  buy -> Apple signs the transaction -> we send that signed proof to our server -> the server checks
// Apple's signature and records it -> membership follows. This file never decides who is a member.
import * as IAP from 'expo-iap';
import * as api from '@/lib/api';
import type { Store } from './purchases.types';
export type { Offer, Store } from './purchases.types';

const SKU = 'lettered_monthly';
let connected = false;
const connect = async () => { if (!connected) { await IAP.initConnection(); connected = true; } };

// Tells the server. Only a purchase the server accepted (or already had) is finished; anything else stays
// unfinished so StoreKit offers it again on the next launch.
async function claim(p: IAP.Purchase): Promise<boolean> {
  const jws = p.purchaseToken;
  if (!jws) return false;
  const status = await api.claimPurchase(jws);
  const settled = status === 'claimed' || status === 'already' || status === 'conflict' || status === 'rejected_product';
  if (settled) await IAP.finishTransaction({ purchase: p, isConsumable: false });
  return status === 'claimed' || status === 'already';
}

export const store: Store = {
  available: true,

  async offer() {
    await connect();
    const products = await IAP.fetchProducts({ skus: [SKU], type: 'subs' });
    const p = products?.[0];
    return p ? { price: `${p.displayPrice} per month` } : null;
  },

  async buy(userId) {
    await connect();
    return new Promise((resolve) => {
      let settled = false;
      const done = (r: 'bought' | 'cancelled' | 'unclaimed') => { if (settled) return; settled = true; updated.remove(); failed.remove(); resolve(r); };
      const updated = IAP.purchaseUpdatedListener(async (p) => {
        if (p.productId !== SKU) return;
        done((await claim(p).catch(() => false)) ? 'bought' : 'unclaimed');
      });
      const failed = IAP.purchaseErrorListener(() => done('cancelled'));
      // The person's id travels inside the purchase. The server refuses a purchase stamped with anyone else's.
      IAP.requestPurchase({ request: { apple: { sku: SKU, appAccountToken: userId } }, type: 'subs' }).catch(() => done('cancelled'));
    });
  },

  async restore() {
    await connect();
    await IAP.restorePurchases();
    const owned = (await IAP.getAvailablePurchases()).filter((p) => p.productId === SKU);
    let any = false;
    for (const p of owned) if (await claim(p).catch(() => false)) any = true;
    return any ? 'restored' : 'nothing';
  },
};
