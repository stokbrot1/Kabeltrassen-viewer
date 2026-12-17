import { describe, expect, it } from 'vitest';
import { createPuzzleSource, decodeRow, encodeRow, type PuzzleRowJson } from './puzzleSource';
import type { PuzzleIndex, PuzzleRow } from './types';

function row(id: string, rating: number): PuzzleRowJson {
  return encodeRow({ id, fen: 'x', moves: ['a1a2', 'a2a3'], rating, themes: ['fork'] });
}

/** Buckets 800 (2 chunks of 3), 850 (1 chunk of 3), 2000 (1 chunk of 2). */
function files(): Record<string, unknown> {
  return {
    'puzzles/index.json': { bucketSize: 50, buckets: { '800': 2, '850': 1, '2000': 1 } } satisfies PuzzleIndex,
    'puzzles/800/0.json': [row('a1', 810), row('a2', 820), row('a3', 830)],
    'puzzles/800/1.json': [row('b1', 810), row('b2', 840), row('b3', 845)],
    'puzzles/850/0.json': [row('c1', 860), row('c2', 870), row('c3', 880)],
    'puzzles/2000/0.json': [row('d1', 2010), row('d2', 2020)],
  };
}

function source(rng = () => 0.5, stored: Set<string> | null = null) {
  const f = files();
  const calls: string[] = [];
  const s = createPuzzleSource({
    getJson: async (p) => {
      calls.push(p);
      if (!(p in f)) throw new Error('404');
      if (stored && p !== 'puzzles/index.json' && !stored.has(p)) throw new Error('offline');
      return f[p];
    },
    ...(stored ? { has: async (p: string) => stored.has(p) } : {}),
    rng,
  });
  return { s, calls };
}

describe('puzzle rows', () => {
  it('round-trips a row', () => {
    const p: PuzzleRow = { id: 'q', fen: 'f', moves: ['e2e4', 'e7e5'], rating: 1234, themes: [] };
    expect(decodeRow(encodeRow(p))).toEqual(p);
  });
});

describe('puzzle source', () => {
  it('picks a puzzle from the bucket nearest the rating and loads only what it needs', async () => {
    const { s, calls } = source();
    const p = await s.next(830, new Set());
    expect(p).not.toBeNull();
    expect(p!.rating).toBeGreaterThanOrEqual(800);
    expect(p!.rating).toBeLessThan(900);
    expect(calls.length).toBeLessThanOrEqual(3);
  });

  it('never returns a seen puzzle and runs through the whole pool before giving up', async () => {
    const { s } = source();
    const seen = new Set<string>();
    const got: string[] = [];
    for (let i = 0; i < 11; i++) {
      const p = await s.next(830, seen);
      expect(p).not.toBeNull();
      expect(seen.has(p!.id)).toBe(false);
      seen.add(p!.id);
      got.push(p!.id);
    }
    expect(new Set(got).size).toBe(11);
    expect(await s.next(830, seen)).toBeNull();
  });

  it('prefers puzzles close to the rating', async () => {
    const { s } = source();
    const near: number[] = [];
    for (let i = 0; i < 6; i++) {
      const seen = new Set<string>();
      near.push((await s.next(2000, seen))!.rating);
    }
    expect(Math.min(...near)).toBeGreaterThanOrEqual(2000);
  });

  it('goes to farther buckets when the near ones are used up', async () => {
    const { s } = source();
    const seen = new Set(['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'c1', 'c2', 'c3']);
    expect((await s.next(830, seen))!.id).toMatch(/^d/);
  });

  it('caches the index and chunks', async () => {
    const { s, calls } = source();
    await s.next(830, new Set());
    await s.next(830, new Set());
    expect(calls.filter((c) => c === 'puzzles/index.json')).toHaveLength(1);
    expect(new Set(calls).size).toBe(calls.length);
  });

  it('offline, picks from the chunks that are stored and skips the rest', async () => {
    const { s } = source(() => 0, new Set(['puzzles/800/1.json']));
    const p = await s.next(830, new Set());
    expect(p!.id).toMatch(/^b/);
  });

  it('reports the error when no chunk can be loaded at all', async () => {
    const { s } = source(() => 0.5, new Set());
    await expect(s.next(830, new Set())).rejects.toThrow('offline');
  });

  it('warm stores one chunk per near bucket that has none, and nothing else', async () => {
    const stored = new Set(['puzzles/800/1.json']);
    const f = files();
    const calls: string[] = [];
    const s = createPuzzleSource({
      getJson: async (p) => {
        calls.push(p);
        stored.add(p);
        return f[p];
      },
      has: async (p) => stored.has(p),
      rng: () => 0,
    });
    await s.warm(830);
    expect(calls).toEqual(['puzzles/index.json', 'puzzles/850/0.json']);
    await s.warm(830);
    expect(calls).toHaveLength(2);
  });
});
