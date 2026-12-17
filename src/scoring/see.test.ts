import { describe, expect, it } from 'vitest';
import { sacrificeInfo, see } from './see';

describe('static exchange evaluation', () => {
  it('wins an undefended piece, nothing when defended by a cheaper piece', () => {
    // Black to move: pawn b4 can take the knight on c3.
    expect(see('4k3/8/8/8/1p6/2N5/8/4K3 b - - 0 1', 'c3')).toBe(3);
    // Knight d5 defended by pawn e6: White's knight takes it, pawn recaptures → 0 net, still ≥ 0.
    expect(see('4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 1', 'd5')).toBe(0);
  });
});

describe('sacrifice detection', () => {
  it('Bxf7+ with the king recapturing is a real piece sacrifice', () => {
    const r = sacrificeInfo('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'c4f7');
    expect(r.isSacrifice).toBe(true);
    expect(r.netLoss).toBe(2);
    expect(r.square).toBe('f7');
  });
  it('a defended trade is not a sacrifice', () => {
    expect(sacrificeInfo('4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 1', 'c3d5').isSacrifice).toBe(false);
  });
  it('a recapture is not a sacrifice', () => {
    const r = sacrificeInfo('4k3/8/8/3p4/8/2b5/1P6/4K3 w - - 0 1', 'b2c3');
    expect(r.isSacrifice).toBe(false);
    expect(r.netLoss).toBeLessThan(0);
  });
  it('uncovering a piece is a sacrifice', () => {
    // The pawn on d2 defends the knight on c3 against the pawn on b4; moving it away leaves the knight.
    expect(sacrificeInfo('4k3/8/8/8/1p6/2N5/3P4/R3K3 w - - 0 1', 'd2d4').isSacrifice).toBe(true);
    // Moving the attacked knight into another attack is a sacrifice too.
    expect(sacrificeInfo('4k3/8/4p3/8/1p6/2N5/8/R3K3 w - - 0 1', 'c3d5').isSacrifice).toBe(true);
  });
  it('leaving a piece en prise is a sacrifice', () => {
    expect(sacrificeInfo('4k3/8/8/8/1p6/2N5/8/R3K3 w - - 0 1', 'e1e2').isSacrifice).toBe(true);
  });
  it('a piece that cannot be taken without losing more is not offered', () => {
    // Knight f3 attacked by rook and queen, g2 pinned by the queen. h3 attacks the queen:
    // Rxf3 hxg4 or Qxf3 gxf3 both lose the queen, so nothing is sacrificed.
    const fen = 'r4rk1/p3p1bp/2p3p1/1p4p1/1Q1P2q1/5N2/P1P2PPP/R2R2K1 w - - 2 18';
    expect(sacrificeInfo(fen, 'h2h3').isSacrifice).toBe(false);
    // A quiet move that leaves the queen on g4 alone keeps the knight hanging.
    expect(sacrificeInfo(fen, 'a2a3').isSacrifice).toBe(true);
  });
  it('a threat that gets worse counts', () => {
    // Bishop a5 attacks the knight on c3, the bishop on d2 defends it (exchange nets 0).
    // Bd2-g5 leaves the knight: the old threat now wins a piece.
    expect(sacrificeInfo('4k3/8/8/b7/8/2N5/3B4/4K3 w - - 0 1', 'd2g5').isSacrifice).toBe(true);
  });
  it('respects pins: a pinned attacker cannot take', () => {
    // Knight f6 is pinned to the king on h8 by the bishop on b2.
    expect(sacrificeInfo('7k/8/5n2/8/8/8/1B6/K2R4 w - - 0 1', 'd1d5').isSacrifice).toBe(false);
    // Same without the pin: the rook is simply lost.
    const r = sacrificeInfo('7k/8/5n2/8/8/B7/8/K2R4 w - - 0 1', 'd1d5');
    expect(r.isSacrifice).toBe(true);
    expect(r.netLoss).toBe(5);
  });
});
