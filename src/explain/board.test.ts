import { describe, expect, it } from 'vitest';
import { balance, describeTrade, findFork, findLineTactics, hasMateInOne, materialChange, playLine, quietIndex, tacticOf } from './board';

describe('material', () => {
  it('counts the balance for either side', () => {
    const fen = '4k3/8/8/3r4/8/8/Q7/4K3 w - - 0 1';
    expect(balance(fen, 'white')).toBe(4);
    expect(balance(fen, 'black')).toBe(-4);
  });

  it('names what changed hands, with knight for bishop as an even trade', () => {
    const a = 'r3k3/1b6/8/8/8/8/1N6/R3K3 w - - 0 1';
    const b = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1'; // White lost a knight, Black lost a bishop and a rook
    const ch = materialChange(a, b, 'white');
    expect(ch.delta).toBe(5);
    expect(describeTrade(ch.won!, ch.lost!)).toBe('a rook');
    expect(describeTrade({ p: 0, n: 0, b: 0, r: 1, q: 0, k: 0 }, { p: 0, n: 1, b: 0, r: 0, q: 0, k: 0 })).toBe('the exchange');
    expect(describeTrade({ p: 0, n: 1, b: 1, r: 0, q: 0, k: 0 }, { p: 0, n: 0, b: 0, r: 1, q: 0, k: 0 })).toBe('two pieces for a rook');
    expect(describeTrade({ p: 2, n: 0, b: 0, r: 0, q: 0, k: 0 }, { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 })).toBe('two pawns');
    expect(describeTrade({ p: 0, n: 0, b: 0, r: 0, q: 1, k: 0 }, { p: 0, n: 0, b: 0, r: 1, q: 0, k: 0 })).toBe('the queen for a rook');
  });

  it('does not name pieces across a promotion', () => {
    const ch = materialChange('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'Q3k3/8/8/8/8/8/8/4K3 b - - 0 1', 'white');
    expect(ch.delta).toBe(8);
    expect(ch.lost).toBeUndefined();
  });
});

describe('lines', () => {
  it('stops at an illegal move and measures after the exchange ends', () => {
    const steps = playLine('4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1', ['f3e5', 'd6e5', 'e1e2', 'e8e7', 'zz99']);
    expect(steps.map((s) => s.san)).toEqual(['Nxe5', 'dxe5', 'Ke2', 'Ke7']);
    expect(quietIndex(steps)).toBe(3);
  });

  it('plays past the limit while captures continue', () => {
    const steps = playLine('4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1', ['f3e5', 'd6e5', 'e1e2'], 1);
    expect(steps.map((s) => s.san)).toEqual(['Nxe5', 'dxe5', 'Ke2']);
  });

  it('finds mate in one', () => {
    expect(hasMateInOne('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1')).toBe(true);
    expect(hasMateInOne('6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1')).toBe(false);
  });
});

describe('tactics', () => {
  it('fork: knight on the king and a rook', () => {
    const f = findFork('r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', 'c7');
    expect(f?.targets.map((t) => t.type)).toEqual(['k', 'r']);
  });

  it('a defended cheaper piece is not a fork target', () => {
    expect(findFork('4k3/2N5/p7/1p6/8/8/8/4K3 b - - 0 1', 'c7')).toBeUndefined();
  });

  it('pin and skewer by geometry', () => {
    expect(findLineTactics('4k3/3r4/8/1B6/8/8/8/4K3 b - - 0 1', 'b5')[0]).toMatchObject({ kind: 'pin', front: { type: 'r' }, back: { type: 'k' } });
    expect(findLineTactics('3r4/7k/8/8/8/3K4/8/3Q4 w - - 0 1', 'd8')[0]).toMatchObject({ kind: 'skewer', front: { type: 'k' }, back: { type: 'q' } });
  });

  it('a tactic counts only when the line cashes it in', () => {
    const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    expect(tacticOf(playLine(fen, ['b5c7', 'e8d7', 'c7a8']))?.kind).toBe('fork');
    expect(tacticOf(playLine(fen, ['b5c7', 'e8d7', 'c7b5']))).toBeUndefined();
  });
});
