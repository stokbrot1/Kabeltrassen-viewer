import { describe, expect, it } from 'vitest';
import { bucketCap, bucketOf, buildFiles, CHUNK_SIZE, eligible, isPlayable, parseLine, unit } from './puzzleBuild';
import type { PuzzleRow } from './types';

const HEADER = 'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags';
const LINE = '00sHx,q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17,e8d7 a2e6 d7d8 f7f8,1760,80,83,72,mate mateIn2 middlegame short,https://lichess.org/yyznGmXs/black#34,Italian_Game';

describe('puzzle build', () => {
  it('reads a Lichess row, keeps only named themes, ignores the header', () => {
    expect(parseLine(HEADER)).toBeNull();
    const r = parseLine(LINE)!;
    expect(r.puzzle).toEqual({ id: '00sHx', fen: expect.any(String), moves: ['e8d7', 'a2e6', 'd7d8', 'f7f8'], rating: 1760, themes: ['mate', 'mateIn2', 'middlegame'] });
    expect(r.rd).toBe(80);
    expect(parseLine('a,b')).toBeNull();
  });

  it('filters by popularity, plays, deviation, length and rating', () => {
    const base = parseLine(LINE)!;
    expect(eligible({ ...base, popularity: 90, plays: 400 })).toBe(true);
    expect(eligible({ ...base, popularity: 80, plays: 400 })).toBe(false);
    expect(eligible({ ...base, popularity: 90, plays: 100 })).toBe(false);
    expect(eligible({ ...base, popularity: 90, plays: 400, rd: 120 })).toBe(false);
    expect(eligible({ ...base, popularity: 90, plays: 400, puzzle: { ...base.puzzle, moves: Array(10).fill('a1a2') } })).toBe(false);
    expect(eligible({ ...base, popularity: 90, plays: 400, puzzle: { ...base.puzzle, moves: ['a1a2', 'a2a3', 'a3a4'] } })).toBe(false); // odd length
    expect(eligible({ ...base, popularity: 90, plays: 400, puzzle: { ...base.puzzle, rating: 300 } })).toBe(false);
    expect(eligible({ ...base, popularity: 90, plays: 400, puzzle: { ...base.puzzle, rating: 2800 } })).toBe(false);
  });

  it('buckets by 50 and gives club ratings the larger share', () => {
    expect(bucketOf(1799)).toBe(1750);
    expect(bucketOf(1800)).toBe(1800);
    expect(bucketCap(1000)).toBeGreaterThan(bucketCap(2200));
    expect(bucketCap(500)).toBe(bucketCap(2200));
  });

  it('checks that every move is legal', () => {
    const r = parseLine(LINE)!.puzzle;
    expect(isPlayable(r)).toBe(true);
    expect(isPlayable({ ...r, moves: ['e8d7', 'a2a8'] })).toBe(false);
  });

  it('hashes an id to a stable number in [0,1)', () => {
    expect(unit('abc')).toBe(unit('abc'));
    for (const id of ['a', 'b', 'zz9']) expect(unit(id)).toBeGreaterThanOrEqual(0);
    expect(unit('abc')).toBeLessThan(1);
  });

  it('keeps about the cap per bucket, never more than exist, in chunks of 500, without duplicates', () => {
    // 10,000 playable copies of one real puzzle with distinct ids in bucket 1750 (cap 4000) and 100 in bucket 450.
    const proto = parseLine(LINE)!.puzzle;
    const rows: PuzzleRow[] = [];
    const counts = new Map<number, number>();
    for (let i = 0; i < 10000; i++) rows.push({ ...proto, id: `a${i}`, rating: 1750 + (i % 50) });
    for (let i = 0; i < 100; i++) rows.push({ ...proto, id: `b${i}`, rating: 450 + (i % 50) });
    for (const r of rows) counts.set(bucketOf(r.rating), (counts.get(bucketOf(r.rating)) ?? 0) + 1);
    const built = buildFiles(counts, rows);
    expect(built.perBucket['450']).toBe(100);
    expect(built.perBucket['1750']).toBeGreaterThan(3600);
    expect(built.perBucket['1750']).toBeLessThan(4400);
    const n = built.index.buckets['1750']!;
    expect(n).toBe(Math.ceil(built.perBucket['1750']! / CHUNK_SIZE));
    const ids = new Set<string>();
    for (let i = 0; i < n; i++) {
      const c = built.files.get(`1750/${i}`)!;
      expect(c.length).toBeLessThanOrEqual(CHUNK_SIZE);
      for (const p of c) {
        expect(ids.has(p.id)).toBe(false);
        ids.add(p.id);
      }
    }
    expect(built.index.bucketSize).toBe(50);
  });
});
