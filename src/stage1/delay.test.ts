import { describe, expect, it } from 'vitest';
import { makeMonthly, REFERENCE_END_TIME } from '../shared/fixtures/apiMonthly';
import type { ChessComApiGame } from '../shared/types';
import { applyCheck, delayRange, rejectFound, startDelay } from './delay';

const base = makeMonthly().games[0]!;
const game = (n: number, end: number): ChessComApiGame => ({ ...base, url: `https://www.chess.com/game/live/${n}`, end_time: end });

describe('publish delay test', () => {
  it('reports at once when the game is already there', () => {
    const start = (REFERENCE_END_TIME + 50) * 1000;
    const s = applyCheck(startDelay('stokbrot', start), [base], start + 1000);
    expect(s.status).toBe('found');
    expect(s.found?.opponent).toBe('fahadkhan1059');
    expect(delayRange(s.found!)).toEqual({ max: 51 });
  });
  it('waits for a new game and reports a range', () => {
    const end = REFERENCE_END_TIME + 3 * 3600; // newest is old
    const start = (end + 10) * 1000;
    let s = applyCheck(startDelay('stokbrot', start), [base], start);
    expect(s.status).toBe('waiting');
    s = applyCheck(s, [base], start + 60_000);
    expect(s.status).toBe('waiting');
    s = applyCheck(s, [base, game(2, end)], start + 120_000);
    expect(s.status).toBe('found');
    expect(delayRange(s.found!)).toEqual({ min: 70, max: 130 });
  });
  it('lets me reject a wrong game and keeps waiting', () => {
    const start = (REFERENCE_END_TIME + 60) * 1000;
    let s = applyCheck(startDelay('stokbrot', start), [base], start);
    s = rejectFound(s);
    expect(s.status).toBe('waiting');
    s = applyCheck(s, [base], start + 60_000);
    expect(s.status).toBe('waiting');
    s = applyCheck(s, [base, game(3, REFERENCE_END_TIME + 100)], start + 120_000);
    expect(s.found?.url).toContain('/3');
  });
});
