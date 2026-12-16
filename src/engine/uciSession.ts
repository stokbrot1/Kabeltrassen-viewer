/**
 * Transport-agnostic UCI session implementing {@link AnalysisEngine}.
 * The browser worker and the Node engine both plug into this.
 */
import type { AnalysisEngine, EngineLine, SearchRequest } from '../shared/types';
import { parseBestMove, parseInfo, sideToMove, toWhitePerspective, type InfoLine } from './uci';

export interface UciTransport {
  send(cmd: string): void;
  /** Registers the single line handler. */
  onLine(fn: (line: string) => void): void;
  close(): void;
  /** Optional: registers a handler for fatal transport errors (e.g. the worker failed to load). */
  onError?(fn: (e: Error) => void): void;
}

function abortError(): Error {
  const e = new Error('aborted');
  e.name = 'AbortError';
  return e;
}

export class UciSession implements AnalysisEngine {
  private waiters: Array<{ prefix: string; resolve: (l: string) => void; reject: (e: Error) => void }> = [];
  private failure: Error | null = null;
  private infoSink: ((i: InfoLine) => void) | null = null;
  private ready: Promise<void>;
  private chain: Promise<unknown> = Promise.resolve();
  private disposed = false;

  constructor(private transport: UciTransport, options: Record<string, string | number> = {}) {
    transport.onLine((raw) => {
      for (const line of raw.split('\n')) {
        if (!line) continue;
        if (this.infoSink && line.startsWith('info ')) {
          const i = parseInfo(line);
          if (i) this.infoSink(i);
        }
        const idx = this.waiters.findIndex((w) => line.startsWith(w.prefix));
        if (idx >= 0) this.waiters.splice(idx, 1)[0]!.resolve(line);
      }
    });
    transport.onError?.((e) => this.fail(e));
    this.ready = (async () => {
      const ok = this.waitFor('uciok');
      this.transport.send('uci');
      await ok;
      for (const [k, v] of Object.entries(options)) this.transport.send(`setoption name ${k} value ${v}`);
      await this.isReady();
    })();
    // Avoid an unhandled rejection when the engine fails before anyone searches.
    this.ready.catch(() => undefined);
  }

  init(): Promise<void> {
    return this.ready;
  }

  private waitFor(prefix: string): Promise<string> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => this.waiters.push({ prefix, resolve, reject }));
  }

  /** Rejects everything that waits on the engine; later calls reject at once. */
  private fail(e: Error): void {
    if (!this.failure) this.failure = e;
    for (const w of this.waiters.splice(0)) w.reject(e);
  }

  private async isReady(): Promise<void> {
    const p = this.waitFor('readyok');
    this.transport.send('isready');
    await p;
  }

  /** Searches are queued: one at a time per engine. */
  search(req: SearchRequest, signal?: AbortSignal): Promise<{ lines: EngineLine[]; depth: number; nodes: number }> {
    const run = () => this.runSearch(req, signal);
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  private async runSearch(req: SearchRequest, signal?: AbortSignal) {
    if (signal?.aborted || this.disposed) throw abortError();
    await this.ready;
    const latest = new Map<number, InfoLine>();
    this.infoSink = (i) => {
      if (!i.bound && i.pv.length > 0) latest.set(i.multipv, i);
    };
    const onAbort = () => this.transport.send('stop');
    signal?.addEventListener('abort', onAbort);
    try {
      this.transport.send(`setoption name MultiPV value ${req.multipv}`);
      // Clear the hash so every search starts from the same state: with a node limit this makes
      // results repeatable, whichever engine of the pool runs the position and in what order.
      this.transport.send('ucinewgame');
      await this.isReady();
      // Checked synchronously right before `go`: an abort after this point sends `stop` after `go`.
      if (signal?.aborted) throw abortError();
      const done = this.waitFor('bestmove');
      this.transport.send(`position fen ${req.fen}`);
      this.transport.send(`go nodes ${req.nodes}`);
      const bm = parseBestMove(await done);
      if (signal?.aborted) throw abortError();
      const toMove = sideToMove(req.fen);
      const infos = [...latest.values()].sort((a, b) => a.multipv - b.multipv);
      const lines: EngineLine[] = infos.map((i) => ({ rank: i.multipv, score: toWhitePerspective(i.score, toMove), pv: i.pv, depth: i.depth }));
      // Make sure the reported first line starts with the engine's chosen move.
      if (bm?.best && lines[0] && lines[0].pv[0] !== bm.best) {
        const j = lines.findIndex((l) => l.pv[0] === bm.best);
        if (j > 0) [lines[0], lines[j]] = [lines[j]!, lines[0]];
        lines.forEach((l, k) => (l.rank = k + 1));
      }
      return { lines, depth: infos[0]?.depth ?? 0, nodes: infos[0]?.nodes ?? 0 };
    } finally {
      this.infoSink = null;
      signal?.removeEventListener('abort', onAbort);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.fail(abortError());
    this.transport.close();
  }
}
