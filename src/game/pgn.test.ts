import { describe, expect, it } from 'vitest';
import { REFERENCE_FACTS, REFERENCE_PGN } from '../shared/fixtures/referenceGame';
import { looksLikePgn, parsePgn } from './pgn';

describe('parsePgn', () => {
  it('parses the reference game', () => {
    const r = parsePgn(REFERENCE_PGN);
    if (!r.ok) throw new Error(r.reason);
    expect(r.game.moves).toHaveLength(REFERENCE_FACTS.plies);
    expect(r.game.fens).toHaveLength(REFERENCE_FACTS.plies + 1);
    expect(r.game.white).toEqual({ username: 'stokbrot', rating: 707 });
    expect(r.game.result).toBe('1-0');
    expect(r.game.finalState).toBe('checkmate');
    expect(r.game.moves[12]).toMatchObject({ san: 'O-O', uci: 'e1g1', color: 'white' });
    expect(r.game.moves[0]!.fenAfter).toBe(r.game.moves[1]!.fenBefore);
  });
  it('reads clocks', () => {
    const r = parsePgn('[White "a"]\n[Black "b"]\n[Result "*"]\n\n1. e4 {[%clk 0:09:58.5]} 1... e5 {[%clk 0:09:59]} *');
    if (!r.ok) throw new Error(r.reason);
    expect(r.game.moves.map((m) => m.clockSeconds)).toEqual([598.5, 599]);
  });
  it('handles promotion and en passant', () => {
    const ep = parsePgn('1. e4 a6 2. e5 d5 3. exd6 *');
    if (!ep.ok) throw new Error(ep.reason);
    expect(ep.game.moves[4]!.uci).toBe('e5d6');
    const promo = parsePgn('[FEN "8/P7/8/8/8/8/8/k6K w - - 0 1"]\n[SetUp "1"]\n\n1. a8=Q+ *');
    if (!promo.ok) throw new Error(promo.reason);
    expect(promo.game.moves[0]!.uci).toBe('a7a8q');
  });
  it('detects stalemate at the end', () => {
    const r = parsePgn('[FEN "k7/8/2Q5/8/8/8/8/7K w - - 0 1"]\n[SetUp "1"]\n\n1. Qc7 1/2-1/2');
    if (!r.ok) throw new Error(r.reason);
    expect(r.game.finalState).toBe('stalemate');
  });
  it('counts legal moves for forced positions', () => {
    const r = parsePgn('1. e4 f5 2. Qh5+ g6 *');
    if (!r.ok) throw new Error(r.reason);
    expect(r.game.moves[3]!.legalMoves).toBe(1); // only g6
  });
  it('rejects broken input with a reason', () => {
    expect(parsePgn('')).toEqual({ ok: false, reason: 'empty' });
    expect(parsePgn('hello world')).toMatchObject({ ok: false, reason: 'not-pgn' });
    expect(parsePgn('1. e4 e5 2. Ke3 Kxe9 *')).toMatchObject({ ok: false, reason: 'illegal-move' });
    expect(parsePgn('[Variant "Chess960"]\n\n1. e4 *')).toMatchObject({ ok: false, reason: 'variant' });
    expect(parsePgn('[White "a"]\n[Black "b"]\n\n*')).toMatchObject({ ok: false });
  });
  it('recognises PGN-like text', () => {
    expect(looksLikePgn('1.d4 d5')).toBe(true);
    expect(looksLikePgn('https://www.chess.com/game/live/123')).toBe(false);
  });
  it('accepts a dangling move number at the end', () => {
    for (const [text, plies] of [['1. e4 e5 2.', 2], ['1. e4 e5 2. *', 2], ['1. e4 e5 2. Nf3 2...', 3]] as const) {
      const r = parsePgn(text);
      expect(r.ok && r.game.moves.length).toBe(plies);
    }
  });
  it('takes the result from a mate or stalemate when the result token is missing', () => {
    const mate = parsePgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#');
    expect(mate.ok && mate.game.result).toBe('1-0');
    const open = parsePgn('1. e4 e5 2. Nf3');
    expect(open.ok && open.game.result).toBe('*');
  });
  it('reports Chess960 as a variant even when its castling looks illegal', () => {
    const r = parsePgn('[Variant "Chess960"]\n[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1"]\n\n1. e4 e5 2. O-O O-O 1-0');
    expect(!r.ok && r.reason).toBe('variant');
  });
});
