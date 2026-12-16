import { describe, expect, it } from 'vitest';
import { UciSession, type UciTransport } from './uciSession';

describe('UciSession', () => {
  it('rejects searches when the transport reports a fatal error', async () => {
    let fail: (e: Error) => void = () => undefined;
    const sent: string[] = [];
    const transport: UciTransport = {
      send: (c) => sent.push(c),
      onLine: () => undefined,
      onError: (fn) => {
        fail = fn;
      },
      close: () => undefined,
    };
    const s = new UciSession(transport);
    const p = s.search({ fen: '8/8/8/8/8/8/8/K6k w - - 0 1', nodes: 1000, multipv: 1 });
    fail(new Error('engine failed to load'));
    await expect(p).rejects.toThrow('engine failed to load');
    await expect(s.init()).rejects.toThrow('engine failed to load');
    expect(sent).toEqual(['uci']);
  });

  it('rejects a pending search on dispose', async () => {
    let line: (l: string) => void = () => undefined;
    const s = new UciSession({
      send: (c) => {
        if (c === 'uci') queueMicrotask(() => line('uciok'));
        if (c === 'isready') queueMicrotask(() => line('readyok'));
      },
      onLine: (fn) => {
        line = fn;
      },
      close: () => undefined,
    });
    const p = s.search({ fen: '8/8/8/8/8/8/8/K6k w - - 0 1', nodes: 1000, multipv: 1 });
    await new Promise((r) => setTimeout(r, 10));
    s.dispose();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
  });
});
