import { describe, expect, it } from 'vitest';
import { MIN_RD, START_RATING, updateAfterPuzzle, updateMany } from './glicko';

describe('Glicko-2', () => {
  it("reproduces Glickman's worked example", () => {
    const r = updateMany(
      { rating: 1500, rd: 200, vol: 0.06 },
      [
        { opp: { rating: 1400, rd: 30 }, score: 1 },
        { opp: { rating: 1550, rd: 100 }, score: 0 },
        { opp: { rating: 1700, rd: 300 }, score: 0 },
      ],
    );
    expect(r.rating).toBeCloseTo(1464.06, 1);
    expect(r.rd).toBeCloseTo(151.52, 1);
    expect(r.vol).toBeCloseTo(0.05999, 4);
  });

  it('moves up on a win and down on a loss, and a new player moves a lot', () => {
    const up = updateAfterPuzzle(START_RATING, 1000, true);
    const down = updateAfterPuzzle(START_RATING, 1000, false);
    expect(up.rating).toBeGreaterThan(1100);
    expect(down.rating).toBeLessThan(900);
    expect(up.rd).toBeLessThan(START_RATING.rd);
  });

  it('beating a much harder puzzle gains more than beating an easy one', () => {
    const me = { rating: 1200, rd: 100, vol: 0.06 };
    const hard = updateAfterPuzzle(me, 1600, true).rating - me.rating;
    const easy = updateAfterPuzzle(me, 800, true).rating - me.rating;
    expect(hard).toBeGreaterThan(easy);
    expect(easy).toBeGreaterThan(0);
  });

  it('keeps the deviation above the floor after many games', () => {
    let me = START_RATING;
    for (let i = 0; i < 300; i++) me = updateAfterPuzzle(me, me.rating, i % 2 === 0);
    expect(me.rd).toBeGreaterThanOrEqual(MIN_RD);
    expect(Number.isFinite(me.rating)).toBe(true);
  });
});
