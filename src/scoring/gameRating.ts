/**
 * Game Rating: chess.com does not publish its formula. This is a linear model
 * (see config.gameRating) in the player's rating and the game accuracy, fitted
 * to 14 Game Ratings read off chess.com review screens. With chess.com's own
 * accuracy as input it lands within 86 points on average (max 200); with ours,
 * our accuracy error adds about 39 points per accuracy point.
 */
import { SCORING_CONFIG, type ScoringConfig } from './config';

export function estimateGameRating(accuracy: number, averageLoss: number, rating: number, cfg: ScoringConfig = SCORING_CONFIG): number {
  const g = cfg.gameRating;
  const raw = g.ratingWeight * rating + g.accuracySlope * (accuracy - g.accuracyPivot) + g.lossSlope * (averageLoss - g.lossPivot);
  const rounded = Math.round(raw / g.roundTo) * g.roundTo;
  return Math.min(g.max, Math.max(g.min, rounded));
}
