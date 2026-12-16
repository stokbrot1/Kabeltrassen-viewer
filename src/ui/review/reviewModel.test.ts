import { describe, expect, it } from 'vitest';
import type { MoveAnalysis, PositionEval } from '../../shared/types';
import { baseTime, formatClock, formatEval, nextKeyMoment, numberedLine, parseReviewRoute, pvToSan, whiteWinPercent } from './reviewModel';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function pos(score: PositionEval['score'], extra: Partial<PositionEval> = {}): PositionEval {
  return { fen: START, lines: [], score, nodes: 0, depth: 0, pass: 1, ...extra };
}

describe('formatEval', () => {
  it('shows pawns with a sign, mates as M', () => {
    expect(formatEval(pos({ kind: 'cp', value: 134 }))).toBe('+1.3');
    expect(formatEval(pos({ kind: 'cp', value: -40 }))).toBe('−0.4');
    expect(formatEval(pos({ kind: 'cp', value: 3 }))).toBe('0.0');
    expect(formatEval(pos({ kind: 'mate', value: 3 }))).toBe('M3');
    expect(formatEval(pos({ kind: 'mate', value: -2 }))).toBe('−M2');
    expect(formatEval(undefined)).toBe('');
  });
  it('shows the result in finished positions', () => {
    const blackMated = 'k7/8/8/8/8/8/8/K7 b - - 0 1';
    expect(formatEval(pos({ kind: 'mate', value: 0 }, { fen: blackMated, terminal: 'checkmate' }))).toBe('1-0');
    expect(formatEval(pos({ kind: 'cp', value: 0 }, { terminal: 'stalemate' }))).toBe('½-½');
  });
});

describe('whiteWinPercent', () => {
  it('is 50 for a level position and extreme for mates', () => {
    expect(whiteWinPercent(pos({ kind: 'cp', value: 0 }), 1200)).toBeCloseTo(50);
    expect(whiteWinPercent(pos({ kind: 'mate', value: 4 }), 1200)).toBe(100);
    expect(whiteWinPercent(pos({ kind: 'mate', value: -4 }), 1200)).toBe(0);
    expect(whiteWinPercent(pos({ kind: 'cp', value: 300 }), 1200)).toBeGreaterThan(60);
  });
});

describe('nextKeyMoment', () => {
  const m = (ply: number, label: MoveAnalysis['label']) => ({ ply, label }) as MoveAnalysis;
  const moves = [m(0, 'book'), m(1, 'mistake'), undefined, m(3, 'best'), m(4, 'brilliant')];
  it('finds the next key move and wraps around', () => {
    expect(nextKeyMoment(moves, -1)).toBe(1);
    expect(nextKeyMoment(moves, 1)).toBe(4);
    expect(nextKeyMoment(moves, 4)).toBe(1);
    expect(nextKeyMoment([m(0, 'best')], -1)).toBeNull();
  });
});

describe('lines and clocks', () => {
  it('converts an engine line to numbered SAN', () => {
    const san = pvToSan(START, ['e2e4', 'e7e5', 'g1f3', 'zzzz']);
    expect(san).toEqual(['e4', 'e5', 'Nf3']);
    expect(numberedLine(START, san)).toBe('1. e4 e5 2. Nf3');
    expect(numberedLine('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', ['e5', 'Nf3'])).toBe('1… e5 2. Nf3');
  });
  it('formats clocks and reads the base time', () => {
    expect(formatClock(605)).toBe('10:05');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatClock(7.25)).toBe('0:07.3');
    expect(baseTime('180+2')).toBe(180);
    expect(baseTime('1/86400')).toBeUndefined();
  });
});

describe('parseReviewRoute', () => {
  it('reads the review hash', () => {
    expect(parseReviewRoute('review')).toEqual({ ply: null });
    expect(parseReviewRoute('review=12')).toEqual({ ply: 12 });
    expect(parseReviewRoute('review=-1')).toEqual({ ply: -1 });
    expect(parseReviewRoute('check')).toBeNull();
    expect(parseReviewRoute('')).toBeNull();
  });
});
