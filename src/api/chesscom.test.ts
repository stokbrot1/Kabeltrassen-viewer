import { describe, expect, it } from 'vitest';
import { errorSentence, getJson, monthlyUrl, monthsToFetch, normaliseUsername } from './chesscom';

describe('usernames and URLs', () => {
  it('normalises valid usernames and rejects others', () => {
    expect(normaliseUsername('  StokBrot ')).toBe('stokbrot');
    expect(normaliseUsername('@fahad_khan-1')).toBe('fahad_khan-1');
    expect(normaliseUsername('ab')).toBeNull();
    expect(normaliseUsername('a/b/../c')).toBeNull();
    expect(normaliseUsername('x'.repeat(26))).toBeNull();
  });
  it('builds monthly URLs with zero-padded months', () => {
    expect(monthlyUrl('StokBrot', 2026, 3)).toBe('https://api.chess.com/pub/player/stokbrot/games/2026/03');
  });
  it('adds the previous month in the first two days and across the year boundary', () => {
    expect(monthsToFetch(new Date(Date.UTC(2026, 11, 16)))).toEqual([{ year: 2026, month: 12 }]);
    expect(monthsToFetch(new Date(Date.UTC(2027, 0, 2)))).toEqual([{ year: 2027, month: 1 }, { year: 2026, month: 12 }]);
    expect(monthsToFetch(new Date(Date.UTC(2026, 5, 20)), true)).toHaveLength(2);
  });
});

describe('getJson', () => {
  const resp = (status: number, body: string) => Promise.resolve(new Response(body, { status }));
  it('classifies statuses', async () => {
    expect(await getJson('u', () => resp(404, '{}'))).toMatchObject({ ok: false, error: 'not-found', status: 404 });
    expect(await getJson('u', () => resp(429, ''))).toMatchObject({ ok: false, error: 'rate-limited' });
    expect(await getJson('u', () => resp(503, ''))).toMatchObject({ ok: false, error: 'server' });
    expect(await getJson('u', () => resp(200, 'not json'))).toMatchObject({ ok: false, error: 'bad-data' });
    expect(await getJson('u', () => Promise.reject(new TypeError('Failed to fetch')))).toMatchObject({ ok: false, error: 'blocked' });
    expect(await getJson<{ a: number }>('u', () => resp(200, '{"a":1}'))).toMatchObject({ ok: true, data: { a: 1 } });
  });
  it('never sends custom headers (a preflight would be refused)', async () => {
    let init: RequestInit | undefined;
    await getJson('u', (_u, i) => { init = i; return resp(200, '{}'); });
    expect(init?.headers).toBeUndefined();
  });
  it('runs requests one at a time', async () => {
    let active = 0;
    let maxActive = 0;
    const slow: typeof fetch = async () => {
      active++; maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 10));
      active--;
      return new Response('{}');
    };
    await Promise.all([getJson('a', slow), getJson('b', slow), getJson('c', slow)]);
    expect(maxActive).toBe(1);
  });
  it('has one sentence for every error', () => {
    for (const k of ['not-found', 'rate-limited', 'blocked', 'offline', 'server', 'bad-data'] as const) {
      expect(errorSentence(k, 'x')).toMatch(/^[^\n]+\.$/);
    }
  });
});
