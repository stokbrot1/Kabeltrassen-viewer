/** Puzzle state: load, save, and the rating change after a puzzle. Pure except for the repo. */
import type { Repo } from '../data/repo';
import { START_RATING, updateAfterPuzzle } from './glicko';
import type { PuzzleState } from './types';

export const PUZZLE_KEY = 'puzzle';

export function freshPuzzleState(): PuzzleState {
  return { me: { ...START_RATING }, seen: [], played: 0 };
}

export async function loadPuzzleState(repo: Pick<Repo, 'getTrain'>): Promise<PuzzleState> {
  const s = await repo.getTrain<PuzzleState>(PUZZLE_KEY);
  if (!s || !s.me || !Array.isArray(s.seen)) return freshPuzzleState();
  return s;
}

export interface Rated {
  state: PuzzleState;
  before: number;
  after: number;
}

/** Applies the first attempt at a puzzle: the rating moves and the puzzle counts as seen. */
export function rateAttempt(state: PuzzleState, puzzleId: string, puzzleRating: number, solved: boolean): Rated {
  const before = Math.round(state.me.rating);
  const me = updateAfterPuzzle(state.me, puzzleRating, solved);
  const seen = state.seen.includes(puzzleId) ? state.seen : [...state.seen, puzzleId];
  return { state: { me, seen, played: state.played + 1 }, before, after: Math.round(me.rating) };
}
