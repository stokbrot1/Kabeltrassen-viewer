import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { REFERENCE_CHESSCOM, REFERENCE_FACTS, REFERENCE_PGN } from './referenceGame';

describe('reference game fixture', () => {
  it('parses with chess.js and matches its facts', () => {
    const c = new Chess();
    c.loadPgn(REFERENCE_PGN);
    const h = c.history();
    expect(h).toHaveLength(REFERENCE_FACTS.plies);
    expect(h.at(-1)).toBe(REFERENCE_FACTS.finalSan);
    expect(c.isCheckmate()).toBe(true);
    expect(c.getHeaders()['Result']).toBe(REFERENCE_FACTS.result);
  });
  it("chess.com's counts add up to each player's moves", () => {
    for (const [side, moves] of [['white', REFERENCE_FACTS.whiteMoves], ['black', REFERENCE_FACTS.blackMoves]] as const) {
      const r = REFERENCE_CHESSCOM[side];
      expect(r.brilliant + r.great + r.best + r.mistake + r.miss + r.blunder + r.unexpandedMoves).toBe(moves);
    }
  });
});
