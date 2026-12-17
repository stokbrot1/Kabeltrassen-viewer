import { describe, expect, it } from 'vitest';
import { estimateGameRating } from './gameRating';

/** [chess.com accuracy, player rating, chess.com Game Rating] from review screenshots (calibration/games). */
const SCREENSHOTS: Array<[number, number, number]> = [
  [91.6, 707, 1450], [80.6, 668, 1250], [73.7, 666, 700], [84.0, 742, 1400],
  [65.2, 504, 500], [62.8, 494, 100], [62.7, 478, 350], [58.2, 514, 200],
  [62.3, 682, 500], [58.7, 718, 300], [76.3, 526, 1000], [75.4, 526, 850],
  [75.7, 2876, 2450], [85.9, 3452, 3300],
];

describe('game rating', () => {
  it('stays close to the 14 chess.com Game Ratings when given chess.com accuracy', () => {
    const errors = SCREENSHOTS.map(([acc, rating, gr]) => Math.abs(estimateGameRating(acc, 0.05, rating) - gr));
    expect(errors.reduce((s, e) => s + e, 0) / errors.length).toBeLessThan(90);
    expect(Math.max(...errors)).toBeLessThanOrEqual(200);
  });
  it('rounds to 50, rises with accuracy and rating, stays in range', () => {
    expect(estimateGameRating(85, 0.03, 1000) % 50).toBe(0);
    expect(estimateGameRating(95, 0.03, 1000)).toBeGreaterThan(estimateGameRating(70, 0.03, 1000));
    expect(estimateGameRating(80, 0.03, 1500)).toBeGreaterThan(estimateGameRating(80, 0.03, 800));
    expect(estimateGameRating(0, 0.5, 100)).toBe(100);
    expect(estimateGameRating(100, 0, 3500)).toBe(3500);
  });
});
