/**
 * Which positions deserve a deep second search (SPEC "Analysis engine", pass 2):
 * moves losing ≥ 0.05, candidate Brilliant / Great / Miss moves and close
 * calls near a label boundary. Both the position before and after such a move
 * are returned (indices into game.fens), sorted, without terminal positions.
 */
import type { ParsedGame, PositionEval } from '../shared/types';
import { SCORING_CONFIG, type ScoringConfig } from './config';
import { moveFacts } from './labels';
import { sacrificeInfo } from './see';
import { ratingOf } from './buildReport';

export function selectPass2(game: ParsedGame, positions: (PositionEval | undefined)[], cfg: ScoringConfig = SCORING_CONFIG): number[] {
  const p2 = cfg.pass2;
  const bounds = [cfg.labels.excellentMax, cfg.labels.goodMax, cfg.labels.mistakeFrom, cfg.labels.blunderFrom];
  const picked = new Set<number>();
  const losses: (number | undefined)[] = [];

  game.moves.forEach((move, ply) => {
    const before = positions[ply];
    const after = positions[ply + 1];
    if (!before || !after) {
      losses.push(undefined);
      return;
    }
    const f = moveFacts(move, before, after, ratingOf(game, move.color, cfg), cfg);
    losses.push(f.expectedLoss);
    if (move.legalMoves === 1) return;
    const prevLoss = losses[ply - 1];
    let pick = f.expectedLoss >= p2.minLoss;
    if (!pick && !f.isEngineBest) pick = bounds.some((b) => Math.abs(f.expectedLoss - b) <= p2.boundaryMargin * b);
    if (!pick && f.isEngineBest && f.alternativeExpected !== undefined) pick = f.bestExpected - f.alternativeExpected >= p2.greatCandidateGap;
    if (!pick && !f.isEngineBest && prevLoss !== undefined && prevLoss >= p2.missCandidateOpponentLoss) {
      pick = f.expectedBefore >= cfg.miss.winningAvailable - 0.1;
    }
    if (!pick && f.expectedLoss <= p2.brilliantCandidateMaxLoss && f.expectedAfter >= cfg.brilliant.minExpectedAfterGenerous - 0.1) {
      pick = sacrificeInfo(move.fenBefore, move.uci, cfg).isSacrifice;
    }
    if (pick) {
      picked.add(ply);
      picked.add(ply + 1);
    }
  });

  return [...picked].filter((i) => positions[i] && !positions[i]!.terminal).sort((a, b) => a - b);
}
