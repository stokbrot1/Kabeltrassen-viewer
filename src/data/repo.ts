/**
 * The app's storage, on top of a {@link KvAdapter}.
 *
 * - `accounts`: Account by id. `games`: GameRecord by id. `reports`: StoredReport by gameId.
 * - `meta`: `selection`, `lastSync` (accountId → ms), `reviewed` (small index of finished reports
 *   so the Games list never has to read whole reports), `aliases` (old game id → new id after a
 *   shared PGN was merged with its chess.com record), `pendingShare` (written by the service worker).
 *
 * Report reads and writes follow aliases, so an analysis that started under a shared game's
 * `pgn:` id keeps saving to the right record after the merge.
 */
import type { Account, AccountSelection, GameRecord, GameReport } from '../shared/types';
import { idbAdapter } from './idb';
import type { KvAdapter } from './kv';
import { memoryAdapter } from './memory';
import { PENDING_SHARE_KEY, type SharePayload } from './share';

export interface StoredReport extends GameReport {
  /** True when the deep pass finished too (otherwise the labels come from the fast pass). */
  deep: boolean;
  savedAt: number;
}

export interface ReviewedEntry {
  white: number;
  black: number;
  scoringVersion: number;
}

export type ReviewedIndex = Record<string, ReviewedEntry>;

export interface Repo {
  listAccounts(): Promise<Account[]>;
  putAccount(a: Account): Promise<void>;
  deleteAccount(id: string): Promise<void>;

  listGames(): Promise<GameRecord[]>;
  getGame(id: string): Promise<GameRecord | undefined>;
  /** Writes and deletes games in one transaction. */
  saveGames(puts: GameRecord[], deletes?: string[]): Promise<void>;

  getReport(gameId: string): Promise<StoredReport | undefined>;
  putReport(report: GameReport, deep: boolean): Promise<void>;
  /** Moves a stored report (and its index entry) to a new game id and remembers the alias. */
  rekeyReport(from: string, to: string): Promise<void>;
  reviewedIndex(): Promise<ReviewedIndex>;
  /** Called after any report write. Returns an unsubscribe function. */
  onReportsChanged(cb: () => void): () => void;

  getSelection(): Promise<AccountSelection | undefined>;
  setSelection(s: AccountSelection): Promise<void>;
  getLastSync(): Promise<Record<string, number>>;
  setLastSync(v: Record<string, number>): Promise<void>;
  /** Training state (puzzle rating, opening progress), kept in `meta` under `train.<key>`. */
  getTrain<T>(key: string): Promise<T | undefined>;
  setTrain(key: string, value: unknown): Promise<void>;
  /** Reads and deletes the share the service worker stored. */
  takePendingShare(): Promise<SharePayload | undefined>;
}

export function createRepo(kv: KvAdapter): Repo {
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((l) => l());
  // Read-modify-write of the meta index and aliases happens one at a time.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = chain.then(fn, fn);
    chain = p.catch(() => undefined);
    return p;
  };

  const aliases = async () => (await kv.get<Record<string, string>>('meta', 'aliases')) ?? {};
  const resolve = async (id: string) => {
    const a = await aliases();
    let cur = id;
    for (let i = 0; i < 10 && a[cur]; i++) cur = a[cur]!;
    return cur;
  };
  const index = async () => (await kv.get<ReviewedIndex>('meta', 'reviewed')) ?? {};

  return {
    listAccounts: async () => (await kv.getAll<Account>('accounts')).sort((x, y) => x.addedAt - y.addedAt),
    putAccount: (a) => kv.put('accounts', a.id, a),
    deleteAccount: (id) => kv.delete('accounts', id),

    listGames: () => kv.getAll<GameRecord>('games'),
    getGame: (id) => kv.get<GameRecord>('games', id),
    saveGames: (puts, deletes = []) => kv.batch('games', puts.map((g) => [g.id, g] as [string, unknown]), deletes),

    getReport: async (gameId) => kv.get<StoredReport>('reports', await resolve(gameId)),
    putReport: (report, deep) =>
      serial(async () => {
        const id = await resolve(report.gameId);
        const stored: StoredReport = { ...report, gameId: id, deep, savedAt: Date.now() };
        await kv.put('reports', id, stored);
        if (report.complete) {
          const idx = await index();
          idx[id] = { white: report.white.accuracy, black: report.black.accuracy, scoringVersion: report.scoringVersion };
          await kv.put('meta', 'reviewed', idx);
        }
        changed();
      }),
    rekeyReport: (from, to) =>
      serial(async () => {
        if (from === to) return;
        const a = await aliases();
        a[from] = to;
        await kv.put('meta', 'aliases', a);
        const r = await kv.get<StoredReport>('reports', from);
        if (r) {
          await kv.batch('reports', [[to, { ...r, gameId: to }]], [from]);
          const idx = await index();
          if (idx[from]) {
            idx[to] = idx[from]!;
            delete idx[from];
            await kv.put('meta', 'reviewed', idx);
          }
        }
        changed();
      }),
    reviewedIndex: index,
    onReportsChanged: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },

    getSelection: () => kv.get<AccountSelection>('meta', 'selection'),
    setSelection: (s) => kv.put('meta', 'selection', s),
    getLastSync: async () => (await kv.get<Record<string, number>>('meta', 'lastSync')) ?? {},
    setLastSync: (v) => kv.put('meta', 'lastSync', v),
    getTrain: <T,>(key: string) => kv.get<T>('meta', `train.${key}`),
    setTrain: (key, value) => kv.put('meta', `train.${key}`, value),
    takePendingShare: async () => {
      const p = await kv.get<SharePayload>('meta', PENDING_SHARE_KEY);
      if (p) await kv.delete('meta', PENDING_SHARE_KEY);
      return p;
    },
  };
}

let shared: Repo | null = null;

/** The app's repository: IndexedDB when the browser has it, otherwise memory (nothing survives a reload). */
export function getRepo(): Repo {
  if (!shared) shared = createRepo(typeof indexedDB !== 'undefined' ? idbAdapter() : memoryAdapter());
  return shared;
}

/** Tests: replace the shared repository. */
export function setRepo(repo: Repo | null): void {
  shared = repo;
}
