/**
 * What the cloud layer keeps on this device only (never synced):
 *  - the unlocked data key, as a non-extractable CryptoKey in IndexedDB (scripts can use it
 *    while the app is open but can't read its bytes), removed on sign-out;
 *  - which account owns the local data, so a second account on the same device never
 *    absorbs someone else's finances;
 *  - sync bookkeeping (last pull time, fingerprints).
 */
import type { SyncStateStore, SyncStateData } from '@finora/data/sync';

const DB = 'finora-keys';
const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('keys');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((res, rej) => {
    const req = fn(db.transaction('keys', mode).objectStore('keys'));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  }).finally(() => db.close());
}

export const deviceKeys = {
  get: (uid: string) => tx<CryptoKey | undefined>('readonly', (s) => s.get(uid) as IDBRequest<CryptoKey | undefined>),
  put: (uid: string, key: CryptoKey) => tx('readwrite', (s) => s.put(key, uid)).then(() => undefined),
  remove: (uid: string) => tx('readwrite', (s) => s.delete(uid)).then(() => undefined),
};

const OWNER = 'finora.owner';
export const localOwner = {
  get: () => { try { return localStorage.getItem(OWNER); } catch { return null; } },
  set: (uid: string) => { try { localStorage.setItem(OWNER, uid); } catch { /* private mode */ } },
  clear: () => { try { localStorage.removeItem(OWNER); } catch { /* private mode */ } },
};

export function syncState(uid: string): SyncStateStore & { clear(): void } {
  const k = `finora.sync.${uid}`;
  return {
    async load() { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as SyncStateData) : undefined; } catch { return undefined; } },
    async save(s) { try { localStorage.setItem(k, JSON.stringify(s)); } catch { /* quota: next run re-checks */ } },
    clear() { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };
}
