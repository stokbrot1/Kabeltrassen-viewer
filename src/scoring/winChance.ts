/**
 * Win chance and expected points. All inputs are White-perspective scores;
 * outputs are for the requested side.
 */
import type { Color, PositionEval, WhiteScore } from '../shared/types';
import { SCORING_CONFIG, type ScoringConfig } from './config';

export function sideToMoveOf(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

export function opposite(c: Color): Color {
  return c === 'white' ? 'black' : 'white';
}

/** Curve steepness for a player of this rating (linear between two anchors, clamped). */
export function curveK(rating: number, cfg: ScoringConfig = SCORING_CONFIG): number {
  const { kLow, kHigh, ratingLow, ratingHigh } = cfg.winChance;
  const t = Math.min(1, Math.max(0, (rating - ratingLow) / (ratingHigh - ratingLow)));
  return kLow + (kHigh - kLow) * t;
}

/** Win% (0..100) for the side whose centipawn score this is. */
export function winPercentFromCp(cp: number, rating: number, cfg: ScoringConfig = SCORING_CONFIG): number {
  const m = cfg.winChance.maxCurveArg;
  const x = Math.max(-m, Math.min(m, curveK(rating, cfg) * cp));
  return 50 + 50 * (2 / (1 + Math.exp(-x)) - 1);
}

/**
 * Expected points (0..1) for `side` from a White-perspective score in a
 * position with `toMove` to move. Mate in n sits on the curve's plateau;
 * mate 0 means `toMove` is checkmated.
 */
export function expectedFromScore(score: WhiteScore, side: Color, toMove: Color, rating: number, cfg: ScoringConfig = SCORING_CONFIG): number {
  if (score.kind === 'mate' && score.value === 0) return side === toMove ? 0 : 1;
  const sign = side === 'white' ? 1 : -1;
  if (score.kind === 'mate') return winPercentFromCp(sign * (score.value > 0 ? Infinity : -Infinity), rating, cfg) / 100;
  return winPercentFromCp(sign * score.value, rating, cfg) / 100;
}

/** Expected points for `side` in an evaluated position. Handles terminal positions exactly. */
export function expectedForSide(pos: PositionEval, side: Color, rating: number, cfg: ScoringConfig = SCORING_CONFIG): number {
  const toMove = sideToMoveOf(pos.fen);
  if (pos.terminal === 'checkmate') return side === toMove ? 0 : 1;
  if (pos.terminal === 'stalemate' || pos.terminal === 'draw') return 0.5;
  return expectedFromScore(pos.score, side, toMove, rating, cfg);
}

/**
 * Expected points for the player who made the move that led to (or starts from) `pos`.
 * Delivered checkmate: the mover gets 1.0. Stalemate or draw: 0.5.
 */
export function expectedForMover(pos: PositionEval, mover: Color, rating: number, cfg: ScoringConfig = SCORING_CONFIG): number {
  return expectedForSide(pos, mover, rating, cfg);
}
