/**
 * Two-pass analysis of a whole game on an {@link EnginePool}.
 *
 * Every position in `game.fens` is evaluated once per pass: the evaluation after move N
 * is the evaluation before move N+1. Terminal positions never reach the engine.
 */
import { Chess } from 'chess.js';
import type { ParsedGame, PositionEval } from '../shared/types';
import { abortError, isAbortError, type EnginePool, type SearchResult } from './pool';

export interface AnalyseGameOptions {
  game: ParsedGame;
  pool: EnginePool;
  pass1Nodes?: number; // default 100_000
  pass2Nodes?: number; // default 1_500_000
  multipv?: number; // default 2
  /** Called after pass 1 (and may be called again); returns indices into game.fens to re-search deeply. Supplied by the scoring module. */
  selectPass2?: (positions: PositionEval[]) => number[];
  onUpdate?: (positions: (PositionEval | undefined)[], progress: { pass: 1 | 2; done: number; total: number }) => void;
  signal?: AbortSignal;
}

/** Minimum time between two throttled `onUpdate` calls. */
const UPDATE_INTERVAL_MS = 100;

type Terminal = Pick<PositionEval, 'terminal' | 'score'>;

/** Checkmate, stalemate and draws that are visible on the board (or in `finalState` for the last position). */
export function terminalState(fen: string, finalState?: ParsedGame['finalState']): Terminal | null {
  const board = new Chess(fen);
  if (board.isCheckmate()) return { terminal: 'checkmate', score: { kind: 'mate', value: 0 } };
  if (board.isStalemate()) return { terminal: 'stalemate', score: { kind: 'cp', value: 0 } };
  if (board.isInsufficientMaterial() || finalState === 'threefold' || finalState === 'fifty-move' || finalState === 'insufficient') {
    return { terminal: 'draw', score: { kind: 'cp', value: 0 } };
  }
  return null;
}

function toEval(fen: string, r: SearchResult, pass: 1 | 2): PositionEval {
  const first = r.lines[0];
  return {
    fen,
    lines: r.lines,
    score: first ? first.score : { kind: 'cp', value: 0 },
    nodes: r.nodes,
    depth: first?.depth ?? r.depth,
    pass,
  };
}

export function analyseGame(opts: AnalyseGameOptions): Promise<PositionEval[]> {
  const { game, pool, selectPass2, onUpdate } = opts;
  const pass1Nodes = opts.pass1Nodes ?? 100_000;
  const pass2Nodes = opts.pass2Nodes ?? 1_500_000;
  const multipv = opts.multipv ?? 2;
  const fens = game.fens;
  const last = fens.length - 1;

  // One controller for all of this game's pool work, linked to the caller's signal.
  const ctrl = new AbortController();
  const signal = ctrl.signal;
  if (opts.signal?.aborted) return Promise.reject(abortError());

  const positions: (PositionEval | undefined)[] = new Array<PositionEval | undefined>(fens.length).fill(undefined);
  const legal: number[] = [];
  const terminals: (Terminal | null)[] = fens.map((fen, i) => {
    const t = terminalState(fen, i === last ? game.finalState : undefined);
    legal[i] = t ? 0 : new Chess(fen).moves().length;
    return t;
  });

  // Throttled progress updates: at most one per UPDATE_INTERVAL_MS, plus a final one per pass.
  let progress = { pass: 1 as 1 | 2, done: 0, total: fens.length };
  let lastUpdate = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const emit = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    lastUpdate = Date.now();
    if (!signal.aborted) onUpdate?.(positions.slice(), { ...progress });
  };
  const update = (force = false) => {
    if (!onUpdate) return;
    const wait = UPDATE_INTERVAL_MS - (Date.now() - lastUpdate);
    if (force || wait <= 0) emit();
    else if (!timer) timer = setTimeout(emit, wait);
  };

  const search = (i: number, nodes: number, priority: 'pass1' | 'pass2') =>
    pool.search({ fen: fens[i]!, nodes, multipv: Math.max(1, Math.min(multipv, legal[i] ?? multipv)) }, { priority, signal });

  const run = async (): Promise<PositionEval[]> => {
    // Pass 1: every position, ascending ply; all requests are queued at once.
    const pass1 = fens.map(async (fen, i) => {
      const t = terminals[i];
      if (t) positions[i] = { fen, lines: [], nodes: 0, depth: 0, pass: 1, ...t };
      else positions[i] = toEval(fen, await search(i, pass1Nodes, 'pass1'), 1);
      progress.done++;
      update();
    });
    await Promise.all(pass1);
    update(true);

    // Pass 2: deep re-search of the positions the scoring module selects.
    if (selectPass2) {
      const deep = new Set<number>();
      progress = { pass: 2, done: 0, total: 0 };
      for (let round = 0; round < 2; round++) {
        const picked = [...new Set(selectPass2(positions as PositionEval[]))].filter(
          (i) => Number.isInteger(i) && i >= 0 && i <= last && !terminals[i] && !deep.has(i),
        );
        if (picked.length === 0) break;
        picked.forEach((i) => deep.add(i));
        progress.total += picked.length;
        update(true);
        await Promise.all(
          picked.map(async (i) => {
            try {
              positions[i] = toEval(fens[i]!, await search(i, pass2Nodes, 'pass2'), 2);
            } catch (e) {
              // A cancelled or failed deep search keeps the pass-1 result.
              if (signal.aborted) throw e;
            }
            progress.done++;
            update();
          }),
        );
        update(true);
      }
    }
    return positions as PositionEval[];
  };

  return new Promise<PositionEval[]>((resolve, reject) => {
    const onAbort = () => {
      ctrl.abort();
      if (timer) clearTimeout(timer);
      reject(abortError());
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    run().then(
      (r) => {
        opts.signal?.removeEventListener('abort', onAbort);
        resolve(r);
      },
      (e: unknown) => {
        opts.signal?.removeEventListener('abort', onAbort);
        const err = signal.aborted && !isAbortError(e) ? abortError() : e;
        ctrl.abort(); // stop the rest of this game's searches
        if (timer) clearTimeout(timer);
        reject(err);
      },
    );
  });
}
