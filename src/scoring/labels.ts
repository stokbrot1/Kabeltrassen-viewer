/**
 * Move labels. Every move gets exactly one label, decided in this order
 * (first match wins):
 *
 *   1. Forced     exactly one legal move
 *   2. Book       position after the move is in the opening book and all earlier moves were book
 *   3. Brilliant  best or nearly best, a real piece sacrifice (SEE, plus one ply: taking must not
 *                 lose more elsewhere), position after ≥ 0.50,
 *                 best alternative below 0.95 (more generous at low ratings)
 *   4. Great      the engine's first choice, critical: the best alternative is ≥ 0.10 worse or
 *                 falls into a worse category (losing / equal / winning); no recaptures,
 *                 no moves with very few legal alternatives, not in a lost position
 *   5. Best       the engine's first choice, the engine's second line when it ties the first
 *                 (labels.bestMax), or any move that delivers checkmate
 *                 (a mating move is never Great or Brilliant)
 *   6. Miss       opponent's previous move lost ≥ 0.10, I was better (≥ 0.60), my move lost ≥ 0.05
 *                 and left me at most 0.80 (and above miss.clearlyLosing, 0 = no lower bound)
 *   7. Loss       Excellent ≤ 0.02 < Good ≤ 0.05 < Inaccuracy ≤ 0.10 < Mistake < 0.30 ≤ Blunder
 *
 * All numbers come from config.ts. Expected points are always the mover's.
 */
import type { Label, ParsedMove, PositionEval } from '../shared/types';
import { bookName } from './book';
import { SCORING_CONFIG, type ScoringConfig } from './config';
import { sacrificeInfo } from './see';
import { expectedForMover, expectedFromScore, sideToMoveOf } from './winChance';

/** Plain label from expected points lost (no special labels). */
export function labelForLoss(loss: number, cfg: ScoringConfig = SCORING_CONFIG): Label {
  const t = cfg.labels;
  if (loss <= t.excellentMax) return 'excellent';
  if (loss <= t.goodMax) return 'good';
  if (loss < t.mistakeFrom) return 'inaccuracy';
  if (loss < t.blunderFrom) return 'mistake';
  return 'blunder';
}

export interface MoveFacts {
  expectedBefore: number;
  expectedAfter: number;
  expectedLoss: number;
  /** Played move equals the engine's first choice in the position before. */
  isEngineBest: boolean;
  /** Expected points of the engine's first line (= expectedBefore). */
  bestExpected: number;
  /** Expected points of the best engine line that starts with a different move than the one played. */
  alternativeExpected?: number;
  deliversMate: boolean;
  /** When the played move is the engine's second line: how far that line is below the first (expected points). */
  playedLineLoss?: number;
}

/** Numbers every label rule needs, from the two evaluated positions. */
export function moveFacts(move: ParsedMove, before: PositionEval, after: PositionEval, rating: number, cfg: ScoringConfig = SCORING_CONFIG): MoveFacts {
  const mover = move.color;
  const expectedBefore = expectedForMover(before, mover, rating, cfg);
  const expectedAfter = expectedForMover(after, mover, rating, cfg);
  const toMove = sideToMoveOf(before.fen);
  const first = before.lines[0];
  const isEngineBest = first?.pv[0] === move.uci;
  const alt = before.lines.find((l) => l.pv[0] !== undefined && l.pv[0] !== move.uci);
  const facts: MoveFacts = {
    expectedBefore,
    expectedAfter,
    expectedLoss: Math.max(0, expectedBefore - expectedAfter),
    isEngineBest,
    bestExpected: expectedBefore,
    deliversMate: after.terminal === 'checkmate',
  };
  const played = before.lines.find((l) => l.pv[0] === move.uci);
  if (played && !isEngineBest) facts.playedLineLoss = Math.max(0, expectedBefore - expectedFromScore(played.score, mover, toMove, rating, cfg));
  if (alt) facts.alternativeExpected = expectedFromScore(alt.score, mover, toMove, rating, cfg);
  return facts;
}

export interface LabelContext {
  move: ParsedMove;
  before: PositionEval;
  after: PositionEval;
  /** Rating of the mover. */
  rating: number;
  /** The opponent's move right before this one, when there is one. */
  prevMove?: ParsedMove;
  /** Expected points the opponent lost with `prevMove`, when known. */
  prevLoss?: number;
  /** Every earlier move of the game was Book (and the game started from the normal position). */
  allBookSoFar: boolean;
}

export interface LabelResult extends MoveFacts {
  label: Label;
  openingName?: string;
}

function category(e: number, cfg: ScoringConfig): number {
  if (e < cfg.great.losing) return 0;
  if (e > cfg.great.winning) return 2;
  return 1;
}

function isRecapture(move: ParsedMove, prev: ParsedMove | undefined): boolean {
  if (!prev || !prev.san.includes('x') || !move.san.includes('x')) return false;
  return prev.uci.slice(2, 4) === move.uci.slice(2, 4);
}

/** Generous thresholds apply below a rating set in config. */
export function brilliantThresholds(rating: number, cfg: ScoringConfig = SCORING_CONFIG) {
  const b = cfg.brilliant;
  const g = rating < b.generousBelowRating;
  return {
    maxLoss: g ? b.maxLossGenerous : b.maxLoss,
    minExpectedAfter: g ? b.minExpectedAfterGenerous : b.minExpectedAfter,
    maxSecondBest: g ? b.maxSecondBestGenerous : b.maxSecondBest,
  };
}

/** Brilliant test, without the sacrifice check (the expensive part). */
export function brilliantByNumbers(f: MoveFacts, rating: number, cfg: ScoringConfig = SCORING_CONFIG): boolean {
  const t = brilliantThresholds(rating, cfg);
  if (!(f.isEngineBest || f.expectedLoss <= t.maxLoss)) return false;
  if (f.expectedAfter < t.minExpectedAfter) return false;
  if (f.alternativeExpected !== undefined && f.alternativeExpected >= t.maxSecondBest) return false;
  return true;
}

/** Great test on the numbers alone (callers also exclude recaptures, forced and book moves). */
export function greatByNumbers(f: MoveFacts, cfg: ScoringConfig = SCORING_CONFIG): boolean {
  if (!f.isEngineBest || f.alternativeExpected === undefined) return false;
  const g = cfg.great;
  if (f.bestExpected < g.losing) return false;
  const gap = f.bestExpected - f.alternativeExpected;
  if (gap >= g.minGap) return true;
  return gap >= g.minGapForCategoryChange && category(f.alternativeExpected, cfg) < category(f.bestExpected, cfg);
}

export function missByNumbers(f: MoveFacts, prevLoss: number | undefined, cfg: ScoringConfig = SCORING_CONFIG): boolean {
  const m = cfg.miss;
  if (f.isEngineBest || prevLoss === undefined || prevLoss < m.opponentMinLoss) return false;
  return f.expectedLoss >= m.minLoss && f.expectedBefore >= m.winningAvailable && f.expectedAfter <= m.leftEqualOrWorse && f.expectedAfter > m.clearlyLosing;
}

export function labelMove(ctx: LabelContext, cfg: ScoringConfig = SCORING_CONFIG): LabelResult {
  const { move, before, after, rating } = ctx;
  const f = moveFacts(move, before, after, rating, cfg);
  const out = (label: Label, extra: Partial<LabelResult> = {}): LabelResult => ({ ...f, label, ...extra });

  if (move.legalMoves === 1) return out('forced');
  if (ctx.allBookSoFar) {
    const name = bookName(move.fenAfter);
    if (name) return out('book', { openingName: name });
  }
  const best = f.isEngineBest || f.deliversMate || (f.playedLineLoss !== undefined && f.playedLineLoss <= cfg.labels.bestMax);
  const facts: MoveFacts = best && !f.isEngineBest ? { ...f, isEngineBest: true } : f;

  if (!f.deliversMate && brilliantByNumbers(facts, rating, cfg) && sacrificeInfo(move.fenBefore, move.uci, cfg).isSacrifice) {
    return out('brilliant');
  }
  if (!f.deliversMate && move.legalMoves >= cfg.great.minLegalMoves && !isRecapture(move, ctx.prevMove) && greatByNumbers(facts, cfg)) {
    return out('great');
  }
  if (best) return out('best');
  if (missByNumbers(f, ctx.prevLoss, cfg)) return out('miss');
  return out(labelForLoss(f.expectedLoss, cfg));
}
