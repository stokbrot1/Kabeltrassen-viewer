/**
 * Game Rating: chess.com does not publish its formula. This is a deliberately
 * simple linear model (see config.gameRating), fitted to only two known points:
 *   rating 707, accuracy 91.6 → 1450;  rating 668, accuracy 80.6 → 1250.
 * Two points fix exactly two parameters (slope and pivot of accuracy); they say
 * nothing about how average loss or rating should enter beyond that, so the
 * loss term is 0 until more calibration games exist. Treat it as a rough guess.
 */
import { SCORING_CONFIG, type ScoringConfig } from './config';

export function estimateGameRating(accuracy: number, averageLoss: number, rating: number, cfg: ScoringConfig = SCORING_CONFIG): number {
  const g = cfg.gameRating;
  const raw = rating + g.accuracySlope * (accuracy - g.accuracyPivot) + g.lossSlope * (averageLoss - g.lossPivot);
  const rounded = Math.round(raw / g.roundTo) * g.roundTo;
  return Math.min(g.max, Math.max(g.min, rounded));
}
