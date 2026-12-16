/**
 * The app's single engine pool, plus single-position analysis for the Review screen
 * (retry, free exploration, "Go deeper"). Single-position work runs at "now" priority, so it
 * goes ahead of the game analysis and briefly pauses one of its searches.
 */
import { Chess } from 'chess.js';
import { terminalState } from '../engine/analyseGame';
import { createBrowserEngine } from '../engine/browserEngine';
import { browserPoolSize, EnginePool } from '../engine/pool';
import type { PositionEval } from '../shared/types';

/** Node budgets used by the app. */
export const BUDGET = {
  /** Live evaluation while exploring or retrying. */
  explore: 150_000,
  /** "Go deeper" on one position. */
  deep: 8_000_000,
} as const;

let pool: EnginePool | null = null;

export function getPool(): EnginePool {
  pool ??= new EnginePool(() => createBrowserEngine(), browserPoolSize());
  return pool;
}

/**
 * Evaluates one position. Terminal positions are answered without the engine.
 * Rejects with an AbortError when `signal` aborts.
 */
export async function analysePosition(fen: string, nodes: number, signal?: AbortSignal, multipv = 2): Promise<PositionEval> {
  const t = terminalState(fen);
  if (t) return { fen, lines: [], score: t.score, ...(t.terminal ? { terminal: t.terminal } : {}), nodes: 0, depth: 0, pass: 3 };
  const legal = new Chess(fen).moves().length;
  const r = await getPool().search({ fen, nodes, multipv: Math.min(multipv, legal) }, { priority: 'now', ...(signal ? { signal } : {}) });
  const first = r.lines[0];
  return { fen, lines: r.lines, score: first ? first.score : { kind: 'cp', value: 0 }, nodes: r.nodes, depth: first?.depth ?? r.depth, pass: 3 };
}
