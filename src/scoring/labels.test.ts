import { describe, expect, it } from 'vitest';
import { LABELS, type ParsedGame } from '../shared/types';
import { bookName } from './book';
import { labelForLoss, labelMove, type LabelContext } from './labels';
import { cpForExpected, ev, game } from './testHelpers';
import { curveK } from './winChance';

const K = curveK(1200); // fixture games have no ratings → default 1200
const cp = (e: number) => Math.round(cpForExpected(e, K));

function ctx(g: ParsedGame, ply: number, before: Parameters<typeof ev>[1], after: Parameters<typeof ev>[1], extra: Partial<LabelContext> = {}): LabelContext {
  const move = g.moves[ply]!;
  const prevMove = g.moves[ply - 1];
  return { move, before: ev(move.fenBefore, before), after: ev(move.fenAfter, after), rating: 1200, allBookSoFar: false, ...(prevMove ? { prevMove } : {}), ...extra };
}

describe('labelForLoss boundaries', () => {
  it.each([
    [0, 'excellent'], [0.02, 'excellent'], [0.0201, 'good'], [0.05, 'good'], [0.0501, 'inaccuracy'],
    [0.0999, 'inaccuracy'], [0.1, 'mistake'], [0.2999, 'mistake'], [0.3, 'blunder'], [0.9, 'blunder'],
  ] as const)('%s → %s', (loss, label) => expect(labelForLoss(loss)).toBe(label));
});

describe('labels', () => {
  const g = game('1. e4 e5 2. Nf3 Nc6');

  it('engine first choice is Best even when the next search sees a small drop', () => {
    const r = labelMove(ctx(g, 0, [['e2e4', 40], ['d2d4', 35]], [['e7e5', -60]]));
    expect(r.label).toBe('best');
    expect(r.expectedLoss).toBeGreaterThan(0.05);
  });
  it('a different move with a tiny loss is Excellent', () => {
    expect(labelMove(ctx(g, 0, [['d2d4', 40], ['e2e4', 35]], [['e7e5', 36]])).label).toBe('excellent');
  });
  it('labels Black moves from Black\'s side', () => {
    // After 1...e5 White is suddenly +4: a Black blunder.
    const r = labelMove(ctx(g, 1, [['c7c5', 30], ['e7e5', 35]], [['g1f3', 700]]));
    expect(r.label).toBe('blunder');
    expect(r.expectedBefore).toBeGreaterThan(0.4);
    expect(r.expectedAfter).toBeLessThan(0.25);
    // And a Black move that keeps the balance (score rises for Black = falls for White) is fine.
    expect(labelMove(ctx(g, 1, [['c7c5', 30], ['e7e5', 35]], [['g1f3', 20]])).label).toBe('excellent');
  });
  it('Forced: exactly one legal move', () => {
    const f = game('[SetUp "1"]\n[FEN "7k/8/8/8/8/8/r7/7K w - - 0 1"]\n\n1. Kg1 *');
    expect(f.moves[0]!.legalMoves).toBe(1);
    expect(labelMove(ctx(f, 0, [['h1g1', -900]], [['a2a1', -900]])).label).toBe('forced');
  });
  it('delivering checkmate is Best with no loss, even if the engine preferred another move', () => {
    const m = game('1. f3 e5 2. g4 Qh4#');
    const r = labelMove(ctx(m, 3, [['f8c5', -300], ['d8h4', '-M1']], []));
    expect(r.label).toBe('best');
    expect(r.expectedLoss).toBe(0);
    expect(r.expectedAfter).toBe(1);
  });
  it('castling, en passant and promotion moves are recognised as the engine move', () => {
    const c = game('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O');
    expect(c.moves[6]!.uci).toBe('e1g1');
    expect(labelMove(ctx(c, 6, [['e1g1', 30], ['d2d3', 25]], [['g8f6', 30]])).label).toBe('best');
    const e = game('1. e4 a6 2. e5 d5 3. exd6');
    expect(e.moves[4]!.uci).toBe('e5d6');
    expect(labelMove(ctx(e, 4, [['e5d6', 120], ['d2d4', 60]], [['c7d6', 120]])).label).toBe('best');
    const p = game('[SetUp "1"]\n[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. a8=Q *');
    expect(p.moves[0]!.uci).toBe('a7a8q');
    const r = labelMove(ctx(p, 0, [['a7a8q', 'M8'], ['a1b2', 0]], [['h7g6', 'M8']]));
    expect(LABELS).toContain(r.label);
    expect(['best', 'great']).toContain(r.label);
  });
  it('Great: best move whose alternative loses a lot', () => {
    expect(labelMove(ctx(g, 2, [['g1f3', 0], ['d2d4', -300]], [['b8c6', 0]])).label).toBe('great');
  });
  it('Great is not given for an obvious recapture', () => {
    const r = game('1. e4 d5 2. exd5 Qxd5');
    expect(labelMove(ctx(r, 3, [['d8d5', 0], ['g8f6', 400]], [['b1c3', 0]])).label).toBe('best');
  });
  it('Miss: opponent erred, I was clearly better and my move threw much of it away', () => {
    const before: Parameters<typeof ev>[1] = [['d2d4', cp(0.8)], ['b1c3', cp(0.75)]];
    expect(labelMove(ctx(g, 2, before, [['b8c6', cp(0.55)]], { prevLoss: 0.15 })).label).toBe('miss');
    // Even a big drop is a Miss rather than a Blunder right after an opponent mistake.
    expect(labelMove(ctx(g, 2, before, [['b8c6', cp(0.2)]], { prevLoss: 0.15 })).label).toBe('miss');
    // Without an opponent mistake it is a plain Blunder (loss 0.6 ≥ 0.3).
    expect(labelMove(ctx(g, 2, before, [['b8c6', cp(0.2)]], { prevLoss: 0.01 })).label).toBe('blunder');
    // Still winning clearly afterwards (above leftEqualOrWorse): a Mistake, not a Miss.
    const high: Parameters<typeof ev>[1] = [['d2d4', cp(0.97)], ['b1c3', cp(0.9)]];
    expect(labelMove(ctx(g, 2, high, [['b8c6', cp(0.85)]], { prevLoss: 0.15 })).label).toBe('mistake');
    // Small loss (< miss.minLoss) is never a Miss.
    expect(labelMove(ctx(g, 2, before, [['b8c6', cp(0.77)]], { prevLoss: 0.15 })).label).toBe('good');
  });
  it('Best: the engine\'s second line when it ties the first, Excellent when slightly worse', () => {
    const tie: Parameters<typeof ev>[1] = [['d2d4', 30], ['e2e4', 30]];
    expect(labelMove(ctx(g, 0, tie, [['e7e5', 30]])).label).toBe('best');
    const worse: Parameters<typeof ev>[1] = [['d2d4', 40], ['e2e4', 30]];
    expect(labelMove(ctx(g, 0, worse, [['e7e5', 35]])).label).toBe('excellent');
  });
  it('Brilliant: a real sacrifice that is best and keeps a good position', () => {
    const b = game('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Bxf7+');
    expect(labelMove(ctx(b, 6, [['c4f7', 150], ['e1g1', 30]], [['e8f7', 150]])).label).toBe('brilliant');
    // Not if the position afterwards is bad.
    expect(labelMove(ctx(b, 6, [['c4f7', -150], ['e1g1', -400]], [['e8f7', -150]])).label).not.toBe('brilliant');
    // Not if the move is not a sacrifice (a quiet developing move with the same numbers).
    expect(labelMove(ctx(b, 6, [['c4f7', 150], ['e1g1', 30]], [['e8f7', 150]], { move: { ...b.moves[6]!, uci: 'e1g1', san: 'O-O' } })).label).not.toBe('brilliant');
  });
  it('Book: the reference opening 1. d4 d5 2. Bf4 is book, with a name', () => {
    const r = game('1. d4 d5 2. Bf4');
    const res = labelMove(ctx(r, 2, [['c2c4', 30], ['f4c1', 20]], [['c7c5', 20]], { allBookSoFar: true }));
    expect(res.label).toBe('book');
    expect(res.openingName).toMatch(/London/);
    expect(bookName(r.fens[3]!)).toBe("Queen's Pawn Game: Accelerated London System");
    // Not book when an earlier move left the book.
    expect(labelMove(ctx(r, 2, [['f4c1', 30]], [['c7c5', 20]], { allBookSoFar: false })).label).not.toBe('book');
  });
});
