import { describe, expect, it } from 'vitest';
import { expectedMove, newRun, startPuzzle, step } from './puzzleRules';
import type { PuzzleRow } from './types';

// 1.e4 e5 2.Bc4 Nc6 3.Qh5: Black's first (automatic) move is Nf6, then White mates with Qxf7#.
const P: PuzzleRow = {
  id: 'T1',
  fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 4 3',
  moves: ['g8f6', 'h5f7'],
  rating: 600,
  themes: ['mateIn1'],
};

// Two-move puzzle: after the first auto move I play Rd8+ (forced Kh7), then Rxh8? -> use simple rook ending.
const TWO: PuzzleRow = {
  id: 'T2',
  fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1',
  moves: ['g8f8', 'd1d8', 'f8e7', 'd8d1'],
  rating: 900,
  themes: [],
};

describe('puzzle rules', () => {
  it('plays the opponent move first and tells which side I play', () => {
    const s = startPuzzle(P)!;
    expect(s.first.uci).toBe('g8f6');
    expect(s.color).toBe('white');
    expect(startPuzzle({ ...P, moves: ['e2e5'] })).toBeNull();
  });

  it('accepts the solution and ends on a mating move', () => {
    const run = newRun(P, startPuzzle(P)!);
    expect(expectedMove(run)).toBe('h5f7');
    const r = step(run, 'h5f7');
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.done).toBe(true);
      expect(r.mine.san).toBe('Qxf7#');
    }
  });

  it('rejects a wrong move', () => {
    const run = newRun(P, startPuzzle(P)!);
    expect(step(run, 'h5h7').kind).toBe('wrong');
    expect(step(run, 'a1a8').kind).toBe('wrong'); // illegal
  });

  it('plays the opponent reply and asks for the next move', () => {
    const run = newRun(TWO, startPuzzle(TWO)!);
    const r1 = step(run, 'd1d8');
    expect(r1.kind).toBe('ok');
    if (r1.kind !== 'ok') return;
    expect(r1.done).toBe(false);
    expect(r1.reply?.uci).toBe('f8e7');
    expect(expectedMove(r1.run)).toBe('d8d1');
    const r2 = step(r1.run, 'd8d1');
    expect(r2.kind === 'ok' && r2.done).toBe(true);
  });

  it('counts any checkmate as correct, even when it is not the listed move', () => {
    // Back-rank mate: Ra8# is listed, Rb8# mates too; Rb7 does not.
    const two: PuzzleRow = { id: 'M', fen: '6k1/5ppp/1n6/8/8/8/8/RR4K1 b - - 0 1', moves: ['b6d5', 'a1a8'], rating: 500, themes: [] };
    const run = newRun(two, startPuzzle(two)!);
    expect(step(run, 'b1b7').kind).toBe('wrong');
    const alt = step(run, 'b1b8');
    expect(alt.kind === 'ok' && alt.done).toBe(true);
    const main = step(run, 'a1a8');
    expect(main.kind === 'ok' && main.done).toBe(true);
  });
});
