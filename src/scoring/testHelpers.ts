/** Hand-made PositionEval fixtures for scoring unit tests (no engine). */
import { Chess } from 'chess.js';
import { parsePgn } from '../game/pgn';
import type { ParsedGame, PositionEval, WhiteScore } from '../shared/types';

export type LineSpec = [uci: string, score: number | `M${number}` | `-M${number}`];

function toScore(s: LineSpec[1]): WhiteScore {
  if (typeof s === 'number') return { kind: 'cp', value: s };
  return { kind: 'mate', value: s.startsWith('-') ? -Number(s.slice(2)) : Number(s.slice(1)) };
}

/** A position with MultiPV lines (White-perspective scores). Terminal positions are detected. */
export function ev(fen: string, lines: LineSpec[]): PositionEval {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { fen, lines: [], score: { kind: 'mate', value: 0 }, terminal: 'checkmate', nodes: 0, depth: 0, pass: 1 };
  if (c.isStalemate()) return { fen, lines: [], score: { kind: 'cp', value: 0 }, terminal: 'stalemate', nodes: 0, depth: 0, pass: 1 };
  const ls = lines.map(([uci, s], i) => ({ rank: i + 1, score: toScore(s), pv: [uci], depth: 20 }));
  return { fen, lines: ls, score: ls[0]?.score ?? { kind: 'cp', value: 0 }, nodes: 100_000, depth: 20, pass: 1 };
}

export function game(pgn: string): ParsedGame {
  const r = parsePgn(pgn);
  if (!r.ok) throw new Error(`bad test PGN: ${r.reason}`);
  return r.game;
}

/** Any legal move in `fen` other than `except` (for second lines). */
export function otherMove(fen: string, except: string): string {
  const m = new Chess(fen).moves({ verbose: true }).find((x) => x.from + x.to + (x.promotion ?? '') !== except);
  return m ? m.from + m.to + (m.promotion ?? '') : except;
}

/**
 * Evaluations for every position of a game: the played move is the engine's
 * first choice, with White-perspective score `scores[i]` for position i
 * (default 0), and some other move 30 cp worse for the side to move as line 2.
 */
export function evalsFor(g: ParsedGame, scores: number[] = []): PositionEval[] {
  return g.fens.map((fen, i) => {
    const s = scores[i] ?? 0;
    const played = g.moves[i]?.uci;
    if (!played) return ev(fen, [[otherMove(fen, ''), s]]);
    const worse = fen.split(' ')[1] === 'w' ? s - 30 : s + 30;
    return ev(fen, [[played, s], [otherMove(fen, played), worse]]);
  });
}

/** Centipawns (for the mover) that give `expected` points on a curve with steepness k. */
export function cpForExpected(expected: number, k: number): number {
  return -Math.log(1 / expected - 1) / k;
}
