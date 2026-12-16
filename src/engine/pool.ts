/**
 * A pool of analysis engines. Engines are created lazily by a factory, so the same pool
 * runs browser workers in the app and Node engines or fakes in tests.
 *
 * Scheduling: lower priority number first, then first come first served.
 * A "now" request (one position, e.g. "Go deeper") takes a free engine, or else
 * interrupts the lowest-priority running search, which is put back in the queue.
 */
import type { AnalysisEngine, EngineLine, SearchRequest } from '../shared/types';

export type SearchResult = { lines: EngineLine[]; depth: number; nodes: number };

export const PRIORITY = { now: 0, pass1: 1, pass2: 2 } as const;
export type Priority = keyof typeof PRIORITY;

export interface PoolSearchOptions {
  priority?: Priority;
  signal?: AbortSignal;
}

/** Number of engines: min(4, cores - 1), at least 1, at most 2 on phones. */
export function poolSize(hardwareConcurrency: number | undefined, isPhone: boolean): number {
  const cores = Number.isFinite(hardwareConcurrency) && (hardwareConcurrency ?? 0) > 0 ? Math.floor(hardwareConcurrency!) : 1;
  const n = Math.max(1, Math.min(4, cores - 1));
  return isPhone ? Math.min(2, n) : n;
}

/** Phone detection by user agent (Android phones report "Mobile"; tablets do not). */
export function isPhoneUserAgent(ua: string): boolean {
  return /Android.*Mobile|iPhone|iPod|Windows Phone|Mobile Safari/i.test(ua);
}

/** Pool size for the current browser. */
export function browserPoolSize(): number {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  return poolSize(nav?.hardwareConcurrency, nav ? isPhoneUserAgent(nav.userAgent) : false);
}

export function abortError(): Error {
  const e = new Error('aborted');
  e.name = 'AbortError';
  return e;
}

export function isAbortError(e: unknown): boolean {
  return e instanceof Error && e.name === 'AbortError';
}

interface Job {
  req: SearchRequest;
  priority: number;
  seq: number;
  signal: AbortSignal | undefined;
  resolve: (r: SearchResult) => void;
  reject: (e: unknown) => void;
  settled: boolean;
  onAbort: () => void;
}

interface Slot {
  engine: AnalysisEngine;
  job: Job | null;
  /** Aborts the engine search of the current job. */
  ctrl: AbortController | null;
  /** Set when the current job was interrupted to make room for a "now" request. */
  preempted: boolean;
}

export class EnginePool {
  readonly size: number;
  private slots: Slot[] = [];
  private queue: Job[] = [];
  private seq = 0;
  private disposed = false;

  constructor(private factory: () => AnalysisEngine, size: number) {
    this.size = Math.max(1, Math.floor(size));
  }

  /** Engines created so far (they are created lazily). */
  get engineCount(): number {
    return this.slots.length;
  }

  /** Searches currently running on an engine. */
  get running(): number {
    return this.slots.filter((s) => s.job).length;
  }

  /** Searches waiting for an engine. */
  get queued(): number {
    return this.queue.length;
  }

  search(req: SearchRequest, opts: PoolSearchOptions = {}): Promise<SearchResult> {
    const { signal } = opts;
    if (this.disposed || signal?.aborted) return Promise.reject(abortError());
    return new Promise<SearchResult>((resolve, reject) => {
      const job: Job = {
        req,
        priority: PRIORITY[opts.priority ?? 'pass1'],
        seq: this.seq++,
        signal,
        resolve,
        reject,
        settled: false,
        onAbort: () => this.abortJob(job),
      };
      signal?.addEventListener('abort', job.onAbort, { once: true });
      this.queue.push(job);
      this.schedule();
    });
  }

  /** Rejects every queued and running search with an AbortError and stops the engines. */
  cancelAll(): void {
    for (const job of this.queue.splice(0)) this.settle(job, abortError(), true);
    for (const s of this.slots) if (s.job) this.abortJob(s.job);
  }

  dispose(): void {
    if (this.disposed) return;
    this.cancelAll();
    this.disposed = true;
    for (const s of this.slots) s.engine.dispose();
    this.slots = [];
  }

  private settle(job: Job, result: SearchResult | unknown, failed: boolean): void {
    if (job.settled) return;
    job.settled = true;
    job.signal?.removeEventListener('abort', job.onAbort);
    if (failed) job.reject(result);
    else job.resolve(result as SearchResult);
  }

  /** Rejects the job at once; a running engine search is stopped and frees its engine when it ends. */
  private abortJob(job: Job): void {
    const qi = this.queue.indexOf(job);
    if (qi >= 0) this.queue.splice(qi, 1);
    const slot = this.slots.find((s) => s.job === job);
    if (slot) {
      slot.preempted = false;
      slot.ctrl?.abort();
    }
    this.settle(job, abortError(), true);
  }

  private nextJob(): Job | undefined {
    let best = -1;
    this.queue.forEach((j, i) => {
      const b = this.queue[best];
      if (!b || j.priority < b.priority || (j.priority === b.priority && j.seq < b.seq)) best = i;
    });
    return best >= 0 ? this.queue.splice(best, 1)[0] : undefined;
  }

  private schedule(): void {
    if (this.disposed) return;
    while (this.queue.length > 0) {
      let slot = this.slots.find((s) => !s.job);
      if (!slot && this.slots.length < this.size) {
        slot = { engine: this.factory(), job: null, ctrl: null, preempted: false };
        this.slots.push(slot);
      }
      if (!slot) break;
      const job = this.nextJob();
      if (!job) break;
      this.run(slot, job);
    }
    this.preemptForNow();
  }

  /** If a "now" request waits, interrupt the lowest-priority running search (one per waiting request). */
  private preemptForNow(): void {
    const waiting = this.queue.filter((j) => j.priority === PRIORITY.now).length;
    const interrupting = this.slots.filter((s) => s.preempted).length;
    for (let k = interrupting; k < waiting; k++) {
      let victim: Slot | undefined;
      for (const s of this.slots) {
        if (!s.job || s.preempted || s.job.priority === PRIORITY.now) continue;
        if (!victim || s.job.priority > victim.job!.priority || (s.job.priority === victim.job!.priority && s.job.seq > victim.job!.seq)) victim = s;
      }
      if (!victim) return;
      victim.preempted = true;
      victim.ctrl?.abort();
    }
  }

  private run(slot: Slot, job: Job): void {
    const ctrl = new AbortController();
    slot.job = job;
    slot.ctrl = ctrl;
    slot.preempted = false;
    let p: Promise<SearchResult>;
    try {
      p = slot.engine.search(job.req, ctrl.signal);
    } catch (e) {
      p = Promise.reject(e);
    }
    p.then(
      (r) => this.finish(slot, job, r, false),
      (e) => this.finish(slot, job, e, true),
    );
  }

  private finish(slot: Slot, job: Job, result: SearchResult | unknown, failed: boolean): void {
    if (slot.job !== job) return;
    const preempted = slot.preempted;
    slot.job = null;
    slot.ctrl = null;
    slot.preempted = false;
    if (preempted && failed && !job.settled) {
      // Interrupted for a "now" request: run it again later, keeping its place.
      this.queue.push(job);
    } else {
      this.settle(job, result, failed);
    }
    this.schedule();
  }
}
