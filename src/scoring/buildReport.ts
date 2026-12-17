/**
 * Builds a GameReport from a parsed game and whatever position evaluations
 * exist so far. Pure and cheap enough to call after every engine result.
 *
 * Partial data: a move is analysed only when the positions before and after it
 * are both evaluated. `moves` holds only analysed moves (in ply order, each with
 * its `ply`), counts and accuracy cover only those, `progress` is the analysed
 * fraction and `complete` is true when every move is analysed.
 * `positions` holds the evaluated positions from the start up to the first gap
 * (the shared type has no holes); when complete it holds all of them.
 */
import { Chess } from 'chess.js';
import { LABELS, type Color, type GameReport, type LabelCounts, type MoveAnalysis, type ParsedGame, type PlayerSummary, type PositionEval } from '../shared/types';
import { gameAccuracy, moveAccuracy, volatilityWeights } from './accuracy';
import { bookName } from './book';
import { SCORING_CONFIG, type ScoringConfig } from './config';
import { estimateGameRating } from './gameRating';
import { labelMove, moveFacts } from './labels';
import { expectedForSide } from './winChance';

/** Bump when scoring changes so stored reports are recomputed. */
export const SCORING_VERSION = 2;

const START_EPD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

export function emptyCounts(): LabelCounts {
  return Object.fromEntries(LABELS.map((l) => [l, 0])) as LabelCounts;
}

export function ratingOf(game: ParsedGame, color: Color, cfg: ScoringConfig = SCORING_CONFIG): number {
  return game[color].rating ?? cfg.defaultRating;
}

/** SAN of a UCI move in a position, or the UCI itself if it is not legal there. */
export function uciToSan(fen: string, uci: string): string {
  const key = `${fen}|${uci}`;
  const hit = sanCache.get(key);
  if (hit !== undefined) return hit;
  let san = uci;
  try {
    const c = new Chess(fen);
    san = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 ? { promotion: uci[4] } : {}) }).san;
  } catch {
    /* not legal here: keep the UCI */
  }
  if (sanCache.size > 4000) sanCache.clear();
  sanCache.set(key, san);
  return san;
}

const sanCache = new Map<string, string>();

/** bookPrefix[i] is true when every move before ply i leads to a book position (and the game started normally). */
export function bookPrefix(game: ParsedGame): boolean[] {
  const out: boolean[] = [];
  let ok = game.startFen.split(' ').slice(0, 4).join(' ') === START_EPD;
  for (let i = 0; i <= game.moves.length; i++) {
    out.push(ok);
    const m = game.moves[i];
    if (m && ok && !bookName(m.fenAfter)) ok = false;
  }
  return out;
}

export interface BuildOptions {
  gameId: string;
  config?: ScoringConfig;
}

export function buildReport(game: ParsedGame, positions: (PositionEval | undefined)[], opts: BuildOptions): GameReport {
  const cfg = opts.config ?? SCORING_CONFIG;
  const rating: Record<Color, number> = { white: ratingOf(game, 'white', cfg), black: ratingOf(game, 'black', cfg) };
  const book = bookPrefix(game);
  const moves: MoveAnalysis[] = [];
  const lossByPly: (number | undefined)[] = [];

  game.moves.forEach((move, ply) => {
    const before = positions[ply];
    const after = positions[ply + 1];
    if (!before || !after) {
      lossByPly.push(undefined);
      return;
    }
    const prevMove = ply > 0 ? game.moves[ply - 1] : undefined;
    const prevLoss = lossByPly[ply - 1];
    const r = labelMove(
      { move, before, after, rating: rating[move.color], allBookSoFar: book[ply] ?? false, ...(prevMove ? { prevMove } : {}), ...(prevLoss !== undefined ? { prevLoss } : {}) },
      cfg,
    );
    lossByPly.push(r.expectedLoss);
    const bestUci = before.lines[0]?.pv[0] ?? move.uci;
    const a: MoveAnalysis = {
      ply,
      color: move.color,
      san: move.san,
      uci: move.uci,
      fenBefore: move.fenBefore,
      fenAfter: move.fenAfter,
      expectedBefore: r.expectedBefore,
      expectedAfter: r.expectedAfter,
      expectedLoss: r.expectedLoss,
      accuracy: moveAccuracy(100 * r.expectedBefore, 100 * r.expectedAfter, cfg),
      label: r.label,
      bestUci,
      bestSan: bestUci === move.uci ? move.san : uciToSan(move.fenBefore, bestUci),
    };
    if (r.openingName) a.openingName = r.openingName;
    if (move.clockSeconds !== undefined) a.clockSeconds = move.clockSeconds;
    moves.push(a);
  });

  // Volatility series from White's view; gaps carry the last known value.
  const avgRating = (rating.white + rating.black) / 2;
  let last = 50;
  const series = game.fens.map((_, i) => {
    const p = positions[i];
    if (p) last = 100 * expectedForSide(p, 'white', avgRating, cfg);
    return last;
  });
  const weights = volatilityWeights(series, cfg);
  const acc = gameAccuracy(moves, weights, cfg);

  const summary = (color: Color): PlayerSummary => {
    const mine = moves.filter((m) => m.color === color);
    const counts = emptyCounts();
    for (const m of mine) counts[m.label]++;
    const avgLoss = mine.length ? mine.reduce((s, m) => s + m.expectedLoss, 0) / mine.length : 0;
    return {
      accuracy: acc[color],
      counts,
      gameRating: estimateGameRating(acc[color], avgLoss, rating[color], cfg),
      moveCount: game.moves.filter((m) => m.color === color).length,
    };
  };

  const prefix: PositionEval[] = [];
  for (const p of positions.slice(0, game.fens.length)) {
    if (!p) break;
    prefix.push(p);
  }
  const total = game.moves.length;
  return {
    gameId: opts.gameId,
    moves,
    positions: prefix,
    white: summary('white'),
    black: summary('black'),
    progress: total === 0 ? 1 : moves.length / total,
    complete: moves.length === total,
    scoringVersion: SCORING_VERSION,
  };
}

/** Re-exported for callers that need the raw numbers of one move (pass 2, explanations). */
export { moveFacts };
