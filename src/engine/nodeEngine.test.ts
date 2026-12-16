import { afterAll, describe, expect, it } from 'vitest';
import { createNodeEngine } from './nodeEngine';

const engine = createNodeEngine();
afterAll(() => engine.dispose());

describe('Node Stockfish via UciSession', () => {
  it('finds mate in one, from White perspective, for both sides to move', async () => {
    // White to move, Qh5xf7#-style: scholar's mate position.
    const w = await engine.search({ fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', nodes: 50_000, multipv: 2 });
    expect(w.lines[0]!.pv[0]).toBe('h5f7');
    expect(w.lines[0]!.score).toEqual({ kind: 'mate', value: 1 });
    expect(w.lines).toHaveLength(2);
    // Black to move and mates: fool's mate. White perspective must be negative.
    const b = await engine.search({ fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', nodes: 50_000, multipv: 1 });
    expect(b.lines[0]!.pv[0]).toBe('d8h4');
    expect(b.lines[0]!.score).toEqual({ kind: 'mate', value: -1 });
  }, 60_000);
  it('aborts', async () => {
    const ac = new AbortController();
    const p = engine.search({ fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', nodes: 50_000_000, multipv: 1 }, ac.signal);
    setTimeout(() => ac.abort(), 50);
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
  }, 30_000);
});
