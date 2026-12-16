/**
 * The smallest key-value interface the app needs from storage. Two implementations:
 * real IndexedDB (`idb.ts`, browser and service worker) and an in-memory one (`memory.ts`, tests).
 *
 * All stores use out-of-line keys: games by `id`, reports by `gameId`, accounts by `id`,
 * meta by a fixed name (`selection`, `lastSync`, `pendingShare`, ...).
 */
export const DB_NAME = 'kibitz';
export const DB_VERSION = 1;
export const STORES = ['accounts', 'games', 'reports', 'meta'] as const;
export type StoreName = (typeof STORES)[number];

export interface KvAdapter {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  put(store: StoreName, key: string, value: unknown): Promise<void>;
  /** Several writes and deletes in one transaction. */
  batch(store: StoreName, puts: Array<[string, unknown]>, deletes?: string[]): Promise<void>;
  delete(store: StoreName, key: string): Promise<void>;
}
