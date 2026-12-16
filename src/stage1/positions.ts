import { Chess } from 'chess.js';
import { REFERENCE_PGN } from '../shared/fixtures/referenceGame';

/** FENs of every position in the reference game: index i = before ply i. */
export function referencePositions(): string[] {
  const c = new Chess();
  c.loadPgn(REFERENCE_PGN);
  const moves = c.history();
  const g = new Chess();
  const out = [g.fen()];
  for (const m of moves) { g.move(m); out.push(g.fen()); }
  return out;
}

/** n positions spread evenly over the game, skipping the final checkmate. */
export function spreadPositions(n: number): string[] {
  const all = referencePositions().slice(0, -1);
  return Array.from({ length: n }, (_, i) => all[Math.round(((i + 0.5) * all.length) / n)] ?? all[0]!);
}

/** Workers the app will use on this device (spec: min(4, cores - 1), at least 1; 1 or 2 on phones). */
export function plannedWorkers(cores: number, isPhone: boolean): number {
  const n = Math.max(1, Math.min(4, cores - 1));
  return isPhone ? Math.min(2, n) : n;
}
