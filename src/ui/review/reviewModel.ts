/**
 * Pure helpers for the Review screen: score text, win% for the bar and graph,
 * key moments, clocks and engine lines in SAN. No React here.
 */
import { Chess } from 'chess.js';
import type { Color, GameReport, Label, MoveAnalysis, ParsedGame, PositionEval } from '../../shared/types';
import { expectedForSide, sideToMoveOf } from '../../scoring/winChance';

/** Labels that "Next key moment" stops at. */
export const KEY_LABELS: ReadonlySet<Label> = new Set<Label>(['brilliant', 'great', 'mistake', 'miss', 'blunder']);
/** Labels that get a mark on the eval graph. */
export const GRAPH_MARK_LABELS: ReadonlySet<Label> = KEY_LABELS;
/** Labels that offer "Retry". */
export const RETRY_LABELS: ReadonlySet<Label> = new Set<Label>(['inaccuracy', 'mistake', 'miss', 'blunder']);
/** Labels for which the played move counts as the engine's choice (no best-move arrow). */
export const GOOD_AS_BEST: ReadonlySet<Label> = new Set<Label>(['brilliant', 'great', 'best', 'book', 'forced']);

/** The moves of a report indexed by ply (holes for moves not analysed yet). */
export function movesByPly(report: GameReport | null, total: number): (MoveAnalysis | undefined)[] {
  const out: (MoveAnalysis | undefined)[] = new Array(total).fill(undefined);
  if (!report) return out;
  for (const m of report.moves) if (m.ply >= 0 && m.ply < total) out[m.ply] = m;
  return out;
}

/** Text for a White-perspective evaluation: "+1.3", "−0.4", "0.0", "M3", "1-0", "½-½". */
export function formatEval(pos: PositionEval | undefined): string {
  if (!pos) return '';
  if (pos.terminal === 'checkmate') return sideToMoveOf(pos.fen) === 'white' ? '0-1' : '1-0';
  if (pos.terminal === 'stalemate' || pos.terminal === 'draw') return '½-½';
  const s = pos.score;
  if (s.kind === 'mate') return `${s.value < 0 ? '−' : ''}M${Math.abs(s.value)}`;
  const p = s.value / 100;
  if (Math.abs(p) < 0.05) return '0.0';
  return `${p > 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}`;
}

/** Which side the evaluation favours (for colouring the chip), or null when level. */
export function evalLeader(pos: PositionEval | undefined): Color | null {
  if (!pos) return null;
  const w = whiteWinPercent(pos, 1200);
  if (w > 52) return 'white';
  if (w < 48) return 'black';
  return null;
}

/** White's win chance 0..100 in an evaluated position (terminal positions exact). */
export function whiteWinPercent(pos: PositionEval, rating: number): number {
  if (pos.score.kind === 'mate' && pos.score.value !== 0 && !pos.terminal) return pos.score.value > 0 ? 100 : 0;
  return 100 * expectedForSide(pos, 'white', rating);
}

/** A rating for display curves: the players' average, or a neutral default. */
export function displayRating(game: ParsedGame): number {
  const w = game.white.rating ?? 1200;
  const b = game.black.rating ?? 1200;
  return (w + b) / 2;
}

/** White win% per position (index = position index, i.e. ply + 1); null where not evaluated yet. */
export function winSeries(game: ParsedGame, report: GameReport | null): (number | null)[] {
  const rating = displayRating(game);
  return game.fens.map((_, i) => {
    const p = report?.positions[i];
    return p ? whiteWinPercent(p, rating) : null;
  });
}

/** The next ply after `ply` whose move is a key moment; wraps to the first one; null if none. */
export function nextKeyMoment(moves: readonly (MoveAnalysis | undefined)[], ply: number): number | null {
  let first: number | null = null;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (!m || !KEY_LABELS.has(m.label)) continue;
    if (first === null) first = i;
    if (i > ply) return i;
  }
  return first;
}

/** First ply of `color` with `label`, or null. */
export function firstPlyWith(report: GameReport | null, label: Label, color: Color): number | null {
  if (!report) return null;
  let best: number | null = null;
  for (const m of report.moves) if (m.label === label && m.color === color && (best === null || m.ply < best)) best = m.ply;
  return best;
}

/** Base time in seconds from a TimeControl header like "600" or "180+2". */
export function baseTime(timeControl: string | undefined): number | undefined {
  if (!timeControl) return undefined;
  const m = /^(\d+)(?:\+\d+)?$/.exec(timeControl.trim());
  return m ? Number(m[1]) : undefined;
}

/** True when the game has clock data. */
export function hasClocks(game: ParsedGame): boolean {
  return game.moves.some((m) => m.clockSeconds !== undefined);
}

/** Remaining time of `color` after ply `ply` (−1 = start), or undefined when unknown. */
export function clockAt(game: ParsedGame, color: Color, ply: number): number | undefined {
  for (let i = Math.min(ply, game.moves.length - 1); i >= 0; i--) {
    const m = game.moves[i];
    if (m && m.color === color && m.clockSeconds !== undefined) return m.clockSeconds;
  }
  return baseTime(game.headers['TimeControl']);
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 10) return `0:0${s.toFixed(1)}`;
  const whole = Math.floor(s);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const sec = String(whole % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** An engine line (UCI) as SAN, at most `max` plies; stops at the first move that is not legal. */
export function pvToSan(fen: string, pv: readonly string[], max = 6): string[] {
  const out: string[] = [];
  let board: Chess;
  try {
    board = new Chess(fen);
  } catch {
    return out;
  }
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 ? { promotion: uci[4] } : {}) }).san);
    } catch {
      break;
    }
  }
  return out;
}

/** SAN with move numbers for a line starting in `fen`: "12. Nf3 e5 13. d4" or "12… e5 13. d4". */
export function numberedLine(fen: string, san: readonly string[]): string {
  const parts = fen.split(' ');
  let moveNo = Number(parts[5] ?? '1') || 1;
  let white = parts[1] !== 'b';
  const out: string[] = [];
  san.forEach((s, i) => {
    if (white) out.push(`${moveNo}. ${s}`);
    else out.push(i === 0 ? `${moveNo}… ${s}` : s);
    if (!white) moveNo++;
    white = !white;
  });
  return out.join(' ');
}

/** Parses "review" / "review=12" (the hash without '#'); null when it is not a review route. */
export function parseReviewRoute(route: string): { ply: number | null } | null {
  const m = /^review(?:=(-?\d+))?$/.exec(route);
  if (!m) return null;
  return { ply: m[1] !== undefined ? Number(m[1]) : null };
}
