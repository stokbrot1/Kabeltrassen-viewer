import { describe, expect, it } from 'vitest';
import { gameAccuracy, harmonicMean, moveAccuracy, standardDeviation, volatilityWeights, weightedMean } from './accuracy';
import { SCORING_CONFIG } from './config';

const LICHESS = { ...SCORING_CONFIG, accuracy: { a: 103.1668, b: 0.04354, c: 3.1669, bonus: 0 } };

describe('move accuracy (Lichess formula)', () => {
  it('known values', () => {
    expect(moveAccuracy(50, 50, LICHESS)).toBeCloseTo(99.9999, 3);
    expect(moveAccuracy(60, 50, LICHESS)).toBeCloseTo(103.1668 * Math.exp(-0.4354) - 3.1669, 6); // 63.58
    expect(moveAccuracy(60, 50, LICHESS)).toBeCloseTo(63.58, 1);
    expect(moveAccuracy(80, 50, LICHESS)).toBeCloseTo(103.1668 * Math.exp(-0.04354 * 30) - 3.1669, 6);
  });
  it('a gain counts as no loss, a huge loss clamps at 0', () => {
    expect(moveAccuracy(40, 70, LICHESS)).toBeCloseTo(99.9999, 3);
    expect(moveAccuracy(100, 0, LICHESS)).toBe(0);
  });
});

describe('move accuracy (tuned config)', () => {
  it('same formula with the configured b and bonus, clamped to 0..100', () => {
    const { a, b, c, bonus } = SCORING_CONFIG.accuracy;
    expect(moveAccuracy(60, 50)).toBeCloseTo(a * Math.exp(-b * 10) - c + bonus, 6);
    expect(moveAccuracy(50, 50)).toBe(100);
    expect(moveAccuracy(100, 0)).toBeGreaterThanOrEqual(0);
    expect(moveAccuracy(70, 50)).toBeLessThan(moveAccuracy(60, 50));
  });
});

describe('game accuracy', () => {
  it('helpers', () => {
    expect(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
    expect(weightedMean([100, 50], [1, 3])).toBe(62.5);
    expect(harmonicMean([100, 50])).toBeCloseTo(66.667, 3);
    expect(harmonicMean([100, 0])).toBeCloseTo(2 / (1 / 100 + 1), 6); // floored at 1
  });
  it('one weight per ply, clamped to [0.5, weightMax]', () => {
    const calm = Array.from({ length: 41 }, () => 50);
    const w = volatilityWeights(calm);
    expect(w).toHaveLength(40);
    expect(w.every((x) => x === 0.5)).toBe(true);
    const wild = Array.from({ length: 41 }, (_, i) => (i % 2 ? 0 : 100));
    expect(volatilityWeights(wild).every((x) => x === SCORING_CONFIG.gameAccuracy.weightMax)).toBe(true);
    expect(volatilityWeights([50, 60])).toHaveLength(1);
    expect(volatilityWeights([50])).toHaveLength(0);
  });
  it('average of weighted and harmonic means, per colour', () => {
    const moves = [
      { ply: 0, color: 'white' as const, accuracy: 100 },
      { ply: 1, color: 'black' as const, accuracy: 80 },
      { ply: 2, color: 'white' as const, accuracy: 50 },
      { ply: 3, color: 'black' as const, accuracy: 80 },
    ];
    const r = gameAccuracy(moves, [1, 1, 3, 1]);
    expect(r.white).toBeCloseTo((62.5 + 200 / 3) / 2, 6);
    expect(r.black).toBeCloseTo(80, 6);
    expect(gameAccuracy([], []).white).toBe(0);
  });
});
