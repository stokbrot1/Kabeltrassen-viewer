/**
 * Pure parts of the puzzle build (`scripts/build-puzzles.ts`): reading Lichess CSV rows,
 * filtering, choosing how many puzzles each rating bucket keeps, and cutting chunk files.
 * Source: the Lichess puzzle database (CC0), https://database.lichess.org/#puzzles
 */
import { Chess } from 'chess.js';
import { KEPT_THEMES } from './themes';
import type { PuzzleIndex, PuzzleRow } from './types';

export const BUCKET_SIZE = 50;
export const CHUNK_SIZE = 500;
export const MIN_RATING = 400;
export const MAX_RATING = 2800;

export interface BuildFilter {
  minPopularity: number;
  minPlays: number;
  maxRd: number;
  /** Longest allowed `moves` list (the opponent's first move counts). */
  maxMoves: number;
}

export const DEFAULT_FILTER: BuildFilter = { minPopularity: 85, minPlays: 300, maxRd: 90, maxMoves: 8 };

/** Lichess CSV: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags */
export function parseLine(line: string): { puzzle: PuzzleRow; rd: number; popularity: number; plays: number } | null {
  const f = line.split(',');
  if (f.length < 8 || f[0] === 'PuzzleId') return null;
  const rating = Number(f[3]);
  const rd = Number(f[4]);
  const popularity = Number(f[5]);
  const plays = Number(f[6]);
  if (![rating, rd, popularity, plays].every(Number.isFinite)) return null;
  const moves = (f[2] ?? '').split(' ').filter(Boolean);
  if (!f[0] || !f[1] || moves.length < 2) return null;
  const known = new Set(KEPT_THEMES);
  const themes = (f[7] ?? '').split(' ').filter((t) => known.has(t));
  return { puzzle: { id: f[0], fen: f[1], moves, rating, themes }, rd, popularity, plays };
}

export function eligible(r: NonNullable<ReturnType<typeof parseLine>>, f: BuildFilter = DEFAULT_FILTER): boolean {
  return (
    r.popularity >= f.minPopularity &&
    r.plays >= f.minPlays &&
    r.rd <= f.maxRd &&
    r.puzzle.moves.length <= f.maxMoves &&
    r.puzzle.moves.length % 2 === 0 &&
    r.puzzle.rating >= MIN_RATING &&
    r.puzzle.rating < MAX_RATING
  );
}

export const bucketOf = (rating: number) => Math.floor(rating / BUCKET_SIZE) * BUCKET_SIZE;

/** Puzzles to keep per bucket: more where most players are (600–1800). */
export function bucketCap(bucket: number): number {
  return bucket >= 600 && bucket < 1800 ? 4000 : 2500;
}

/** A stable number in [0,1) from an id (FNV-1a), so the sample is the same on every run. */
export function unit(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 4294967296;
}

/** True when every move of the puzzle is legal from its FEN. */
export function isPlayable(p: PuzzleRow): boolean {
  try {
    const c = new Chess(p.fen);
    for (const m of p.moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), ...(m.length > 4 ? { promotion: m[4]! } : {}) });
    return true;
  } catch {
    return false;
  }
}

export interface Built {
  index: PuzzleIndex;
  files: Map<string, PuzzleRow[]>;
  perBucket: Record<string, number>;
}

/**
 * `counts`: eligible puzzles per bucket (first pass). `rows`: all eligible rows (second pass),
 * of which each bucket keeps about `bucketCap` at random (by id hash).
 */
export function buildFiles(counts: Map<number, number>, rows: Iterable<PuzzleRow>): Built {
  const kept = new Map<number, PuzzleRow[]>();
  for (const p of rows) {
    const b = bucketOf(p.rating);
    const n = counts.get(b) ?? 0;
    if (n === 0) continue;
    const quota = Math.min(1, bucketCap(b) / n);
    if (unit(p.id) >= quota) continue;
    if (!isPlayable(p)) continue;
    let a = kept.get(b);
    if (!a) kept.set(b, (a = []));
    a.push(p);
  }
  const files = new Map<string, PuzzleRow[]>();
  const index: PuzzleIndex = { bucketSize: BUCKET_SIZE, buckets: {} };
  const perBucket: Record<string, number> = {};
  for (const b of [...kept.keys()].sort((x, y) => x - y)) {
    // Shuffled by a different hash than the sampling, so a chunk mixes themes and ratings.
    const all = kept.get(b)!.sort((x, y) => unit(`z${x.id}`) - unit(`z${y.id}`));
    perBucket[String(b)] = all.length;
    let n = 0;
    for (let i = 0; i < all.length; i += CHUNK_SIZE) files.set(`${b}/${n++}`, all.slice(i, i + CHUNK_SIZE));
    index.buckets[String(b)] = n;
  }
  return { index, files, perBucket };
}
