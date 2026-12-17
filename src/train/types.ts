/** Shared types of the training features (rated puzzles, opening trainer). */
import type { Color } from '../shared/types';

/** One puzzle as the app uses it. `moves[0]` is the opponent's move that starts the puzzle. */
export interface PuzzleRow {
  id: string;
  /** Position before the opponent's first move. */
  fen: string;
  /** UCI moves: opponent, me, opponent, me, … (always ends on my move). */
  moves: string[];
  rating: number;
  /** Theme names as Lichess writes them, limited to the ones the app names. */
  themes: string[];
}

/** `public/puzzles/index.json`: how many chunk files each rating bucket has. */
export interface PuzzleIndex {
  bucketSize: number;
  /** Bucket start rating (as string) → number of chunk files `<bucket>/<n>.json`. */
  buckets: Record<string, number>;
}

/** A Glicko-2 rating, in display units. */
export interface Glicko {
  rating: number;
  rd: number;
  vol: number;
}

export interface PuzzleState {
  me: Glicko;
  /** Ids of puzzles already shown (the first attempt counted). */
  seen: string[];
  played: number;
}

export interface Schedule {
  box: 0 | 1 | 2 | 3 | 4 | 5;
  dueAt: number;
  seen: number;
}

export interface OpeningNode {
  uci: string;
  san: string;
  /** Opening or variation name, when the line has one from here on. */
  name?: string;
  children: OpeningNode[];
}

export interface OpeningTree {
  id: string;
  name: string;
  color: Color;
  /** One plain sentence: what this opening is about. */
  idea: string;
  keyIdeas: string[];
  /** Possible first moves (White's first move for White openings, the reply for Black ones come as the tree root). */
  root: OpeningNode[];
}

export interface OpeningState {
  /** Id of the opening being learned. */
  current?: string;
  /** Position key (`<tree id>:<epd hash>`) → schedule, only for positions where I move. */
  positions: Record<string, Schedule>;
  /** Tree id → how many of its lines were learned (shown once). */
  learned: Record<string, string[]>;
  /** How many new lines were started on this day (local date, `YYYY-MM-DD`). */
  newToday: { day: string; count: number };
}
