import { describe, expect, it } from 'vitest';
import { SCORING_CONFIG } from './config';
import { ev } from './testHelpers';
import { curveK, expectedForMover, expectedFromScore, winPercentFromCp } from './winChance';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
// Fool's mate: White (to move) is checkmated.
const FOOLS_MATE = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
const STALEMATE = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';

describe('win chance curve', () => {
  it('k depends on rating, linear and clamped', () => {
    const w = SCORING_CONFIG.winChance;
    expect(curveK(w.ratingLow)).toBeCloseTo(w.kLow, 10);
    expect(curveK(300)).toBeCloseTo(w.kLow, 10);
    expect(curveK(w.ratingHigh)).toBeCloseTo(w.kHigh, 10);
    expect(curveK(3000)).toBeCloseTo(w.kHigh, 10);
    expect(curveK((w.ratingLow + w.ratingHigh) / 2)).toBeCloseTo((w.kLow + w.kHigh) / 2, 10);
  });
  it('is 50 at 0, symmetric, and matches Lichess at high rating', () => {
    expect(winPercentFromCp(0, 700)).toBe(50);
    expect(winPercentFromCp(150, 700) + winPercentFromCp(-150, 700)).toBeCloseTo(100, 10);
    // Lichess: 50 + 50 * (2 / (1 + exp(-0.00368208 * 100)) - 1) = 59.10
    expect(winPercentFromCp(100, 2500)).toBeCloseTo(59.1, 1);
    // Flatter at low rating.
    expect(winPercentFromCp(100, 700)).toBeLessThan(winPercentFromCp(100, 2500));
  });
  it('clamps at the Lichess plateau (97.5%) at every rating', () => {
    expect(winPercentFromCp(5000, 2500)).toBeCloseTo(97.54, 1);
    expect(winPercentFromCp(5000, 700)).toBeCloseTo(97.54, 1);
    expect(winPercentFromCp(-5000, 700)).toBeCloseTo(2.46, 1);
  });
});

describe('expected points for the mover', () => {
  it('handles both perspectives', () => {
    const p = ev(AFTER_E4, [['e7e5', 200]]); // White better by 2 pawns
    const w = expectedForMover(p, 'white', 700);
    const b = expectedForMover(p, 'black', 700);
    expect(w).toBeGreaterThan(0.6);
    expect(w + b).toBeCloseTo(1, 10);
  });
  it('mate for and against sits on the plateau', () => {
    expect(expectedFromScore({ kind: 'mate', value: 3 }, 'white', 'white', 700)).toBeCloseTo(0.9754, 3);
    expect(expectedFromScore({ kind: 'mate', value: 3 }, 'black', 'white', 700)).toBeCloseTo(0.0246, 3);
    expect(expectedFromScore({ kind: 'mate', value: -2 }, 'white', 'black', 700)).toBeCloseTo(0.0246, 3);
    expect(expectedFromScore({ kind: 'mate', value: -2 }, 'black', 'black', 700)).toBeCloseTo(0.9754, 3);
  });
  it('mate 0 / checkmate: the side to move is mated, the mover gets 1', () => {
    const p = ev(FOOLS_MATE, []);
    expect(p.terminal).toBe('checkmate');
    expect(expectedForMover(p, 'black', 700)).toBe(1);
    expect(expectedForMover(p, 'white', 700)).toBe(0);
    // A non-terminal-marked mate 0 is read the same way.
    expect(expectedFromScore({ kind: 'mate', value: 0 }, 'black', 'white', 700)).toBe(1);
  });
  it('stalemate and draws are 0.5', () => {
    const p = ev(STALEMATE, []);
    expect(p.terminal).toBe('stalemate');
    expect(expectedForMover(p, 'white', 700)).toBe(0.5);
    expect(expectedForMover({ ...ev(START, [['e2e4', 0]]), terminal: 'draw' }, 'black', 700)).toBe(0.5);
  });
});
