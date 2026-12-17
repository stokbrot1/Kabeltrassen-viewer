import { describe, expect, it } from 'vitest';
import { makeMonthly } from '../shared/fixtures/apiMonthly';
import { REFERENCE_PGN } from '../shared/fixtures/referenceGame';
import { apiGameToRecord } from './convert';
import { interpretShare, interpretText, parseFragment } from './interpret';
import { findSameGame, mergeSharedWithApi, sameGame } from './match';

/** The reference game as the API sends it: dotted date, clocks, Link header. */
function apiVersion() {
  const g = makeMonthly().games[0]!;
  let n = 0;
  const pgn = REFERENCE_PGN.replace('[Date "2026-12-05"]', '[Date "2026.12.05"]')
    .replace('[Termination', '[Link "https://www.chess.com/game/live/100000000001"]\n[Termination')
    .replace(/(\d+\.\s*)?([NBRQK]?[a-h]?x?[a-h][1-8]#?|O-O)(?=\s)/g, (m) => `${m} {[%clk 0:0${(n++ % 9) + 1}:00]}`);
  const r = apiGameToRecord({ ...g, pgn }, ['stokbrot']);
  if (!r.ok) throw new Error('fixture');
  return r.record;
}

describe('interpretText', () => {
  it('uses a PGN directly with a local id', () => {
    const r = interpretText(REFERENCE_PGN, 'paste');
    expect(r.kind).toBe('pgn');
    if (r.kind !== 'pgn') return;
    expect(r.record.id).toMatch(/^pgn:/);
    expect(r.record.source).toBe('paste');
    expect(r.record.result).toBe('1-0');
    expect(r.record.white.username).toBe('stokbrot');
  });
  it('gives the same id whatever the date format', () => {
    const a = interpretText(REFERENCE_PGN);
    const b = interpretText(REFERENCE_PGN.replace('2026-12-05', '2026.12.05'));
    expect(a.kind === 'pgn' && b.kind === 'pgn' && a.record.id === b.record.id).toBe(true);
  });
  it('uses the Link header as id when the PGN has one', () => {
    const r = interpretText(apiVersion().pgn, 'share');
    expect(r.kind === 'pgn' && r.record.id).toBe('https://www.chess.com/game/live/100000000001');
  });
  it('recognises a link', () => {
    const r = interpretText('https://www.chess.com/game/live/100000000001?tab=review');
    expect(r).toMatchObject({ kind: 'link', link: { gameId: '100000000001', kind: 'live' } });
  });
  it('names unusable input', () => {
    expect(interpretText('')).toEqual({ kind: 'unusable', reason: 'empty' });
    expect(interpretText('hello there')).toEqual({ kind: 'unusable', reason: 'not-a-game' });
    expect(interpretText('[Variant "Chess960"]\n[Result "1-0"]\n\n1. e4 e5 1-0')).toEqual({ kind: 'unusable', reason: 'variant' });
    expect(interpretText('[Event "Live Chess"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *')).toEqual({ kind: 'unusable', reason: 'unfinished' });
    // Ends in mate but the result token is missing: finished after all.
    expect(interpretText(REFERENCE_PGN.replace('[Result "1-0"]', '[Result "*"]').replace(/1-0\s*$/, '*')).kind).toBe('pgn');
    expect(interpretText('1. e4 e5 2. Ke3 Ke6 3. Qh8 *')).toEqual({ kind: 'unusable', reason: 'illegal' });
  });
});

describe('interpretShare', () => {
  const base = { files: [], receivedAt: 0 };
  it('reads a PGN from a shared .pgn file', () => {
    const r = interpretShare({ ...base, files: [{ kind: 'text', name: 'game.pgn', type: 'application/x-chess-pgn', text: REFERENCE_PGN }] });
    expect(r.kind === 'pgn' && r.record.source).toBe('share');
  });
  it('reads a PGN from shared text, a link from the url field', () => {
    expect(interpretShare({ ...base, text: REFERENCE_PGN }).kind).toBe('pgn');
    expect(interpretShare({ ...base, title: 'My game', url: 'https://www.chess.com/game/daily/5' })).toMatchObject({ kind: 'link', link: { gameId: '5' } });
    expect(interpretShare({ ...base, text: 'Look at my game https://www.chess.com/game/live/77' })).toMatchObject({ kind: 'link', link: { gameId: '77' } });
  });
  it('names images, junk and empty shares', () => {
    expect(interpretShare({ ...base, files: [{ kind: 'image', name: 'board.png', type: 'image/png' }] })).toEqual({ kind: 'unusable', reason: 'image' });
    expect(interpretShare({ ...base, text: 'nice weather' })).toEqual({ kind: 'unusable', reason: 'not-a-game' });
    expect(interpretShare(base)).toEqual({ kind: 'unusable', reason: 'empty' });
  });
});

describe('parseFragment', () => {
  it('reads #pgn= and #game=', () => {
    expect(parseFragment(`#pgn=${encodeURIComponent(REFERENCE_PGN)}`)).toEqual({ kind: 'pgn', text: REFERENCE_PGN });
    const link = 'https://www.chess.com/game/live/1?a=b';
    expect(parseFragment(`#game=${encodeURIComponent(link)}`)).toEqual({ kind: 'game', text: link });
  });
  it('ignores app routes and keeps a malformed encoding as text', () => {
    expect(parseFragment('#review=3')).toBeNull();
    expect(parseFragment('#check')).toBeNull();
    expect(parseFragment('')).toBeNull();
    expect(parseFragment('#pgn=%E0%A4%A')).toEqual({ kind: 'pgn', text: '%E0%A4%A' });
  });
});

describe('PGN ↔ API matching', () => {
  const shared = interpretText(REFERENCE_PGN, 'share');
  if (shared.kind !== 'pgn') throw new Error('fixture');
  const api = apiVersion();
  it('recognises the shared reference game in API data despite date format, clocks and case', () => {
    expect(sameGame(shared.record, api)).toBe(true);
    const upper = { ...api, white: { username: 'StokBrot' } };
    expect(sameGame(shared.record, upper)).toBe(true);
  });
  it('does not match another result, other players, another date or other moves', () => {
    expect(sameGame(shared.record, { ...api, result: '0-1' })).toBe(false);
    expect(sameGame(shared.record, { ...api, black: { username: 'someoneelse' } })).toBe(false);
    expect(sameGame(shared.record, { ...api, pgn: api.pgn.replace('2026.12.05', '2026.12.06') })).toBe(false);
    expect(sameGame(shared.record, { ...api, pgn: api.pgn.replace('26. Qxe8#', '26. Qxe7') })).toBe(false);
  });
  it('merges into the API record (URL id, clocks, accuracies)', () => {
    const m = mergeSharedWithApi({ ...shared.record, myAccounts: ['stokbrot'] }, { ...api, chesscomAccuracy: { white: 91.6, black: 80.6 } });
    expect(m.id).toBe(api.url);
    expect(m.pgn).toContain('%clk');
    expect(m.chesscomAccuracy).toEqual({ white: 91.6, black: 80.6 });
    expect(findSameGame(api, [shared.record])?.id).toBe(shared.record.id);
  });
});
