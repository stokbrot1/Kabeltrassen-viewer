import { Chess } from 'chess.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { bookName, loadBook } from '../../scoring/book';
import { ev } from '../../scoring/testHelpers';
import type { PositionEval } from '../../shared/types';
import { labelLine, type LineStep } from './lineLabels';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function steps(fen: string, sans: string[]): LineStep[] {
  const c = new Chess(fen);
  return sans.map((san) => {
    const r = c.move(san);
    return { san: r.san, uci: `${r.from}${r.to}${r.promotion ?? ''}`, fen: c.fen() };
  });
}

beforeAll(() => loadBook());

const ctx = { startFen: START, firstPly: 0, rating: { white: 1200, black: 1200 }, allBookSoFar: false };

describe('labelLine', () => {
  it('labels an explored move from the two evaluations, like a game move', () => {
    const line = steps(START, ['a4', 'e5']);
    const evals = new Map<string, PositionEval>([
      [START, ev(START, [['e2e4', 30], ['d2d4', 25]])],
      [line[0]!.fen, ev(line[0]!.fen, [['e7e5', -600]])], // scores are White's view: a4 throws away a lot
      [line[1]!.fen, ev(line[1]!.fen, [['e2e4', -600]])],
    ]);
    const labels = labelLine(line, ctx, (f) => evals.get(f));
    expect(labels[0]).toBe('blunder');
    expect(labels[1]).toBe('best'); // the engine's first choice in the position after 1.a4
  });

  it('is undefined while an evaluation is missing', () => {
    const line = steps(START, ['e4']);
    expect(labelLine(line, ctx, () => undefined)).toEqual([undefined]);
  });

  it('gives Book to opening moves when every earlier move was book', () => {
    const line = steps(START, ['e4', 'e5']);
    const any = (f: string) => ev(f, [['a2a3', 0]]);
    expect(labelLine(line, { ...ctx, allBookSoFar: true }, any)).toEqual(['book', 'book']);
    expect(labelLine(line, { ...ctx, allBookSoFar: false }, any)).not.toContain('book');
  });

  it('stops giving Book after a move that leaves the book', () => {
    const line = steps(START, ['e4', 'e5', 'Ke2', 'Ke7', 'Ke1', 'Ke8', 'Ke2']);
    const any = (f: string) => ev(f, [['h2h3', 0]]);
    const labels = labelLine(line, { ...ctx, allBookSoFar: true }, any);
    let inBook = true;
    line.forEach((s, i) => {
      inBook = inBook && bookName(s.fen) !== undefined;
      expect(labels[i] === 'book').toBe(inBook);
    });
    expect(labels).toContain('book');
    expect(labels.at(-1)).not.toBe('book');
  });
});
