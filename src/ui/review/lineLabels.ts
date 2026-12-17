/**
 * Labels for moves the user plays while exploring a line in the Review screen. They use the
 * same rules as the game's own moves (labelMove), with the evaluations the screen already has.
 */
import { Chess } from 'chess.js';
import { bookLoaded, bookName } from '../../scoring/book';
import { labelMove } from '../../scoring/labels';
import { sideToMoveOf } from '../../scoring/winChance';
import type { Color, Label, ParsedMove, PositionEval } from '../../shared/types';

export interface LineStep {
  uci: string;
  san: string;
  /** Position after the move. */
  fen: string;
}

export interface LineContext {
  /** Position before the first step. */
  startFen: string;
  /** Ply number of the first step in the game. */
  firstPly: number;
  /** Rating used for each side (the same as for the game's own moves). */
  rating: Record<Color, number>;
  /** The game move right before the line, and what it lost, when known. */
  prevMove?: ParsedMove;
  prevLoss?: number;
  /** Every game move before the line was Book. */
  allBookSoFar: boolean;
}

function legalCount(fen: string): number {
  try {
    return new Chess(fen).moves().length;
  } catch {
    return 0;
  }
}

/**
 * One label per step; undefined while an evaluation is still missing.
 * `evalOf` returns the evaluation of a position, all at the same node budget.
 */
export function labelLine(steps: readonly LineStep[], ctx: LineContext, evalOf: (fen: string) => PositionEval | undefined): (Label | undefined)[] {
  const out: (Label | undefined)[] = [];
  let fenBefore = ctx.startFen;
  let prev: ParsedMove | undefined = ctx.prevMove;
  let prevLoss = ctx.prevLoss;
  let allBook = ctx.allBookSoFar && bookLoaded();
  steps.forEach((s, i) => {
    const color = sideToMoveOf(fenBefore);
    const move: ParsedMove = { ply: ctx.firstPly + i, color, san: s.san, uci: s.uci, fenBefore, fenAfter: s.fen, legalMoves: legalCount(fenBefore) };
    const before = evalOf(fenBefore);
    const after = evalOf(s.fen);
    if (before && after) {
      const r = labelMove({
        move,
        before,
        after,
        rating: ctx.rating[color],
        allBookSoFar: allBook,
        ...(prev ? { prevMove: prev } : {}),
        ...(prevLoss !== undefined ? { prevLoss } : {}),
      });
      out.push(r.label);
      prevLoss = r.expectedLoss;
    } else {
      out.push(undefined);
      prevLoss = undefined;
    }
    if (allBook && !bookName(s.fen)) allBook = false;
    prev = move;
    fenBefore = s.fen;
  });
  return out;
}
