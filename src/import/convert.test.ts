import { describe, expect, it } from 'vitest';
import { makeMonthly, REFERENCE_END_TIME } from '../shared/fixtures/apiMonthly';
import type { ChessComApiGame } from '../shared/types';
import { apiGameToRecord, apiResult, mergeSameUrl, newestFirst, normaliseDate, sanMoves, sortKey } from './convert';

const ref = makeMonthly().games[0]!;
const api = (over: Partial<ChessComApiGame>): ChessComApiGame => ({ ...ref, ...over });

describe('normaliseDate', () => {
  it('treats share and API date formats alike', () => {
    expect(normaliseDate('2026-12-05')).toBe('2026-12-05');
    expect(normaliseDate('2026.12.05')).toBe('2026-12-05');
    expect(normaliseDate('2026/1/5')).toBe('2026-01-05');
    expect(normaliseDate('????.??.??')).toBeUndefined();
    expect(normaliseDate(undefined)).toBeUndefined();
  });
});

describe('sanMoves', () => {
  it('drops numbers, clocks, comments, variations, NAGs and annotations', () => {
    const pgn = '[Event "x"]\n\n1. e4 {[%clk 0:09:58]} 1... e5 {[%clk 0:09:57]} 2. Nf3!? (2. f4 exf4) Nc6 $1 3. Bb5+ a6 1-0';
    expect(sanMoves(pgn)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
  });
});

describe('apiGameToRecord', () => {
  it('converts an API game with the URL as id, ratings, accuracies and my accounts', () => {
    const r = apiGameToRecord(api({ accuracies: { white: 91.6, black: 80.6 } }), ['stokbrot']);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record).toMatchObject({
      id: 'https://www.chess.com/game/live/100000000001',
      url: 'https://www.chess.com/game/live/100000000001',
      white: { username: 'stokbrot', rating: 707 },
      black: { username: 'fahadkhan1059', rating: 668 },
      result: '1-0',
      endTime: REFERENCE_END_TIME,
      timeControl: '600',
      myAccounts: ['stokbrot'],
      source: 'api',
      chesscomAccuracy: { white: 91.6, black: 80.6 },
    });
  });
  it('matches my accounts case-insensitively and lists all of them', () => {
    const r = apiGameToRecord(api({ white: { ...ref.white, username: 'StokBrot' }, black: { ...ref.black, username: 'FahadKhan1059' } }), ['stokbrot', 'fahadkhan1059']);
    expect(r.ok && r.record.myAccounts).toEqual(['stokbrot', 'fahadkhan1059']);
  });
  it('skips variants and unfinished games', () => {
    expect(apiGameToRecord(api({ rules: 'chess960' }), [])).toEqual({ ok: false, skip: 'variant' });
    expect(apiGameToRecord(api({ rules: 'bughouse' }), [])).toEqual({ ok: false, skip: 'variant' });
    const unfinished = api({ pgn: ref.pgn!.replace(/1-0\s*$/, '*').replace('[Result "1-0"]', '[Result "*"]'), white: { ...ref.white, result: 'playing' }, black: { ...ref.black, result: 'playing' } });
    expect(apiGameToRecord(unfinished, [])).toEqual({ ok: false, skip: 'unfinished' });
    expect(apiGameToRecord(api({ pgn: undefined }), [])).toEqual({ ok: false, skip: 'no-pgn' });
  });
  it('reads draws and Black wins from the player results', () => {
    expect(apiResult(api({ white: { ...ref.white, result: 'agreed' }, black: { ...ref.black, result: 'agreed' } }))).toBe('1/2-1/2');
    expect(apiResult(api({ white: { ...ref.white, result: 'timeout' }, black: { ...ref.black, result: 'win' } }))).toBe('0-1');
  });
});

describe('ordering and merging', () => {
  it('sorts by end time, shared games by the end of their date', () => {
    const a = apiGameToRecord(api({}), []);
    if (!a.ok) throw new Error();
    const shared = { ...a.record, id: 'pgn:x', endTime: undefined, url: undefined };
    expect(sortKey(shared)).toBe(Date.parse('2026-12-05T23:59:59Z') / 1000);
    expect([a.record, shared].sort(newestFirst)[0]!.id).toBe('pgn:x');
  });
  it('unites my accounts and keeps accuracies when the same URL comes again', () => {
    const a = apiGameToRecord(api({ accuracies: { white: 1, black: 2 } }), ['stokbrot']);
    const b = apiGameToRecord(api({}), ['fahadkhan1059']);
    if (!a.ok || !b.ok) throw new Error();
    const m = mergeSameUrl(a.record, b.record);
    expect(m.myAccounts).toEqual(['stokbrot', 'fahadkhan1059']);
    expect(m.chesscomAccuracy).toEqual({ white: 1, black: 2 });
  });
});
