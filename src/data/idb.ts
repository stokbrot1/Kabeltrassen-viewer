/**
 * A tiny promise wrapper over IndexedDB (no dependency). Used by the app and by the
 * service worker (`src/sw.ts`), so both open the database with the same version and stores.
 */
import { DB_NAME, DB_VERSION, STORES, type KvAdapter, type StoreName } from './kv';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = factory.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    r.onsuccess = () => {
      const db = r.result;
      // Another tab (or a new service worker) wants to upgrade: let it.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('database blocked'));
  });
}

export function idbAdapter(factory?: IDBFactory): KvAdapter {
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => {
    if (!dbp) {
      dbp = openDb(factory).catch((e: unknown) => {
        dbp = null;
        throw e;
      });
    }
    return dbp;
  };
  return {
    async get<T>(store: StoreName, key: string) {
      const tx = (await db()).transaction(store, 'readonly');
      return (await req(tx.objectStore(store).get(key))) as T | undefined;
    },
    async getAll<T>(store: StoreName) {
      const tx = (await db()).transaction(store, 'readonly');
      return (await req(tx.objectStore(store).getAll())) as T[];
    },
    async put(store, key, value) {
      const tx = (await db()).transaction(store, 'readwrite');
      tx.objectStore(store).put(value, key);
      await done(tx);
    },
    async batch(store, puts, deletes = []) {
      if (puts.length === 0 && deletes.length === 0) return;
      const tx = (await db()).transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      for (const k of deletes) os.delete(k);
      for (const [k, v] of puts) os.put(v, k);
      await done(tx);
    },
    async delete(store, key) {
      const tx = (await db()).transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      await done(tx);
    },
  };
}
