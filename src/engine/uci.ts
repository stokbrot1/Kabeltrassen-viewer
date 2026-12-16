/**
 * Pure helpers for the UCI protocol. No DOM, no workers: fully unit-tested.
 *
 * Perspective rule: Stockfish reports scores from the side to move.
 * {@link toWhitePerspective} is the ONLY place where that is converted.
 */
import type { Color, Score, WhiteScore } from '../shared/types';

export interface InfoLine {
  depth: number;
  seldepth?: number;
  multipv: number;
  /** Raw score from the side to move. */
  score: Score;
  /** Score is only a bound, not exact. */
  bound?: 'lower' | 'upper';
  nodes?: number;
  nps?: number;
  timeMs?: number;
  pv: string[];
}

/** Parses an `info ... score ... pv ...` line. Returns null for other lines (e.g. `info string`, `currmove`). */
export function parseInfo(line: string): InfoLine | null {
  if (!line.startsWith('info ')) return null;
  const t = line.trim().split(/\s+/);
  let depth: number | undefined;
  let seldepth: number | undefined;
  let multipv = 1;
  let score: Score | undefined;
  let bound: InfoLine['bound'];
  let nodes: number | undefined;
  let nps: number | undefined;
  let timeMs: number | undefined;
  let pv: string[] = [];
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    const next = t[i + 1];
    switch (k) {
      case 'depth': depth = Number(next); i++; break;
      case 'seldepth': seldepth = Number(next); i++; break;
      case 'multipv': multipv = Number(next); i++; break;
      case 'nodes': nodes = Number(next); i++; break;
      case 'nps': nps = Number(next); i++; break;
      case 'time': timeMs = Number(next); i++; break;
      case 'score': {
        const kind = t[i + 1];
        const v = Number(t[i + 2]);
        if ((kind === 'cp' || kind === 'mate') && Number.isFinite(v)) score = { kind, value: v };
        i += 2;
        if (t[i + 1] === 'lowerbound') { bound = 'lower'; i++; }
        else if (t[i + 1] === 'upperbound') { bound = 'upper'; i++; }
        break;
      }
      case 'pv': pv = t.slice(i + 1); i = t.length; break;
      case 'string': return null;
      default: break;
    }
  }
  if (depth === undefined || score === undefined) return null;
  const out: InfoLine = { depth, multipv, score, pv };
  if (seldepth !== undefined) out.seldepth = seldepth;
  if (bound) out.bound = bound;
  if (nodes !== undefined) out.nodes = nodes;
  if (nps !== undefined) out.nps = nps;
  if (timeMs !== undefined) out.timeMs = timeMs;
  return out;
}

/** Parses `bestmove e2e4 ponder e7e5`. `(none)` means no legal move. */
export function parseBestMove(line: string): { best: string | null; ponder?: string } | null {
  const m = /^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/.exec(line.trim());
  if (!m) return null;
  const best = m[1] === '(none)' ? null : (m[1] ?? null);
  return m[2] ? { best, ponder: m[2] } : { best };
}

/** Side to move from a FEN. */
export function sideToMove(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/**
 * THE single conversion point from side-to-move scores to White's perspective.
 * Only the sign changes when Black is to move; the kind (cp or mate) is kept.
 * Terminal positions (checkmate, stalemate) never reach the engine: the app
 * detects them with chess.js and scores them itself.
 */
export function toWhitePerspective(score: Score, toMove: Color): WhiteScore {
  if (toMove === 'white') return { ...score };
  return { kind: score.kind, value: score.value === 0 ? 0 : -score.value };
}

/** Score as a pawn string for display, White's perspective: "+1.3", "-0.4", "M3", "-M2". */
export function formatScore(s: WhiteScore): string {
  if (s.kind === 'mate') return s.value >= 0 ? `M${Math.abs(s.value)}` : `-M${Math.abs(s.value)}`;
  const p = s.value / 100;
  return `${p > 0 ? '+' : ''}${p.toFixed(1)}`;
}
