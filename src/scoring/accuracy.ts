/**
 * Move and game accuracy, following Lichess:
 * https://lichess.org/page/accuracy (AccuracyPercent.scala).
 */
import type { Color } from '../shared/types';
import { SCORING_CONFIG, type ScoringConfig } from './config';

/** Accuracy (0..100) of one move from the mover's win% (0..100) before and after. */
export function moveAccuracy(winBefore: number, winAfter: number, cfg: ScoringConfig = SCORING_CONFIG): number {
  const { a, b, c, bonus } = cfg.accuracy;
  const diff = Math.max(0, winBefore - winAfter);
  const raw = a * Math.exp(-b * diff) - c + bonus;
  return Math.min(100, Math.max(0, raw));
}

/** Population standard deviation. */
export function standardDeviation(xs: number[]): number {
  if (xs.length === 0) return 0;
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
}

/**
 * One volatility weight per ply from the White-perspective win% series
 * (length plies + 1: the position before every ply plus the final one).
 * Calm stretches weigh little, sharp ones a lot (window std-dev, clamped).
 */
export function volatilityWeights(whiteWin: number[], cfg: ScoringConfig = SCORING_CONFIG): number[] {
  const g = cfg.gameAccuracy;
  const plies = whiteWin.length - 1;
  if (plies <= 0) return [];
  const size = Math.min(g.windowMax, Math.max(g.windowMin, Math.floor(plies / g.windowDivisor)));
  const first = whiteWin.slice(0, Math.min(size, whiteWin.length));
  const windows: number[][] = [];
  for (let i = 0; i < Math.min(size, whiteWin.length) - 2; i++) windows.push(first);
  if (whiteWin.length <= size) windows.push(whiteWin);
  else for (let i = 0; i + size <= whiteWin.length; i++) windows.push(whiteWin.slice(i, i + size));
  return windows.slice(0, plies).map((w) => Math.min(g.weightMax, Math.max(g.weightMin, standardDeviation(w))));
}

export function weightedMean(values: number[], weights: number[]): number {
  let s = 0;
  let w = 0;
  values.forEach((v, i) => {
    const wi = weights[i] ?? 1;
    s += v * wi;
    w += wi;
  });
  return w > 0 ? s / w : 0;
}

export function harmonicMean(values: number[], floor = SCORING_CONFIG.gameAccuracy.harmonicFloor): number {
  if (values.length === 0) return 0;
  return values.length / values.reduce((s, v) => s + 1 / Math.max(floor, v), 0);
}

export interface PlyAccuracy {
  ply: number;
  color: Color;
  accuracy: number;
}

/**
 * Game accuracy per player: average of the volatility-weighted mean and the
 * harmonic mean of that player's move accuracies. `weights[ply]` from
 * {@link volatilityWeights}. Players without moves get 0.
 */
export function gameAccuracy(moves: PlyAccuracy[], weights: number[], cfg: ScoringConfig = SCORING_CONFIG): Record<Color, number> {
  const side = (c: Color) => {
    const ms = moves.filter((m) => m.color === c);
    if (ms.length === 0) return 0;
    const acc = ms.map((m) => m.accuracy);
    const w = ms.map((m) => weights[m.ply] ?? 1);
    return (weightedMean(acc, w) + harmonicMean(acc, cfg.gameAccuracy.harmonicFloor)) / 2;
  };
  return { white: side('white'), black: side('black') };
}
