import { describe, expect, it } from 'vitest';
import { formatScore, parseBestMove, parseInfo, sideToMove, toWhitePerspective } from './uci';

describe('parseInfo', () => {
  it('parses a MultiPV cp line', () => {
    const i = parseInfo('info depth 14 seldepth 20 multipv 2 score cp -35 nodes 100234 nps 250000 hashfull 10 tbhits 0 time 401 pv e7e5 g1f3 b8c6');
    expect(i).toEqual({ depth: 14, seldepth: 20, multipv: 2, score: { kind: 'cp', value: -35 }, nodes: 100234, nps: 250000, timeMs: 401, pv: ['e7e5', 'g1f3', 'b8c6'] });
  });
  it('parses mate scores and bounds', () => {
    expect(parseInfo('info depth 5 score mate -3 pv a1a2')?.score).toEqual({ kind: 'mate', value: -3 });
    expect(parseInfo('info depth 9 multipv 1 score cp 20 lowerbound nodes 5 pv e2e4')?.bound).toBe('lower');
  });
  it('ignores info string and currmove lines', () => {
    expect(parseInfo('info string NNUE evaluation using nn.bin')).toBeNull();
    expect(parseInfo('info depth 10 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfo('readyok')).toBeNull();
  });
});

describe('parseBestMove', () => {
  it('parses bestmove with and without ponder', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toEqual({ best: 'e2e4', ponder: 'e7e5' });
    expect(parseBestMove('bestmove e7e8q')).toEqual({ best: 'e7e8q' });
    expect(parseBestMove('bestmove (none)')).toEqual({ best: null });
  });
});

describe('toWhitePerspective (the single conversion point)', () => {
  const W = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  it('keeps scores when White is to move', () => {
    expect(toWhitePerspective({ kind: 'cp', value: 40 }, 'white')).toEqual({ kind: 'cp', value: 40 });
    expect(toWhitePerspective({ kind: 'mate', value: -2 }, 'white')).toEqual({ kind: 'mate', value: -2 });
  });
  it('flips scores when Black is to move', () => {
    expect(sideToMove(W)).toBe('black');
    expect(toWhitePerspective({ kind: 'cp', value: 40 }, sideToMove(W))).toEqual({ kind: 'cp', value: -40 });
    expect(toWhitePerspective({ kind: 'mate', value: 3 }, 'black')).toEqual({ kind: 'mate', value: -3 });
    expect(toWhitePerspective({ kind: 'mate', value: -1 }, 'black')).toEqual({ kind: 'mate', value: 1 });
  });
  it('never produces -0', () => {
    expect(Object.is(toWhitePerspective({ kind: 'cp', value: 0 }, 'black').value, 0)).toBe(true);
  });
});

describe('formatScore', () => {
  it('formats pawns and mates', () => {
    expect(formatScore({ kind: 'cp', value: 134 })).toBe('+1.3');
    expect(formatScore({ kind: 'cp', value: -40 })).toBe('-0.4');
    expect(formatScore({ kind: 'mate', value: 3 })).toBe('M3');
    expect(formatScore({ kind: 'mate', value: -2 })).toBe('-M2');
  });
});
