import { describe, expect, it } from 'vitest';
import { estimateGameRating } from './gameRating';

describe('game rating', () => {
  it('reproduces the two known chess.com points', () => {
    expect(estimateGameRating(91.6, 0.02, 707)).toBe(1450);
    expect(estimateGameRating(80.6, 0.05, 668)).toBe(1250);
  });
  it('rounds to 50, rises with accuracy, stays in range', () => {
    expect(estimateGameRating(85, 0.03, 1000) % 50).toBe(0);
    expect(estimateGameRating(95, 0.03, 1000)).toBeGreaterThan(estimateGameRating(70, 0.03, 1000));
    expect(estimateGameRating(0, 0.5, 100)).toBe(100);
    expect(estimateGameRating(100, 0, 3000)).toBe(3200);
  });
});
