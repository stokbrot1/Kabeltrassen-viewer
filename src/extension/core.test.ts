import { describe, expect, it } from 'vitest';
import '../../extension/core.js';
import { parseFragment } from '../import/interpret';
import { REFERENCE_PGN } from '../shared/fixtures/referenceGame';

interface Core {
  APP_URL: string;
  gameLink(text: string | null): string | null;
  isPgn(text: unknown): boolean;
  reviewUrl(game: { kind: 'pgn' | 'game'; text: string }, appUrl?: string): string;
}
const core = (globalThis as unknown as { KibitzCore: Core }).KibitzCore;

describe('extension core', () => {
  it('recognises chess.com game links in every form', () => {
    expect(core.gameLink('https://www.chess.com/game/live/123456')).toBe('https://www.chess.com/game/live/123456');
    expect(core.gameLink('https://www.chess.com/analysis/game/live/123456?tab=review')).toBe('https://www.chess.com/game/live/123456');
    expect(core.gameLink('https://chess.com/game/daily/987')).toBe('https://www.chess.com/game/daily/987');
    expect(core.gameLink('/live/game/42')).toBe('https://www.chess.com/game/live/42');
    expect(core.gameLink('https://www.chess.com/live#g=77')).toBe('https://www.chess.com/game/live/77');
    expect(core.gameLink('https://www.chess.com/play/online')).toBeNull();
    expect(core.gameLink('https://example.com/game/live/1')).toBeNull();
    expect(core.gameLink(null)).toBeNull();
  });

  it('accepts only whole PGNs', () => {
    expect(core.isPgn(REFERENCE_PGN)).toBe(true);
    expect(core.isPgn('1. e4 e5')).toBe(false);
    expect(core.isPgn('[Event "Live Chess"]')).toBe(false);
    expect(core.isPgn(undefined)).toBe(false);
  });

  it('puts the game in the fragment, and the app reads it back unchanged', () => {
    const url = core.reviewUrl({ kind: 'pgn', text: REFERENCE_PGN });
    expect(url.startsWith('https://kibitz.stokbrot.workers.dev/#pgn=')).toBe(true);
    expect(url).not.toContain('?');
    const back = parseFragment(new URL(url).hash);
    expect(back).toEqual({ kind: 'pgn', text: REFERENCE_PGN });
    const link = core.reviewUrl({ kind: 'game', text: 'https://www.chess.com/game/live/1' }, 'http://localhost:4173/');
    expect(parseFragment(new URL(link).hash)).toEqual({ kind: 'game', text: 'https://www.chess.com/game/live/1' });
  });
});
