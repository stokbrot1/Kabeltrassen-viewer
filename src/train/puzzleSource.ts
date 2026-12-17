/**
 * Puzzle data: `public/puzzles/index.json` plus chunk files `public/puzzles/<bucket>/<n>.json`
 * (500 puzzles each, one 50-point rating bucket per folder), built by `scripts/build-puzzles.ts`.
 * A chunk is loaded when needed and kept in the Cache API, so visited chunks work offline.
 */
import type { PuzzleIndex, PuzzleRow } from './types';

/** Compact row in a chunk file: `[id, fen, "uci uci …", rating, "theme theme …"]`. */
export type PuzzleRowJson = [string, string, string, number, string];

export function decodeRow(r: PuzzleRowJson): PuzzleRow {
  return { id: r[0], fen: r[1], moves: r[2].split(' '), rating: r[3], themes: r[4] ? r[4].split(' ') : [] };
}

export function encodeRow(p: PuzzleRow): PuzzleRowJson {
  return [p.id, p.fen, p.moves.join(' '), p.rating, p.themes.join(' ')];
}

export interface PuzzleSourceDeps {
  /** GET a JSON file (relative to the app root, e.g. `puzzles/index.json`). */
  getJson(path: string): Promise<unknown>;
  /** Whether a file is already stored locally (used by `warm`); missing means "no". */
  has?(path: string): Promise<boolean>;
  rng?(): number;
}

export interface PuzzleSource {
  index(): Promise<PuzzleIndex>;
  chunk(bucket: number, n: number): Promise<PuzzleRow[]>;
  /** An unseen puzzle near `rating` (±100 at random), or null when none is left in reach. */
  next(rating: number, seen: ReadonlySet<string>): Promise<PuzzleRow | null>;
  /** Stores one chunk of every bucket near `rating` that has none yet, so puzzles work offline. */
  warm(rating: number): Promise<void>;
}

/** `warm` covers buckets whose centre is this close to the rating (the picker aims at ±100). */
const WARM_DISTANCE = 125;

/** How many buckets away from the target the picker looks before giving up. */
const MAX_BUCKET_DISTANCE = 40;

export function createPuzzleSource(deps: PuzzleSourceDeps): PuzzleSource {
  const rng = deps.rng ?? Math.random;
  let indexP: Promise<PuzzleIndex> | null = null;
  const chunks = new Map<string, Promise<PuzzleRow[]>>();

  const index = () => {
    if (!indexP) {
      indexP = deps.getJson('puzzles/index.json').then((j) => j as PuzzleIndex);
      indexP.catch(() => {
        indexP = null;
      });
    }
    return indexP;
  };

  const chunk = (bucket: number, n: number) => {
    const key = `${bucket}/${n}`;
    let p = chunks.get(key);
    if (!p) {
      p = deps.getJson(`puzzles/${key}.json`).then((j) => (j as PuzzleRowJson[]).map(decodeRow));
      chunks.set(key, p);
      p.catch(() => chunks.delete(key));
    }
    return p;
  };

  const shuffle = <T,>(a: T[]): T[] => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };

  async function next(rating: number, seen: ReadonlySet<string>): Promise<PuzzleRow | null> {
    const idx = await index();
    const size = idx.bucketSize;
    const starts = Object.keys(idx.buckets).map(Number).sort((a, b) => a - b);
    if (starts.length === 0) return null;
    let failed: unknown;
    const target = rating + (rng() * 200 - 100);
    // Buckets by distance from the target (centre of the bucket), nearest first.
    const order = starts
      .map((b) => ({ b, d: Math.abs(b + size / 2 - target) }))
      .sort((x, y) => x.d - y.d)
      .slice(0, MAX_BUCKET_DISTANCE)
      .map((x) => x.b);
    for (const b of order) {
      const count = idx.buckets[String(b)] ?? 0;
      const ns = shuffle(Array.from({ length: count }, (_, i) => i));
      for (const n of ns) {
        let rows: PuzzleRow[];
        try {
          rows = await chunk(b, n);
        } catch (e) {
          // Offline, only stored chunks load: try the others before giving up.
          failed = e;
          continue;
        }
        const fresh = rows.filter((r) => !seen.has(r.id));
        if (fresh.length) return fresh[Math.floor(rng() * fresh.length)]!;
      }
    }
    if (failed !== undefined) throw failed;
    return null;
  }

  async function warm(rating: number): Promise<void> {
    const has = deps.has;
    if (!has) return;
    const idx = await index();
    for (const [start, count] of Object.entries(idx.buckets)) {
      const b = Number(start);
      if (count <= 0 || Math.abs(b + idx.bucketSize / 2 - rating) > WARM_DISTANCE) continue;
      const stored = await Promise.all(Array.from({ length: count }, (_, n) => has(`puzzles/${b}/${n}.json`)));
      if (!stored.includes(true)) await chunk(b, Math.floor(rng() * count));
    }
  }

  return { index, chunk, next, warm };
}

/** Browser: whether a file is in the Cache API store that `browserGetJson` fills. */
export function browserHas(cacheName = 'kibitz-train'): (path: string) => Promise<boolean> {
  return async (path) => {
    if (typeof caches === 'undefined') return true; // nothing to fill: never fetch ahead
    const cache = await caches.open(cacheName).catch(() => null);
    return cache ? (await cache.match(new URL(path, document.baseURI).href)) !== undefined : true;
  };
}

/** Browser: GET with the Cache API in front (a visited file works offline). */
export function browserGetJson(cacheName = 'kibitz-train'): (path: string) => Promise<unknown> {
  return async (path) => {
    const url = new URL(path, document.baseURI).href;
    const cache = typeof caches !== 'undefined' ? await caches.open(cacheName).catch(() => null) : null;
    const hit = cache ? await cache.match(url) : undefined;
    if (hit) return hit.json();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    if (cache) void cache.put(url, res.clone()).catch(() => undefined);
    return res.json();
  };
}
