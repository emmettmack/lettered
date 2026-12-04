// Browser: photos only exist as temporary blob: links, which die on reload. So the photo data itself is kept
// in IndexedDB. Phones often reload the page when someone leaves to read the emailed code; nothing is lost.
import type { Draft, DraftFields } from './draft.types';

const DB = 'lettered', STORE = 'draft', KEY = 'application';
type Saved = { fields: DraftFields; photos: (Blob | null)[] };

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const req = fn(open.result.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => { resolve(req.result); open.result.close(); };
      req.onerror = () => { reject(req.error); open.result.close(); };
    };
  });
}

export async function loadDraft(): Promise<Draft | null> {
  try {
    const saved = await run<Saved | undefined>('readonly', (s) => s.get(KEY));
    return saved ? { fields: saved.fields, photos: saved.photos.map((b) => (b ? URL.createObjectURL(b) : null)) } : null;
  } catch { return null; }
}
export async function saveDraft({ fields, photos }: Draft): Promise<void> {
  try {
    const blobs = await Promise.all(photos.map(async (u) => (u?.startsWith('blob:') ? (await fetch(u)).blob() : null)));
    await run('readwrite', (s) => s.put({ fields, photos: blobs } satisfies Saved, KEY));
  } catch { /* saving is a convenience; never block the form */ }
}
export async function clearDraft(): Promise<void> {
  try { await run('readwrite', (s) => s.delete(KEY)); } catch { /* same */ }
}
