import { afterAll, describe, expect, it } from 'vitest';
import type { AnalysisEngine, SearchRequest } from '../shared/types';
import { createNodeEngine } from './nodeEngine';
import { EnginePool, isPhoneUserAgent, poolSize, type SearchResult } from './pool';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface FakeLog {
  started: string[];
  aborted: string[];
  running: number;
  maxRunning: number;
  disposed: number;
  perEngineMax: number[];
}

/** A fake engine: each search takes `ms`, honours AbortSignal (after `stopMs`), never runs two searches at once. */
function fakeFactory(log: FakeLog, ms = 20, stopMs = 5): () => AnalysisEngine {
  return () => {
    const id = log.perEngineMax.length;
    log.perEngineMax.push(0);
    let busy = 0;
    return {
      search(req: SearchRequest, signal?: AbortSignal) {
        log.started.push(req.fen);
        busy++;
        log.running++;
        log.maxRunning = Math.max(log.maxRunning, log.running);
        log.perEngineMax[id] = Math.max(log.perEngineMax[id]!, busy);
        return new Promise<SearchResult>((resolve, reject) => {
          const end = () => {
            busy--;
            log.running--;
          };
          const t = setTimeout(() => {
            end();
            signal?.removeEventListener('abort', onAbort);
            resolve({ lines: [{ rank: 1, score: { kind: 'cp', value: 0 }, pv: ['e2e4'], depth: 1 }], depth: 1, nodes: req.nodes });
          }, ms);
          const onAbort = () => {
            clearTimeout(t);
            log.aborted.push(req.fen);
            setTimeout(() => {
              end();
              const e = new Error('aborted');
              e.name = 'AbortError';
              reject(e);
            }, stopMs);
          };
          signal?.addEventListener('abort', onAbort, { once: true });
        });
      },
      dispose() {
        log.disposed++;
      },
    };
  };
}

const newLog = (): FakeLog => ({ started: [], aborted: [], running: 0, maxRunning: 0, disposed: 0, perEngineMax: [] });
const req = (fen: string, nodes = 1000): SearchRequest => ({ fen, nodes, multipv: 2 });

describe('poolSize', () => {
  it('uses min(4, cores - 1), at least 1', () => {
    expect(poolSize(16, false)).toBe(4);
    expect(poolSize(8, false)).toBe(4);
    expect(poolSize(5, false)).toBe(4);
    expect(poolSize(4, false)).toBe(3);
    expect(poolSize(2, false)).toBe(1);
    expect(poolSize(1, false)).toBe(1);
    expect(poolSize(0, false)).toBe(1);
    expect(poolSize(undefined, false)).toBe(1);
  });
  it('uses at most 2 on phones', () => {
    expect(poolSize(8, true)).toBe(2);
    expect(poolSize(3, true)).toBe(2);
    expect(poolSize(2, true)).toBe(1);
    expect(poolSize(undefined, true)).toBe(1);
  });
  it('detects phones by user agent', () => {
    expect(isPhoneUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe(true);
    expect(isPhoneUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(true);
    expect(isPhoneUserAgent('Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/131.0 Safari/537.36')).toBe(false);
    expect(isPhoneUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36')).toBe(false);
  });
});

describe('EnginePool with fake engines', () => {
  it('creates engines lazily and never more than its size', async () => {
    const log = newLog();
    const pool = new EnginePool(fakeFactory(log), 3);
    expect(pool.engineCount).toBe(0);
    await pool.search(req('a'));
    expect(pool.engineCount).toBe(1);
    await Promise.all(Array.from({ length: 10 }, (_, i) => pool.search(req(`p${i}`))));
    expect(pool.engineCount).toBe(3);
    pool.dispose();
    expect(log.disposed).toBe(3);
  });

  it('distributes work and respects concurrency', async () => {
    const log = newLog();
    const pool = new EnginePool(fakeFactory(log, 15), 3);
    const t0 = performance.now();
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => pool.search(req(`p${i}`, i))));
    const ms = performance.now() - t0;
    expect(results.map((r) => r.nodes)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(log.maxRunning).toBe(3);
    expect(log.perEngineMax).toEqual([1, 1, 1]);
    expect(log.started).toEqual(Array.from({ length: 12 }, (_, i) => `p${i}`));
    // 12 jobs of 15 ms on 3 engines: about 60 ms, far below the 180 ms of one engine.
    expect(ms).toBeLessThan(160);
    pool.dispose();
  });

  it('runs higher priorities first; "now" interrupts a lower-priority search', async () => {
    const log = newLog();
    const pool = new EnginePool(fakeFactory(log, 30), 1);
    const done: string[] = [];
    const track = (name: string, p: Promise<unknown>) => p.then(() => done.push(name));
    const all = [
      track('a', pool.search(req('a'), { priority: 'pass1' })),
      track('b', pool.search(req('b'), { priority: 'pass2' })),
      track('c', pool.search(req('c'), { priority: 'pass1' })),
    ];
    await new Promise((r) => setTimeout(r, 5));
    all.push(track('n', pool.search(req('n'), { priority: 'now' })));
    await Promise.all(all);
    expect(log.started).toEqual(['a', 'n', 'a', 'c', 'b']);
    expect(log.aborted).toEqual(['a']);
    expect(done).toEqual(['n', 'a', 'c', 'b']);
    pool.dispose();
  });

  it('cancels queued and running searches by signal, quickly, and keeps working', async () => {
    const log = newLog();
    const pool = new EnginePool(fakeFactory(log, 1_000, 50), 2);
    const ac = new AbortController();
    const ps = Array.from({ length: 6 }, (_, i) => pool.search(req(`p${i}`), { signal: ac.signal }));
    const other = pool.search(req('other'), { priority: 'pass2' });
    await new Promise((r) => setTimeout(r, 10));
    const t0 = performance.now();
    ac.abort();
    const settled = await Promise.allSettled(ps);
    expect(performance.now() - t0).toBeLessThan(50);
    expect(settled.every((s) => s.status === 'rejected' && (s.reason as Error).name === 'AbortError')).toBe(true);
    expect(log.aborted.sort()).toEqual(['p0', 'p1']);
    expect(pool.queued).toBe(1); // only "other" waits for an engine
    const r = await Promise.race([other, new Promise((_, rej) => setTimeout(() => rej(new Error('stuck')), 2_000))]);
    expect(r).toBeTruthy();
    pool.dispose();
  }, 10_000);

  it('cancelAll and dispose reject everything', async () => {
    const log = newLog();
    const pool = new EnginePool(fakeFactory(log, 5_000), 1);
    const ps = [pool.search(req('a')), pool.search(req('b'))];
    pool.cancelAll();
    for (const p of ps) await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    const q = pool.search(req('c'));
    pool.dispose();
    await expect(q).rejects.toMatchObject({ name: 'AbortError' });
    await expect(pool.search(req('d'))).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects a search when the engine fails, and keeps going', async () => {
    let n = 0;
    const pool = new EnginePool(
      () => ({
        search: async () => {
          if (n++ === 0) throw new Error('boom');
          return { lines: [], depth: 0, nodes: 0 };
        },
        dispose: () => undefined,
      }),
      1,
    );
    await expect(pool.search(req('a'))).rejects.toThrow('boom');
    await expect(pool.search(req('b'))).resolves.toMatchObject({ nodes: 0 });
    pool.dispose();
  });
});

describe('EnginePool with real Node engines', () => {
  const pool = new EnginePool(createNodeEngine, 2);
  afterAll(() => pool.dispose());

  it('cancels long searches within 300 ms and the engines stay usable', async () => {
    // Warm up both engines.
    await Promise.all([pool.search(req(START, 1000)), pool.search(req(START, 1000))]);
    const ac = new AbortController();
    const ps = Array.from({ length: 4 }, () => pool.search({ fen: START, nodes: 50_000_000, multipv: 2 }, { signal: ac.signal }));
    await new Promise((r) => setTimeout(r, 150));
    expect(pool.running).toBe(2);
    const t0 = performance.now();
    ac.abort();
    const settled = await Promise.allSettled(ps);
    expect(performance.now() - t0).toBeLessThan(300);
    expect(settled.every((s) => s.status === 'rejected')).toBe(true);
    const t1 = performance.now();
    const r = await pool.search({ fen: START, nodes: 20_000, multipv: 2 });
    expect(performance.now() - t1).toBeLessThan(3_000);
    expect(r.lines).toHaveLength(2);
  }, 30_000);
});
