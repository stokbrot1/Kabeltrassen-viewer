/**
 * Thin promise-based wrapper around one Stockfish web worker.
 * Stage 2 builds the worker pool and the two passes on top of this.
 */
import type { EngineLine, Score } from '../shared/types';
import { parseBestMove, parseInfo, sideToMove, toWhitePerspective, type InfoLine } from './uci';

export const ENGINE_URL = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`;

export interface SearchOptions {
  nodes: number;
  multipv: number;
}

export interface SearchResult {
  lines: EngineLine[];
  bestmove: string | null;
  depth: number;
  nodes: number;
  /** Engine-reported search time in ms (falls back to wall time). */
  timeMs: number;
  nps: number;
}

type Listener = (line: string) => void;

export class StockfishEngine {
  private worker: Worker;
  private listeners = new Set<Listener>();
  private ready: Promise<void>;
  private busy = false;

  constructor(url: string = ENGINE_URL) {
    this.worker = new Worker(url);
    this.worker.onmessage = (ev: MessageEvent) => {
      const text = typeof ev.data === 'string' ? ev.data : String(ev.data);
      for (const l of text.split('\n')) if (l) for (const fn of this.listeners) fn(l);
    };
    this.ready = new Promise<void>((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message || 'engine failed to load'));
      this.waitFor('uciok')
        .then(() => {
          this.send('isready');
          return this.waitFor('readyok');
        })
        .then(() => resolve(), reject);
      this.send('uci');
    });
  }

  /** Resolves once the engine has loaded and answered `readyok`. */
  init(): Promise<void> {
    return this.ready;
  }

  send(cmd: string): void {
    this.worker.postMessage(cmd);
  }

  private waitFor(prefix: string): Promise<string> {
    return new Promise((resolve) => {
      const fn: Listener = (l) => {
        if (l.startsWith(prefix)) {
          this.listeners.delete(fn);
          resolve(l);
        }
      };
      this.listeners.add(fn);
    });
  }

  /** Searches one position, limited by nodes so results repeat across devices. */
  async analyse(fen: string, opts: SearchOptions): Promise<SearchResult> {
    await this.ready;
    if (this.busy) throw new Error('engine busy');
    this.busy = true;
    const latest = new Map<number, InfoLine>();
    const onLine: Listener = (l) => {
      const info = parseInfo(l);
      if (info && !info.bound && info.pv.length > 0) latest.set(info.multipv, info);
    };
    this.listeners.add(onLine);
    const t0 = performance.now();
    try {
      this.send(`setoption name MultiPV value ${opts.multipv}`);
      this.send('isready');
      await this.waitFor('readyok');
      this.send(`position fen ${fen}`);
      this.send(`go nodes ${opts.nodes}`);
      const bm = parseBestMove(await this.waitFor('bestmove'));
      const wall = performance.now() - t0;
      const toMove = sideToMove(fen);
      const infos = [...latest.values()].sort((a, b) => a.multipv - b.multipv);
      const lines: EngineLine[] = infos.map((i) => ({
        rank: i.multipv,
        score: toWhitePerspective(i.score as Score, toMove),
        pv: i.pv,
        depth: i.depth,
      }));
      const first = infos[0];
      return {
        lines,
        bestmove: bm?.best ?? null,
        depth: first?.depth ?? 0,
        nodes: first?.nodes ?? 0,
        timeMs: first?.timeMs ?? Math.round(wall),
        nps: first?.nps ?? 0,
      };
    } finally {
      this.listeners.delete(onLine);
      this.busy = false;
    }
  }

  /** Stops the current search; its promise resolves with partial results. */
  stop(): void {
    this.send('stop');
  }

  terminate(): void {
    this.worker.terminate();
    this.listeners.clear();
  }
}
