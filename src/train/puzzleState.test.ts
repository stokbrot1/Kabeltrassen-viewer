import { describe, expect, it } from 'vitest';
import { memoryAdapter } from '../data/memory';
import { createRepo } from '../data/repo';
import { freshPuzzleState, loadPuzzleState, PUZZLE_KEY, rateAttempt } from './puzzleState';

describe('puzzle state', () => {
  it('starts at 1000 and survives a reload', async () => {
    const repo = createRepo(memoryAdapter());
    const s = await loadPuzzleState(repo);
    expect(Math.round(s.me.rating)).toBe(1000);
    const r = rateAttempt(s, 'p1', 1100, true);
    expect(r.after).toBeGreaterThan(r.before);
    await repo.setTrain(PUZZLE_KEY, r.state);
    const again = await loadPuzzleState(repo);
    expect(again.seen).toEqual(['p1']);
    expect(again.played).toBe(1);
  });

  it('a fail lowers the rating and still marks the puzzle seen', () => {
    const r = rateAttempt(freshPuzzleState(), 'p2', 1000, false);
    expect(r.after).toBeLessThan(r.before);
    expect(r.state.seen).toEqual(['p2']);
  });

  it('ignores damaged stored data', async () => {
    const repo = createRepo(memoryAdapter());
    await repo.setTrain(PUZZLE_KEY, { nonsense: true });
    expect((await loadPuzzleState(repo)).played).toBe(0);
  });
});
