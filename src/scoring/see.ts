/**
 * Static exchange evaluation with chess.js legal moves (pins and checks are
 * respected because only legal captures are considered), and the sacrifice
 * test used for Brilliant.
 */
import { Chess, type Move, type Square } from 'chess.js';
import { SCORING_CONFIG, type ScoringConfig } from './config';

export const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** Legal captures onto `sq` (not en passant: the captured pawn is not on `sq`). */
function capturesOn(chess: Chess, sq: string): Move[] {
  return chess.moves({ verbose: true }).filter((m) => m.to === sq && m.captured !== undefined && !m.isEnPassant());
}

function cheapest(moves: Move[]): Move | undefined {
  let best: Move | undefined;
  for (const m of moves) {
    const v = PIECE_VALUE[m.piece] ?? 0;
    // Among equal attackers prefer promoting to a queen (most gain).
    if (!best || v < (PIECE_VALUE[best.piece] ?? 0) || (v === (PIECE_VALUE[best.piece] ?? 0) && m.promotion === 'q')) best = m;
  }
  return best;
}

function seeRec(chess: Chess, sq: string, depth: number): number {
  if (depth > 32) return 0;
  const target = chess.get(sq as Square);
  if (!target) return 0;
  const m = cheapest(capturesOn(chess, sq));
  if (!m) return 0;
  const promo = m.promotion ? (PIECE_VALUE[m.promotion] ?? 0) - 1 : 0;
  chess.move(m);
  const gain = (PIECE_VALUE[target.type] ?? 0) + promo - seeRec(chess, sq, depth + 1);
  chess.undo();
  return Math.max(0, gain);
}

/**
 * Material (pawn units) the side to move in `fen` wins by starting a capture
 * sequence on `square`, with both sides free to stop. 0 when nothing is won.
 */
export function see(fen: string, square: string): number {
  return seeRec(new Chess(fen), square, 0);
}

export interface SacrificeInfo {
  /** Net material the mover gives up if the opponent takes the best target (pawn units, ≥ 0 means a loss). */
  netLoss: number;
  /** Square of the piece the opponent can win, if any. */
  square?: string;
  isSacrifice: boolean;
}

/**
 * Does the move `uci` played in `fenBefore` sacrifice material?
 * After the move, the opponent's best static exchange against any of the
 * mover's pieces (worth at least `minPieceValue`) is compared with what the
 * move itself captured. A defended trade nets 0; a recapture nets ≥ 0;
 * leaving a piece en prise or capturing into a losing exchange is a sacrifice.
 */
export function sacrificeInfo(fenBefore: string, uci: string, cfg: ScoringConfig = SCORING_CONFIG): SacrificeInfo {
  // Depends only on the position and config, never on engine results: compute once per move.
  const key = `${fenBefore}|${uci}|${cfg.brilliant.minPieceValue}|${cfg.brilliant.minSacrifice}`;
  const hit = sacrificeCache.get(key);
  if (hit) return hit;
  const info = computeSacrificeInfo(fenBefore, uci, cfg);
  if (sacrificeCache.size > 4000) sacrificeCache.clear();
  sacrificeCache.set(key, info);
  return info;
}

const sacrificeCache = new Map<string, SacrificeInfo>();

function computeSacrificeInfo(fenBefore: string, uci: string, cfg: ScoringConfig): SacrificeInfo {
  const chess = new Chess(fenBefore);
  const mover = chess.turn();
  let played;
  try {
    played = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 ? { promotion: uci[4] } : {}) });
  } catch {
    return { netLoss: 0, isSacrifice: false };
  }
  const captured = played.captured ? (PIECE_VALUE[played.captured] ?? 0) : 0;
  const promo = played.promotion ? (PIECE_VALUE[played.promotion] ?? 0) - 1 : 0;
  if (chess.isGameOver()) return { netLoss: -captured, isSacrifice: false };

  let bestGain = 0;
  let bestSquare: string | undefined;
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.color !== mover || (PIECE_VALUE[p.type] ?? 0) < cfg.brilliant.minPieceValue || p.type === 'k') continue;
      const g = seeRec(chess, p.square, 0);
      if (g > bestGain) {
        bestGain = g;
        bestSquare = p.square;
      }
    }
  }
  const netLoss = bestGain - captured - promo;
  return { netLoss, ...(bestSquare ? { square: bestSquare } : {}), isSacrifice: netLoss >= cfg.brilliant.minSacrifice };
}
