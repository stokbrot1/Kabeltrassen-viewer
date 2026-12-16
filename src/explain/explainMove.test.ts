import { Chess } from 'chess.js';
import { beforeEach, describe, expect, it } from 'vitest';
import type { GameReport, Label, MoveAnalysis, ParsedGame, ParsedMove, PositionEval, WhiteScore } from '../shared/types';
import { buildReport } from '../scoring/buildReport';
import { evalsFor, game as parseGame } from '../scoring/testHelpers';
import { REFERENCE_PGN } from '../shared/fixtures/referenceGame';
import { clearExplainCache, explainMove, type Explanation } from './explainMove';

type S = number | `M${number}` | `-M${number}`;

function toScore(s: S): WhiteScore {
  if (typeof s === 'number') return { kind: 'cp', value: s };
  return { kind: 'mate', value: s.startsWith('-') ? -Number(s.slice(2)) : Number(s.slice(1)) };
}

function evalOf(fen: string, lines: { pv: string[]; score: S }[]): PositionEval {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { fen, lines: [], score: { kind: 'mate', value: 0 }, terminal: 'checkmate', nodes: 0, depth: 0, pass: 1 };
  const ls = lines.map((l, i) => ({ rank: i + 1, score: toScore(l.score), pv: l.pv, depth: 20 }));
  return { fen, lines: ls, score: ls[0]?.score ?? { kind: 'cp', value: 0 }, nodes: 100_000, depth: 20, pass: 1 };
}

interface Spec {
  fen?: string;
  /** SAN moves from `fen`; the last one is explained. */
  moves: string[];
  label: Label;
  /** Engine lines in the position before the explained move. */
  before: { pv: string[]; score: S }[];
  /** Engine line in the position after it (omit for a finished game). */
  after?: { pv: string[]; score: S };
  expectedBefore?: number;
  expectedAfter?: number;
  openingName?: string;
  /** Leave the evaluated positions out of the report (analysis still running). */
  noPositions?: boolean;
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function build(spec: Spec): { game: ParsedGame; report: GameReport; ply: number } {
  const startFen = spec.fen ?? START;
  const board = new Chess(startFen);
  const moves: ParsedMove[] = [];
  const fens = [board.fen()];
  spec.moves.forEach((san, ply) => {
    const fenBefore = board.fen();
    const legalMoves = board.moves().length;
    const mv = board.move(san);
    moves.push({ ply, color: mv.color === 'w' ? 'white' : 'black', san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), fenBefore, fenAfter: mv.after, legalMoves });
    fens.push(mv.after);
  });
  const ply = moves.length - 1;
  const m = moves[ply]!;
  const bestUci = spec.before[0]?.pv[0] ?? m.uci;
  const probe = new Chess(m.fenBefore);
  const bestSan = bestUci === m.uci ? m.san : probe.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), ...(bestUci[4] ? { promotion: bestUci[4] } : {}) }).san;
  const eb = spec.expectedBefore ?? 0.5;
  const ea = spec.expectedAfter ?? eb;
  const analysis: MoveAnalysis = {
    ply,
    color: m.color,
    san: m.san,
    uci: m.uci,
    fenBefore: m.fenBefore,
    fenAfter: m.fenAfter,
    expectedBefore: eb,
    expectedAfter: ea,
    expectedLoss: Math.max(0, eb - ea),
    accuracy: 50,
    label: spec.label,
    bestUci,
    bestSan,
    ...(spec.openingName ? { openingName: spec.openingName } : {}),
  };
  const positions: PositionEval[] = [];
  if (!spec.noPositions) {
    for (let i = 0; i < ply; i++) positions.push(evalOf(fens[i]!, []));
    positions.push(evalOf(m.fenBefore, spec.before));
    positions.push(evalOf(m.fenAfter, spec.after ? [spec.after] : []));
  }
  const summary = { accuracy: 0, counts: {} as GameReport['white']['counts'], gameRating: 0, moveCount: 0 };
  const game: ParsedGame = { headers: {}, white: { username: 'W' }, black: { username: 'B' }, result: '*', startFen, moves, fens };
  const report: GameReport = { gameId: 't', moves: [analysis], positions, white: summary, black: summary, progress: 1, complete: true, scoringVersion: 1 };
  return { game, report, ply };
}

const outputs: Explanation[] = [];
function explain(spec: Spec): Explanation {
  const { game, report, ply } = build(spec);
  const e = explainMove(game, report, ply);
  outputs.push(e);
  return e;
}

beforeEach(() => clearExplainCache());

describe('explainMove: what went wrong', () => {
  it('allowed mate in 2 (Black moves)', () => {
    const e = explain({
      fen: '4r1k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
      moves: ['Re2'],
      label: 'blunder',
      before: [{ pv: ['g8f8', 'g1f1'], score: 0 }],
      after: { pv: ['a1a8', 'e2e8', 'a8e8'], score: 'M2' },
      expectedBefore: 0.5,
      expectedAfter: 0,
    });
    expect(e.text).toBe('This allows mate in 2, starting with Ra8+. Kf8 was better.');
    expect(e.line).toEqual(['Ra8+', 'Re8', 'Rxe8#']);
  });

  it('allowed mate in 1 (White moves, fool’s mate)', () => {
    const e = explain({
      moves: ['f3', 'e5', 'g4'],
      label: 'blunder',
      before: [{ pv: ['e2e4', 'b8c6'], score: -30 }],
      after: { pv: ['d8h4'], score: '-M1' },
      expectedBefore: 0.45,
      expectedAfter: 0,
    });
    expect(e.text).toBe('This allows mate in 1: Qh4#. e4 was better.');
    expect(e.line).toEqual(['Qh4#']);
  });

  it('missed mate (White and Black)', () => {
    const w = explain({
      fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
      moves: ['Kf1'],
      label: 'mistake',
      before: [{ pv: ['a1a8'], score: 'M1' }],
      after: { pv: ['g8f8', 'a1a7'], score: 500 },
      expectedBefore: 1,
      expectedAfter: 0.85,
    });
    expect(w.text).toBe('This misses mate in 1. Ra8# was checkmate.');
    const b = explain({
      fen: 'r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1',
      moves: ['Kf8'],
      label: 'mistake',
      before: [{ pv: ['a8a1'], score: '-M1' }],
      after: { pv: ['g1f1', 'a8a2'], score: -500 },
      expectedBefore: 1,
      expectedAfter: 0.85,
    });
    expect(b.text).toBe('This misses mate in 1. Ra1# was checkmate.');
  });

  it('moved piece left hanging (White)', () => {
    const e = explain({
      fen: '4k3/8/4p3/8/8/2N5/8/4K3 w - - 0 1',
      moves: ['Nd5'],
      label: 'blunder',
      before: [{ pv: ['e1d2', 'e8d7', 'd2e3', 'd7d6'], score: 0 }],
      after: { pv: ['e6d5', 'e1d2', 'e8d7', 'd2d3'], score: -300 },
    });
    expect(e.text).toBe('This puts the knight on d5 where exd5 takes it for free. Kd2 was better.');
    expect(e.line?.[0]).toBe('exd5');
  });

  it('piece left behind hanging (Black)', () => {
    const e = explain({
      fen: '3qk3/8/8/8/3n4/8/8/3QK3 b - - 0 1',
      moves: ['Qa8'],
      label: 'mistake',
      before: [{ pv: ['d4e6', 'd1d8', 'e8d8', 'e1e2'], score: 0 }],
      after: { pv: ['d1d4', 'e8f7', 'e1f2', 'f7g6'], score: 900 },
    });
    expect(e.text).toBe('This leaves the knight on d4 hanging: Qxd4 takes it. Ne6 was better.');
  });

  it('lost material along the refutation (White)', () => {
    const e = explain({
      fen: '4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1',
      moves: ['Nxe5'],
      label: 'mistake',
      before: [{ pv: ['e1e2', 'e8e7', 'e2e3', 'e7e6'], score: 0 }],
      after: { pv: ['d6e5', 'e1e2', 'e8e7', 'e2e3'], score: -200 },
    });
    expect(e.text).toBe('This loses a knight for a pawn after dxe5. Ke2 was better.');
    expect(e.line).toEqual(['dxe5', 'Ke2', 'Ke7', 'Ke3']);
  });

  it('lost material along the refutation (Black)', () => {
    const e = explain({
      fen: '4k3/8/8/3r4/8/8/3P4/4K3 b - - 0 1',
      moves: ['Rxd2'],
      label: 'blunder',
      before: [{ pv: ['e8e7', 'e1e2', 'e7e6', 'e2e3'], score: -300 }],
      after: { pv: ['e1d2', 'e8e7', 'd2e3', 'e7e6'], score: 0 },
    });
    expect(e.text).toBe('This loses a rook for a pawn after Kxd2. Ke7 was better.');
  });

  it('allowed fork by the reply (White)', () => {
    const e = explain({
      fen: '4k3/8/8/8/1n6/8/8/R2BK3 w - - 0 1',
      moves: ['Bf3'],
      label: 'blunder',
      before: [{ pv: ['e1e2', 'e8e7', 'a1a4', 'b4c6'], score: 200 }],
      after: { pv: ['b4c2', 'e1d2', 'c2a1', 'd2c3'], score: -100 },
    });
    expect(e.text).toBe('This allows a fork: Nc2+ attacks the king and the rook at once. Ke2 was better.');
  });

  it('missed winning capture (White and Black)', () => {
    const w = explain({
      fen: '4k3/8/8/3r4/8/8/Q7/4K3 w - - 0 1',
      moves: ['Ke2'],
      label: 'mistake',
      before: [{ pv: ['a2d5', 'e8e7', 'd5e4', 'e7d6'], score: 900 }],
      after: { pv: ['d5d8', 'e2e3', 'e8f7', 'a2a7'], score: 400 },
      expectedBefore: 0.95,
      expectedAfter: 0.8,
    });
    expect(w.text).toBe('This misses a winning capture: Qxd5 wins a rook.');
    expect(w.line?.[0]).toBe('Qxd5');
    const b = explain({
      fen: '4k3/q7/8/8/3R4/8/8/4K3 b - - 0 1',
      moves: ['Ke7'],
      label: 'mistake',
      before: [{ pv: ['a7d4', 'e1e2', 'd4e4', 'e2d2'], score: -900 }],
      after: { pv: ['d4d1', 'e7e6', 'e1e2', 'a7a2'], score: -400 },
    });
    expect(b.text).toBe('This misses a winning capture: Qxd4 wins a rook.');
  });

  it('missed fork (White)', () => {
    const e = explain({
      fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
      moves: ['Ke2'],
      label: 'mistake',
      before: [{ pv: ['b5c7', 'e8d7', 'c7a8', 'd7c8'], score: 500 }],
      after: { pv: ['e8d7', 'e2e3', 'd7c6', 'b5d4'], score: 0 },
    });
    expect(e.text).toBe('This misses a fork: Nc7+ attacks the king and the rook at once.');
  });

  it('missed pin (White)', () => {
    const e = explain({
      fen: '4k3/3r4/8/8/8/8/8/4KB2 w - - 0 1',
      moves: ['Kf2'],
      label: 'mistake',
      before: [{ pv: ['f1b5', 'e8e7', 'b5d7', 'e7d7'], score: 200 }],
      after: { pv: ['d7d2', 'f2e3', 'd2a2', 'f1c4'], score: -100 },
    });
    expect(e.text).toBe('This misses a pin: Bb5 pins the rook to the king.');
  });

  it('missed skewer (Black)', () => {
    const e = explain({
      fen: '1r6/7k/8/8/8/3K4/8/3Q4 b - - 0 1',
      moves: ['Kg7'],
      label: 'mistake',
      before: [{ pv: ['b8d8', 'd3e2', 'd8d1', 'e2d1'], score: -400 }],
      after: { pv: ['d1d7', 'g7f6', 'd3e3', 'b8b3'], score: 800 },
    });
    expect(e.text).toBe('This misses a skewer: Rd8+ hits the king and then the queen behind it.');
  });

  it('evaluation swing with no proven reason gives the line', () => {
    const e = explain({
      moves: ['f3'],
      label: 'inaccuracy',
      before: [{ pv: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4'], score: 30 }],
      after: { pv: ['e7e5', 'e2e4', 'g8f6'], score: -40 },
      expectedBefore: 0.6,
      expectedAfter: 0.35,
    });
    expect(e.text).toBe('This lets Black take over: the position goes from slightly better for White to slightly better for Black. e4 was better.');
    expect(e.line).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
  });

  it('small swing inside an equal position', () => {
    const e = explain({
      moves: ['e4', 'f6'],
      label: 'inaccuracy',
      before: [{ pv: ['e7e5', 'g1f3'], score: 30 }],
      after: { pv: ['d2d4', 'e7e5'], score: 90 },
      expectedBefore: 0.48,
      expectedAfter: 0.44,
    });
    expect(e.text).toBe('This gives White easier play. e5 was better.');
  });

  it('miss names what was missed', () => {
    const e = explain({
      fen: '4k3/8/8/3r4/8/8/Q7/4K3 w - - 0 1',
      moves: ['Ke2'],
      label: 'miss',
      before: [{ pv: ['a2d5', 'e8e7', 'd5e4', 'e7d6'], score: 900 }],
      after: { pv: ['d5d8', 'e2e3', 'e8f7', 'a2a7'], score: 0 },
      expectedBefore: 0.95,
      expectedAfter: 0.5,
    });
    expect(e.text).toBe('Misses a chance to win: Qxd5 wins a rook.');
  });
});

describe('explainMove: good and special moves', () => {
  it('book move with the opening name', () => {
    const e = explain({ moves: ['d4'], label: 'book', before: [{ pv: ['d2d4'], score: 30 }], after: { pv: ['d7d5'], score: 25 }, openingName: "Queen's Pawn Game" });
    expect(e).toEqual({ text: "A known opening move (Queen's Pawn Game)." });
  });

  it('forced move', () => {
    const e = explain({ fen: '7k/8/8/8/8/8/1r6/K7 w - - 0 1', moves: ['Kxb2'], label: 'forced', before: [{ pv: ['a1b2'], score: 0 }], after: { pv: [], score: 0 } });
    expect(e.text).toBe('The only legal move.');
  });

  it('best move: neutral sentence with the line', () => {
    const e = explain({
      moves: ['e4'],
      label: 'best',
      before: [{ pv: ['e2e4', 'e7e5', 'g1f3'], score: 30 }],
      after: { pv: ['e7e5', 'g1f3', 'b8c6'], score: 30 },
      expectedBefore: 0.52,
      expectedAfter: 0.52,
    });
    expect(e.text).toBe('e4 keeps the balance.');
    expect(e.line).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('best move that wins material says so', () => {
    const e = explain({
      fen: '4k3/8/8/3r4/8/8/Q7/4K3 w - - 0 1',
      moves: ['Qxd5'],
      label: 'best',
      before: [{ pv: ['a2d5', 'e8e7', 'd5e4', 'e7d6'], score: 900 }],
      after: { pv: ['e8e7', 'd5e4', 'e7d6'], score: 900 },
      expectedBefore: 0.97,
      expectedAfter: 0.97,
    });
    expect(e.text).toBe('Qxd5 wins a rook.');
  });

  it('a recapture is not called winning material', () => {
    const e = explain({
      fen: '4k3/8/8/3r4/8/8/3R4/4K3 b - - 0 1',
      moves: ['Rxd2', 'Kxd2'],
      label: 'best',
      before: [{ pv: ['e1d2', 'e8e7'], score: 0 }],
      after: { pv: ['e8e7', 'd2e3'], score: 0 },
    });
    expect(e.text).toBe('Kxd2 takes back the rook.');
  });

  it('excellent move that is not the first choice', () => {
    const e = explain({
      moves: ['d4'],
      label: 'excellent',
      before: [{ pv: ['e2e4', 'e7e5'], score: 30 }],
      after: { pv: ['d7d5', 'c2c4'], score: 25 },
      expectedBefore: 0.52,
      expectedAfter: 0.51,
    });
    expect(e.text).toBe('d4 keeps the balance. e4 was slightly better.');
  });

  it('great move: the only move that keeps the advantage', () => {
    const e = explain({
      fen: '4k3/8/8/3r4/8/8/Q7/4K3 w - - 0 1',
      moves: ['Kf2'],
      label: 'great',
      before: [{ pv: ['e1f2', 'e8e7'], score: 120 }, { pv: ['e1e2', 'e8e7'], score: 0 }],
      after: { pv: ['e8e7', 'f2e3'], score: 120 },
      expectedBefore: 0.62,
      expectedAfter: 0.62,
    });
    expect(e.text).toBe('Kf2 is the only move that keeps the advantage.');
  });

  it('great move in an equal position holds the balance', () => {
    const e = explain({
      fen: '4k3/8/8/3r4/8/8/Q7/4K3 w - - 0 1',
      moves: ['Kf2'],
      label: 'great',
      before: [{ pv: ['e1f2', 'e8e7'], score: 0 }, { pv: ['e1e2', 'e8e7'], score: -200 }],
      after: { pv: ['e8e7', 'f2e3'], score: 0 },
      expectedBefore: 0.5,
      expectedAfter: 0.5,
    });
    expect(e.text).toBe('Kf2 is the only move that holds the balance.');
  });

  it('a slower mate is not called a missed mate', () => {
    const e = explain({
      fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
      moves: ['Kf1'],
      label: 'inaccuracy',
      before: [{ pv: ['a1a8'], score: 'M1' }],
      after: { pv: ['h7h6', 'a1a8', 'g8h7'], score: 'M3' },
      expectedBefore: 1,
      expectedAfter: 0.99,
    });
    expect(e.text).toBe('This still mates, but more slowly. Ra8# was checkmate.');
  });

  it('brilliant: sacrifice where taking allows mate', () => {
    const e = explain({
      fen: 'q3r1k1/3R1ppp/8/1Qp5/5P2/2p4P/P4PP1/5RK1 w - - 0 25',
      moves: ['Ra7'],
      label: 'brilliant',
      before: [{ pv: ['d7a7', 'a8b8', 'b5b8', 'e8b8'], score: 700 }],
      after: { pv: ['a8b8', 'b5b8', 'e8b8', 'a7c7'], score: 700 },
      expectedBefore: 0.86,
      expectedAfter: 0.86,
    });
    expect(e.text).toBe('Sacrifices the rook: taking it allows mate.');
  });

  it('brilliant without a proven reason stays modest', () => {
    const e = explain({
      fen: '4k3/8/4p3/8/8/2N5/8/4K3 w - - 0 1',
      moves: ['Nd5'],
      label: 'brilliant',
      before: [{ pv: ['c3d5', 'e8d7'], score: 50 }],
      after: { pv: ['e8d7', 'd5f4'], score: 50 },
    });
    expect(e.text).toBe('A strong sacrifice of the knight.');
  });

  it('checkmate delivered', () => {
    const e = explain({ moves: ['f3', 'e5', 'g4', 'Qh4#'], label: 'best', before: [{ pv: ['d8h4'], score: '-M1' }] });
    expect(e).toEqual({ text: 'Checkmate.' });
  });
});

describe('explainMove: missing data', () => {
  it('a ply that is not analysed yet', () => {
    const { game, report } = build({ moves: ['e4', 'e5'], label: 'best', before: [{ pv: ['e7e5'], score: 30 }] });
    const e = explainMove(game, report, 0);
    expect(e).toEqual({ text: 'Still analysing this move.' });
    expect(explainMove(game, report, 7)).toEqual({ text: 'Still analysing this move.' });
    outputs.push(e);
  });

  it('a mistake whose positions are not in the report yet', () => {
    const e = explain({ moves: ['f3'], label: 'mistake', before: [{ pv: ['e2e4'], score: 30 }], expectedBefore: 0.6, expectedAfter: 0.45, noPositions: true });
    expect(e.text).toBe('The position goes from slightly better for White to equal. e4 was better.');
    expect(e.line).toBeUndefined();
  });

  it('a best move without positions', () => {
    const e = explain({ moves: ['e4'], label: 'best', before: [{ pv: ['e2e4'], score: 30 }], noPositions: true });
    expect(e.text).toBe('e4 keeps the balance.');
  });
});

describe('explainMove: whole games', () => {
  it('explains every move of a game built by the real scoring, also while it is partly analysed', () => {
    const g = parseGame(REFERENCE_PGN);
    const evals = evalsFor(g);
    const partial = buildReport(g, evals.map((e, i) => (i < 20 ? e : undefined)), { gameId: 'p' });
    for (const m of g.moves) {
      const e = explainMove(g, partial, m.ply);
      if (m.ply >= 20) expect(e.text).toBe('Still analysing this move.');
      outputs.push(e);
    }
    const full = buildReport(g, evals, { gameId: 'f' });
    for (const m of g.moves) outputs.push(explainMove(g, full, m.ply));
    expect(explainMove(g, full, g.moves.length - 1).text).toBe('Checkmate.');
  });
});

describe('explainMove: style', () => {
  it('uses at most two sentences and no technical words', () => {
    expect(outputs.length).toBeGreaterThan(20);
    for (const e of outputs) {
      const sentences = e.text.split(/(?<=[.!?])\s+/).filter(Boolean);
      expect(sentences.length, e.text).toBeLessThanOrEqual(2);
      expect(e.text, e.text).not.toMatch(/centipawn|\bcp\b|\beval|depth|\bPV\b|\bSEE\b|\bUCI\b|engine|static exchange/i);
      expect(e.line?.length ?? 0).toBeLessThanOrEqual(6);
    }
  });

  it('is fast and caches', () => {
    const { game, report, ply } = build({
      fen: '4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1',
      moves: ['Nxe5'],
      label: 'mistake',
      before: [{ pv: ['e1e2', 'e8e7', 'e2e3', 'e7e6'], score: 0 }],
      after: { pv: ['d6e5', 'e1e2', 'e8e7', 'e2e3'], score: -200 },
    });
    const first = explainMove(game, report, ply);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) expect(explainMove(game, report, ply)).toBe(first);
    expect((performance.now() - t0) / 200).toBeLessThan(2);
  });
});
