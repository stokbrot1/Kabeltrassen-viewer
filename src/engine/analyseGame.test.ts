import { afterAll, describe, expect, it } from 'vitest';
import { REFERENCE_FACTS, REFERENCE_PGN } from '../shared/fixtures/referenceGame';
import type { ParsedGame, PositionEval } from '../shared/types';
import { parsePgn } from '../game/pgn';
import { analyseGame, terminalState } from './analyseGame';
import { createNodeEngine } from './nodeEngine';
import { EnginePool } from './pool';

function parse(pgn: string): ParsedGame {
  const r = parsePgn(pgn);
  if (!r.ok) throw new Error(`${r.reason} ${r.detail ?? ''}`);
  return r.game;
}

const NODES = 20_000;
const pool = new EnginePool(createNodeEngine, 3);
afterAll(() => pool.dispose());

describe('terminalState', () => {
  it('detects checkmate, stalemate, insufficient material and final-position draws', () => {
    expect(terminalState('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toEqual({ terminal: 'checkmate', score: { kind: 'mate', value: 0 } });
    expect(terminalState('k7/8/1Q6/8/8/8/8/7K b - - 0 1')).toEqual({ terminal: 'stalemate', score: { kind: 'cp', value: 0 } });
    expect(terminalState('4k3/8/8/8/8/8/8/4KN2 b - - 0 1')).toEqual({ terminal: 'draw', score: { kind: 'cp', value: 0 } });
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(terminalState(start)).toBeNull();
    expect(terminalState(start, 'threefold')).toEqual({ terminal: 'draw', score: { kind: 'cp', value: 0 } });
    expect(terminalState(start, 'fifty-move')).toEqual({ terminal: 'draw', score: { kind: 'cp', value: 0 } });
  });
});

describe('analyseGame with real Node engines', () => {
  it('analyses the reference game: one eval per position, White perspective, mate handling', async () => {
    const game = parse(REFERENCE_PGN);
    const updates: { done: number; total: number; pass: number; filled: number }[] = [];
    const t0 = performance.now();
    const positions = await analyseGame({
      game,
      pool,
      pass1Nodes: NODES,
      onUpdate: (ps, p) => updates.push({ ...p, filled: ps.filter(Boolean).length }),
    });
    const ms = performance.now() - t0;
    expect(positions).toHaveLength(REFERENCE_FACTS.plies + 1);
    expect(positions.every((p, i) => p.fen === game.fens[i] && p.pass === 1)).toBe(true);

    const final = positions[51]!;
    expect(final).toMatchObject({ terminal: 'checkmate', score: { kind: 'mate', value: 0 }, lines: [] });
    // Before 26.Qxe8#: White mates in one.
    const beforeMate = positions[50]!;
    expect(beforeMate.score).toEqual({ kind: 'mate', value: 1 });
    expect(beforeMate.lines[0]!.pv[0]).toBe('b5e8');
    // Before 25...Qxa7 (Black to move): White is winning, so the score must be positive for White.
    const p49 = positions[49]!.score;
    expect(p49.kind === 'mate' ? p49.value > 0 : p49.value > 300).toBe(true);

    for (const p of positions.slice(0, 51)) {
      expect(p.terminal).toBeUndefined();
      expect(p.lines.length).toBeGreaterThanOrEqual(1);
      expect(p.lines.length).toBeLessThanOrEqual(2);
      expect(p.score).toEqual(p.lines[0]!.score);
      expect(p.depth).toBe(p.lines[0]!.depth);
      expect(p.nodes).toBeGreaterThan(0);
    }
    // Start position: roughly equal.
    expect(Math.abs(positions[0]!.score.value)).toBeLessThan(100);

    // Updates arrive during the pass, throttled (at most ~10/s plus the final one), and end complete.
    expect(updates.length).toBeGreaterThan(0);
    expect(updates.length).toBeLessThanOrEqual(Math.ceil(ms / 100) + 2);
    expect(updates.at(-1)).toEqual({ pass: 1, done: 52, total: 52, filled: 52 });
  }, 30_000);

  it('re-searches the positions selectPass2 picks with pass = 2', async () => {
    const game = parse(REFERENCE_PGN);
    const calls: number[] = [];
    const updates: { pass: number; done: number; total: number }[] = [];
    const positions = await analyseGame({
      game,
      pool,
      pass1Nodes: 10_000,
      pass2Nodes: 60_000,
      selectPass2: (ps: PositionEval[]) => {
        calls.push(ps.length);
        return calls.length === 1 ? [10, 20, 51, 10, -1, 99] : [20, 30];
      },
      onUpdate: (_ps, p) => updates.push(p),
    });
    // Called after pass 1 and once more after the deep searches (at most two rounds).
    expect(calls).toEqual([52, 52]);
    const deep = positions.flatMap((p, i) => (p.pass === 2 ? [i] : []));
    expect(deep).toEqual([10, 20, 30]);
    expect(positions[10]!.nodes).toBeGreaterThan(positions[11]!.nodes);
    expect(positions[51]!.pass).toBe(1);
    expect(updates.at(-1)).toEqual({ pass: 2, done: 3, total: 3 });
  }, 30_000);

  it('handles a game ending in stalemate', async () => {
    // Shortest known stalemate (Sam Loyd).
    const game = parse('1. e3 a5 2. Qh5 Ra6 3. Qxa5 h5 4. h4 Rah6 5. Qxc7 f6 6. Qxd7+ Kf7 7. Qxb7 Qd3 8. Qxb8 Qh7 9. Qxc8 Kg6 10. Qe6 1/2-1/2');
    expect(game.finalState).toBe('stalemate');
    const positions = await analyseGame({ game, pool, pass1Nodes: NODES });
    expect(positions).toHaveLength(20);
    expect(positions[19]).toMatchObject({ terminal: 'stalemate', score: { kind: 'cp', value: 0 }, lines: [] });
    expect(positions[18]!.terminal).toBeUndefined();
  }, 30_000);

  it('handles a game ending by insufficient material, Black mating, and one legal move', async () => {
    // White is in check from the rook and must take it: K vs K.
    const draw = parse('[FEN "4k3/8/8/8/8/8/4r3/4K3 w - - 0 1"]\n[SetUp "1"]\n[Result "1/2-1/2"]\n\n1. Kxe2 1/2-1/2');
    expect(draw.finalState).toBe('insufficient');
    const d = await analyseGame({ game: draw, pool, pass1Nodes: NODES });
    expect(d[1]).toMatchObject({ terminal: 'draw', score: { kind: 'cp', value: 0 }, lines: [] });
    // Kxe2 and Kd1/Kf1/Kd2/Kf2 are legal here (rook unprotected): just check it was searched.
    expect(d[0]!.lines.length).toBeGreaterThan(0);

    // Fool's mate: Black mates. Final position has White to move and mated.
    const fool = parse('1. f3 e5 2. g4 Qh4# 0-1');
    const f = await analyseGame({ game: fool, pool, pass1Nodes: NODES });
    expect(f[4]).toMatchObject({ terminal: 'checkmate', score: { kind: 'mate', value: 0 } });
    expect(f[3]!.score).toEqual({ kind: 'mate', value: -1 });

    // Black king on a8 with a rook on b2: Ka7 is the only legal move.
    const forced = parse('[FEN "k7/8/8/8/8/8/1R6/K7 b - - 0 1"]\n[SetUp "1"]\n[Result "*"]\n\n1... Ka7 *');
    expect(forced.moves[0]!.legalMoves).toBe(1);
    const g = await analyseGame({ game: forced, pool, pass1Nodes: NODES, multipv: 2 });
    expect(g[0]!.lines).toHaveLength(1);
    expect(g[0]!.lines[0]!.pv[0]).toBe('a8a7');
    expect(g[0]!.score.kind === 'mate' || g[0]!.score.value > 300).toBe(true);
  }, 30_000);

  it('cancels promptly when the signal aborts, and the pool stays usable', async () => {
    const game = parse(REFERENCE_PGN);
    const ac = new AbortController();
    let updatesAfterAbort = 0;
    const p = analyseGame({
      game,
      pool,
      pass1Nodes: 5_000_000,
      signal: ac.signal,
      onUpdate: () => {
        if (ac.signal.aborted) updatesAfterAbort++;
      },
    });
    await new Promise((r) => setTimeout(r, 200));
    expect(pool.running).toBe(3);
    const t0 = performance.now();
    ac.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(performance.now() - t0).toBeLessThan(300);
    expect(pool.queued).toBe(0);
    // Switching games = abort + start new.
    const next = await analyseGame({ game: parse('1. e4 e5 2. Nf3 *'), pool, pass1Nodes: NODES });
    expect(next).toHaveLength(4);
    expect(updatesAfterAbort).toBe(0);
  }, 30_000);
});
