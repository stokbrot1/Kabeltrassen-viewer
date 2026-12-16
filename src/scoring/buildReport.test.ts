import { describe, expect, it } from 'vitest';
import { REFERENCE_FACTS, REFERENCE_PGN } from '../shared/fixtures/referenceGame';
import type { GameReport, PositionEval } from '../shared/types';
import { buildReport, bookPrefix, SCORING_VERSION } from './buildReport';
import { ev, evalsFor, game } from './testHelpers';

const sum = (r: GameReport, c: 'white' | 'black') => Object.values(r[c].counts).reduce((a, b) => a + b, 0);

describe('buildReport', () => {
  const ref = game(REFERENCE_PGN);

  it('complete report: every move labelled once, counts add up', () => {
    const r = buildReport(ref, evalsFor(ref), { gameId: 'ref' });
    expect(r.complete).toBe(true);
    expect(r.progress).toBe(1);
    expect(r.moves).toHaveLength(REFERENCE_FACTS.plies);
    expect(r.positions).toHaveLength(REFERENCE_FACTS.plies + 1);
    expect(r.white.moveCount).toBe(REFERENCE_FACTS.whiteMoves);
    expect(r.black.moveCount).toBe(REFERENCE_FACTS.blackMoves);
    expect(sum(r, 'white')).toBe(r.white.moveCount);
    expect(sum(r, 'black')).toBe(r.black.moveCount);
    expect(r.scoringVersion).toBe(SCORING_VERSION);
    expect(r.white.gameRating % 50).toBe(0);
    // Opening moves are book with a name; the final mate is Best with no loss.
    expect(r.moves[2]!.label).toBe('book');
    expect(r.moves[2]!.openingName).toMatch(/London/);
    const last = r.moves[r.moves.length - 1]!;
    expect(last.san).toBe('Qxe8#');
    expect(last.label).toBe('best');
    expect(last.expectedAfter).toBe(1);
    expect(r.positions[r.positions.length - 1]!.terminal).toBe('checkmate');
  });

  it('partial data: only moves with both positions are analysed', () => {
    const all = evalsFor(ref);
    const r = buildReport(ref, all.slice(0, 10), { gameId: 'ref' });
    expect(r.complete).toBe(false);
    expect(r.moves).toHaveLength(9);
    expect(r.progress).toBeCloseTo(9 / 51, 10);
    expect(r.positions).toHaveLength(10);
    expect(sum(r, 'white') + sum(r, 'black')).toBe(9);
    // A hole in the middle: the two moves around it are skipped.
    const holed: (PositionEval | undefined)[] = [...all];
    holed[20] = undefined;
    const h = buildReport(ref, holed, { gameId: 'ref' });
    expect(h.moves.map((m) => m.ply)).not.toContain(19);
    expect(h.moves.map((m) => m.ply)).not.toContain(20);
    expect(h.moves).toHaveLength(49);
    expect(h.positions).toHaveLength(20);
    // Nothing yet.
    const none = buildReport(ref, [], { gameId: 'ref' });
    expect(none.progress).toBe(0);
    expect(none.white.accuracy).toBe(0);
  });

  it('very short games', () => {
    const one = game('1. e4');
    const r1 = buildReport(one, evalsFor(one), { gameId: 'one' });
    expect(r1.complete).toBe(true);
    expect(r1.white.moveCount).toBe(1);
    expect(r1.black.moveCount).toBe(0);
    expect(sum(r1, 'white')).toBe(1);
    const two = game('1. e4 e5');
    const r2 = buildReport(two, evalsFor(two), { gameId: 'two' });
    expect(sum(r2, 'black')).toBe(1);
    expect(r2.black.accuracy).toBeGreaterThan(90);
  });

  it('fills bestUci/bestSan and clocks', () => {
    const g = game('1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:55.5]} 2. Qh5');
    const pos = evalsFor(g);
    pos[2] = ev(g.fens[2]!, [['g1f3', 40], ['d2d4', 30]]);
    const r = buildReport(g, pos, { gameId: 'c' });
    expect(r.moves[0]!.clockSeconds).toBe(598);
    expect(r.moves[1]!.clockSeconds).toBe(595.5);
    expect(r.moves[2]!.bestUci).toBe('g1f3');
    expect(r.moves[2]!.bestSan).toBe('Nf3');
  });

  it('stalemating from a won position is a blunder; draw counts 0.5', () => {
    const g = game('[SetUp "1"]\n[FEN "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1"]\n\n1. Qf7 1/2-1/2');
    const r = buildReport(g, [ev(g.fens[0]!, [['f1f8', 'M1'], ['f1f7', 0]]), ev(g.fens[1]!, [])], { gameId: 's' });
    expect(r.moves[0]!.expectedAfter).toBe(0.5);
    expect(r.moves[0]!.label).toBe('blunder');
    expect(r.positions[1]!.terminal).toBe('stalemate');
  });

  it('book prefix stops at the first move outside the book', () => {
    const g = game('1. e4 e5 2. Ke2 Ke7 3. Kd3 Kd6 4. Kc3 Kc6');
    const b = bookPrefix(g);
    const firstOut = b.findIndex((x) => !x);
    expect(firstOut).toBeGreaterThan(1);
    expect(b.slice(firstOut).every((x) => !x)).toBe(true);
    const r = buildReport(g, evalsFor(g), { gameId: 'b' });
    expect(r.moves.slice(firstOut).some((m) => m.label === 'book')).toBe(false);
  });
});
