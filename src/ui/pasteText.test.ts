import { describe, expect, it } from 'vitest';
import { REFERENCE_PGN } from '../shared/fixtures/referenceGame';
import { SAMPLE_REPORT, buildSampleReport } from './fixtures/sampleReport';
import { interpretPaste, isChessComGameLink, PASTE_MESSAGES } from './pasteText';
import { REFERENCE_CHESSCOM } from '../shared/fixtures/referenceGame';
import { LABELS, PRIMARY_LABELS } from '../shared/types';

describe('interpretPaste', () => {
  it('accepts the reference PGN', () => {
    const r = interpretPaste(REFERENCE_PGN);
    expect(r.kind).toBe('game');
    if (r.kind === 'game') expect(r.game.moves).toHaveLength(51);
  });
  it('recognises chess.com game links, also inside share text', () => {
    expect(isChessComGameLink('https://www.chess.com/game/live/123456789')).toBe(true);
    expect(isChessComGameLink('chess.com/game/daily/987654321')).toBe(true);
    expect(isChessComGameLink('https://www.chess.com/analysis/game/live/123456789?tab=review')).toBe(true);
    expect(isChessComGameLink('https://www.chess.com/home')).toBe(false);
    expect(interpretPaste('Check out this game https://www.chess.com/game/live/123456789').kind).toBe('link');
  });
  it('gives one plain sentence for each problem', () => {
    expect(interpretPaste('   ')).toEqual({ kind: 'problem', message: PASTE_MESSAGES.empty });
    expect(interpretPaste('hello there')).toEqual({ kind: 'problem', message: PASTE_MESSAGES['not-pgn'] });
    expect(interpretPaste('1. e4 e5 2. Ke3 Ke6')).toEqual({ kind: 'problem', message: PASTE_MESSAGES['illegal-move'] });
    expect(interpretPaste('[Variant "Chess960"]\n\n1. e4 e5')).toEqual({ kind: 'problem', message: PASTE_MESSAGES.variant });
    for (const m of Object.values(PASTE_MESSAGES)) {
      expect(m.split(/[.!?](\s|$)/).filter((s) => s && s.trim()).length).toBe(1);
      expect(m).not.toMatch(/error|pgn parse|exception|undefined/i);
    }
  });
});

describe('sample report fixture', () => {
  it('matches chess.com for the shown rows and adds up to the moves', () => {
    const r = SAMPLE_REPORT!;
    expect(r.white.moveCount).toBe(26);
    expect(r.black.moveCount).toBe(25);
    for (const side of ['white', 'black'] as const) {
      const s = r[side];
      expect(LABELS.reduce((a, l) => a + s.counts[l], 0)).toBe(s.moveCount);
      for (const l of PRIMARY_LABELS) expect(s.counts[l]).toBe(REFERENCE_CHESSCOM[side][l as 'best']);
      expect(s.accuracy).toBe(REFERENCE_CHESSCOM[side].accuracy);
      expect(s.gameRating).toBe(REFERENCE_CHESSCOM[side].gameRating);
    }
    expect(r.positions).toHaveLength(52);
  });
  it('adds up for other games too', () => {
    const g = interpretPaste('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
    if (g.kind !== 'game') throw new Error('expected a game');
    const r = buildSampleReport(g.game);
    expect(LABELS.reduce((a, l) => a + r.white.counts[l], 0)).toBe(4);
    expect(LABELS.reduce((a, l) => a + r.black.counts[l], 0)).toBe(3);
  });
});
