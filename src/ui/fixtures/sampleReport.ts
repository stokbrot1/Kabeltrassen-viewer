/**
 * Sample report for building the Summary screen before the real engine and
 * scoring are wired in. For the reference game it uses chess.com's real
 * numbers for the rows chess.com showed, and plausible labels for the rows it
 * did not expand, so each side's counts add up to its moves (26 / 25).
 * For any other game the same label pattern is repeated, so totals still add up.
 * Interface fixture only: never used for real analysis.
 */
import { REFERENCE_CHESSCOM, REFERENCE_PGN } from '../../shared/fixtures/referenceGame';
import { parsePgn } from '../../game/pgn';
import { LABELS } from '../../shared/types';
import type { GameReport, Label, LabelCounts, MoveAnalysis, ParsedGame, PlayerSummary, PositionEval } from '../../shared/types';

/** One label per White move of the reference game (26). */
export const SAMPLE_WHITE_LABELS: readonly Label[] = [
  'book', 'book', 'book', 'excellent', 'best', 'good', 'best', 'inaccuracy', 'excellent', 'mistake',
  'best', 'inaccuracy', 'best', 'best', 'excellent', 'great', 'good', 'best', 'best', 'brilliant',
  'best', 'excellent', 'great', 'excellent', 'best', 'best',
];

/** One label per Black move of the reference game (25). */
export const SAMPLE_BLACK_LABELS: readonly Label[] = [
  'book', 'book', 'book', 'excellent', 'best', 'good', 'best', 'inaccuracy', 'good', 'excellent',
  'best', 'best', 'mistake', 'mistake', 'inaccuracy', 'best', 'excellent', 'blunder', 'good', 'best',
  'best', 'excellent', 'mistake', 'best', 'good',
];

const LOSS: Record<Label, number> = {
  brilliant: 0, great: 0, best: 0, book: 0, forced: 0,
  excellent: 0.01, good: 0.035, inaccuracy: 0.075, mistake: 0.14, miss: 0.18, blunder: 0.32,
};
const MOVE_ACCURACY: Record<Label, number> = {
  brilliant: 100, great: 100, best: 100, book: 100, forced: 100,
  excellent: 93, good: 82, inaccuracy: 64, mistake: 46, miss: 38, blunder: 18,
};

export function emptyCounts(): LabelCounts {
  return Object.fromEntries(LABELS.map((l) => [l, 0])) as LabelCounts;
}

export function countLabels(moves: readonly MoveAnalysis[], color: 'white' | 'black'): LabelCounts {
  const c = emptyCounts();
  for (const m of moves) if (m.color === color) c[m.label] += 1;
  return c;
}

function labelFor(game: ParsedGame, ply: number): Label {
  const move = game.moves[ply];
  if (move && move.legalMoves === 1) return 'forced';
  const list = ply % 2 === 0 ? SAMPLE_WHITE_LABELS : SAMPLE_BLACK_LABELS;
  return list[Math.floor(ply / 2) % list.length] ?? 'best';
}

function toCp(expected: number): number {
  // Inverse of a logistic win-chance curve; good enough for a fixture.
  const e = Math.min(0.995, Math.max(0.005, expected));
  return Math.round(Math.log(e / (1 - e)) / 0.00736);
}

function summaryFrom(moves: readonly MoveAnalysis[], color: 'white' | 'black', rating: number | undefined): PlayerSummary {
  const own = moves.filter((m) => m.color === color);
  const accuracy = own.length ? Math.round((own.reduce((s, m) => s + m.accuracy, 0) / own.length) * 10) / 10 : 0;
  const base = rating ?? 1200;
  return {
    accuracy,
    counts: countLabels(own, color),
    gameRating: Math.max(100, Math.round((base + (accuracy - 70) * 30) / 50) * 50),
    moveCount: own.length,
  };
}

function isReferenceGame(game: ParsedGame, reference: ParsedGame | null): boolean {
  return !!reference && reference.moves.length === game.moves.length && reference.moves.every((m, i) => m.san === game.moves[i]?.san);
}

const REFERENCE = (() => {
  const r = parsePgn(REFERENCE_PGN);
  return r.ok ? r.game : null;
})();

/** A complete sample report for any parsed game. */
export function buildSampleReport(game: ParsedGame): GameReport {
  let expectedWhite = 0.5;
  const moves: MoveAnalysis[] = game.moves.map((m) => {
    const label = labelFor(game, m.ply);
    const before = m.color === 'white' ? expectedWhite : 1 - expectedWhite;
    const after = Math.max(0.01, before - LOSS[label] + (label === 'best' || label === 'brilliant' || label === 'great' ? 0.015 : 0));
    expectedWhite = m.color === 'white' ? after : 1 - after;
    return {
      ply: m.ply,
      color: m.color,
      san: m.san,
      uci: m.uci,
      fenBefore: m.fenBefore,
      fenAfter: m.fenAfter,
      expectedBefore: before,
      expectedAfter: after,
      expectedLoss: Math.max(0, before - after),
      accuracy: MOVE_ACCURACY[label],
      label,
      bestUci: m.uci,
      bestSan: m.san,
      ...(label === 'book' ? { openingName: 'Queen’s Pawn Opening' } : {}),
    };
  });

  const positions: PositionEval[] = game.fens.map((fen, i) => {
    const expWhite = i === 0 ? 0.5 : (() => {
      const mv = moves[i - 1]!;
      return mv.color === 'white' ? mv.expectedAfter : 1 - mv.expectedAfter;
    })();
    const last = i === game.fens.length - 1;
    const terminal = last && game.finalState === 'checkmate' ? 'checkmate' : last && game.finalState === 'stalemate' ? 'stalemate' : undefined;
    const score = terminal === 'checkmate' ? { kind: 'mate' as const, value: 0 } : { kind: 'cp' as const, value: toCp(expWhite) };
    return { fen, lines: [], score, nodes: terminal ? 0 : 100_000, depth: terminal ? 0 : 14, pass: 1, ...(terminal ? { terminal } : {}) };
  });

  let white = summaryFrom(moves, 'white', game.white.rating);
  let black = summaryFrom(moves, 'black', game.black.rating);
  if (isReferenceGame(game, REFERENCE)) {
    white = { ...white, accuracy: REFERENCE_CHESSCOM.white.accuracy, gameRating: REFERENCE_CHESSCOM.white.gameRating };
    black = { ...black, accuracy: REFERENCE_CHESSCOM.black.accuracy, gameRating: REFERENCE_CHESSCOM.black.gameRating };
  }

  return { gameId: 'sample', moves, positions, white, black, progress: 1, complete: true, scoringVersion: 0 };
}

/**
 * The same report as it would look after only the first `plies` moves were
 * analysed: counts cover the analysed moves, accuracy is provisional.
 */
export function partialSampleReport(full: GameReport, plies: number): GameReport {
  if (plies >= full.moves.length) return full;
  const moves = full.moves.slice(0, plies);
  const part = (color: 'white' | 'black', s: PlayerSummary): PlayerSummary => {
    const own = moves.filter((m) => m.color === color);
    return {
      accuracy: own.length ? Math.round((own.reduce((a, m) => a + m.accuracy, 0) / own.length) * 10) / 10 : 0,
      counts: countLabels(own, color),
      gameRating: s.gameRating,
      moveCount: s.moveCount,
    };
  };
  return {
    ...full,
    moves,
    positions: full.positions.slice(0, plies + 1),
    white: part('white', full.white),
    black: part('black', full.black),
    progress: full.moves.length ? plies / full.moves.length : 1,
    complete: false,
  };
}

/** The reference game's sample report (parsed once). */
export const SAMPLE_REPORT: GameReport | null = REFERENCE ? buildSampleReport(REFERENCE) : null;
