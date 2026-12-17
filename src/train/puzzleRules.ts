/**
 * Puzzle rules, as Lichess defines its puzzles: `moves[0]` is the opponent's move that starts
 * the puzzle; then I move, the opponent answers, and so on. A wrong move fails the puzzle.
 * Any move that checkmates also counts as correct.
 */
import { Chess } from 'chess.js';
import type { PuzzleRow } from './types';

export interface AppliedMove {
  uci: string;
  san: string;
  fen: string;
}

/** Plays a UCI move on a FEN. Returns null when it is illegal. */
export function applyUci(fen: string, uci: string): AppliedMove | null {
  try {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 ? { promotion: uci[4]! } : {}) });
    return { uci: m.from + m.to + (m.promotion ?? ''), san: m.san, fen: c.fen() };
  } catch {
    return null;
  }
}

export interface PuzzleStart {
  /** The opponent's move that is played first (animated), and the position after it. */
  first: AppliedMove;
  /** The side I play. */
  color: 'white' | 'black';
}

export function startPuzzle(p: PuzzleRow): PuzzleStart | null {
  const first = applyUci(p.fen, p.moves[0] ?? '');
  if (!first) return null;
  return { first, color: first.fen.split(' ')[1] === 'b' ? 'black' : 'white' };
}

export interface PuzzleRun {
  puzzle: PuzzleRow;
  /** Current position (my turn). */
  fen: string;
  /** Index in `moves` of the move I must find next. */
  next: number;
}

export function newRun(p: PuzzleRow, start: PuzzleStart): PuzzleRun {
  return { puzzle: p, fen: start.first.fen, next: 1 };
}

export type StepResult =
  | { kind: 'wrong' }
  | { kind: 'ok'; mine: AppliedMove; reply?: AppliedMove; done: boolean; run: PuzzleRun };

/**
 * Checks my move (UCI; a promotion given by the board is always a queen, the expected promotion
 * piece is used when the move matches from/to).
 */
export function step(run: PuzzleRun, uci: string): StepResult {
  const expected = run.puzzle.moves[run.next];
  if (!expected) return { kind: 'wrong' };
  const sameSquares = uci.slice(0, 4) === expected.slice(0, 4);
  const mine = applyUci(run.fen, sameSquares ? expected : uci);
  if (!mine) return { kind: 'wrong' };
  const mates = new Chess(mine.fen).isCheckmate();
  if (!sameSquares && !mates) return { kind: 'wrong' };
  const replyUci = run.puzzle.moves[run.next + 1];
  if (mates || !replyUci) return { kind: 'ok', mine, done: true, run: { ...run, fen: mine.fen, next: run.next + 2 } };
  const reply = applyUci(mine.fen, replyUci);
  if (!reply) return { kind: 'ok', mine, done: true, run: { ...run, fen: mine.fen, next: run.next + 2 } };
  const done = run.next + 2 >= run.puzzle.moves.length;
  return { kind: 'ok', mine, reply, done, run: { ...run, fen: reply.fen, next: run.next + 2 } };
}

/** The move I must find now (UCI), for the solution arrow. */
export function expectedMove(run: PuzzleRun): string | null {
  return run.puzzle.moves[run.next] ?? null;
}
