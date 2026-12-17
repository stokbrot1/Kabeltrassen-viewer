import { describe, expect, it } from 'vitest';
import { linkMatchesUrl, parseGameLink, parsePlayers } from './links';

describe('parseGameLink', () => {
  const cases: Array<[string, string, 'live' | 'daily' | undefined]> = [
    ['https://www.chess.com/game/live/123456789', '123456789', 'live'],
    ['https://www.chess.com/game/daily/987654', '987654', 'daily'],
    ['https://www.chess.com/live/game/123456789', '123456789', 'live'],
    ['https://www.chess.com/daily/game/555', '555', 'daily'],
    ['https://www.chess.com/analysis/game/live/123456789?tab=review', '123456789', 'live'],
    ['https://www.chess.com/game/live/123456789/review?move=12', '123456789', 'live'],
    ['https://chess.com/game/live/42?utm_source=share#x', '42', 'live'],
    ['https://m.chess.com/game/daily/77', '77', 'daily'],
    ['http://www.chess.com/game/123456', '123456', undefined],
    ['www.chess.com/game/live/31', '31', 'live'],
    ['https://www.chess.com/live#g=4242', '4242', 'live'],
    ['Check out my game! https://www.chess.com/game/live/1001.', '1001', 'live'],
    ['  https://WWW.CHESS.COM/GAME/LIVE/9  ', '9', 'live'],
  ];
  for (const [text, id, kind] of cases) {
    it(`reads ${text.trim()}`, () => {
      const l = parseGameLink(text);
      expect(l?.gameId).toBe(id);
      expect(l?.kind).toBe(kind);
    });
  }
  it('finds the link after a bare "Chess.com" in share text', () => {
    expect(parseGameLink('Check out this game on Chess.com! https://www.chess.com/game/live/123456789')).toMatchObject({ gameId: '123456789', kind: 'live' });
  });
  it('rejects other pages and other sites', () => {
    expect(parseGameLink('https://www.chess.com/member/stokbrot')).toBeNull();
    expect(parseGameLink('https://lichess.org/abcdef')).toBeNull();
    expect(parseGameLink('https://www.chess.com/puzzles')).toBeNull();
    expect(parseGameLink('hello')).toBeNull();
  });
  it('matches the API url by game id and kind', () => {
    const l = parseGameLink('https://www.chess.com/analysis/game/live/100000000001?tab=review')!;
    expect(linkMatchesUrl(l, 'https://www.chess.com/game/live/100000000001')).toBe(true);
    expect(linkMatchesUrl(l, 'https://www.chess.com/game/daily/100000000001')).toBe(false);
    expect(linkMatchesUrl(l, 'https://www.chess.com/game/live/100000000002')).toBe(false);
    expect(linkMatchesUrl(parseGameLink('https://www.chess.com/game/100000000001')!, 'https://www.chess.com/game/live/100000000001')).toBe(true);
  });
});

describe('parsePlayers', () => {
  it('reads both names from chess.com share text', () => {
    expect(parsePlayers('Check out this #chess game: Check out this #chess game: Julian_nds vs PapaSantiSuk - https://www.chess.com/live/game/189807658856')).toEqual(['Julian_nds', 'PapaSantiSuk']);
    expect(parsePlayers('https://www.chess.com/game/live/1')).toBeUndefined();
  });
});
