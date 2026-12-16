/** In-memory {@link KvAdapter} for tests and for browsers without IndexedDB. Values are cloned like IndexedDB does. */
import { STORES, type KvAdapter, type StoreName } from './kv';

const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v));

export function memoryAdapter(): KvAdapter & { dump(store: StoreName): Map<string, unknown> } {
  const data = new Map<StoreName, Map<string, unknown>>(STORES.map((s) => [s, new Map()]));
  const s = (name: StoreName) => data.get(name)!;
  return {
    dump: (name) => s(name),
    get: async <T>(store: StoreName, key: string) => clone(s(store).get(key)) as T | undefined,
    getAll: async <T>(store: StoreName) => [...s(store).values()].map(clone) as T[],
    put: async (store, key, value) => {
      s(store).set(key, clone(value));
    },
    batch: async (store, puts, deletes = []) => {
      for (const k of deletes) s(store).delete(k);
      for (const [k, v] of puts) s(store).set(k, clone(v));
    },
    delete: async (store, key) => {
      s(store).delete(key);
    },
  };
}
