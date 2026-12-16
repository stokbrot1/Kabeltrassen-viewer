import { describe, expect, it } from 'vitest';
import { selectPass2 } from './pass2';
import { ev, evalsFor, game } from './testHelpers';

describe('selectPass2', () => {
  it('nothing to do in a calm game where every move is the engine move', () => {
    const g = game('1. Nf3 Nf6 2. g3 g6');
    expect(selectPass2(g, evalsFor(g))).toEqual([]);
  });
  it('picks both positions of a move that lost ≥ 0.05', () => {
    const g = game('1. Nf3 Nf6 2. g3 g6');
    const pos = evalsFor(g, [0, 0, 0, 0, 0]);
    pos[2] = ev(g.fens[2]!, [['d2d4', 0], ['b1c3', -10]]); // g3 is not the engine move...
    pos[3] = ev(g.fens[3]!, [['g7g6', -250]]); // ...and costs 2.5 pawns
    pos[4] = ev(g.fens[4]!, [['d2d4', -250]]);
    expect(selectPass2(g, pos)).toEqual([2, 3]);
  });
  it('never returns terminal positions or unevaluated moves', () => {
    const g = game('1. f3 e5 2. g4 Qh4#');
    const pos = evalsFor(g);
    pos[3] = ev(g.fens[3]!, [['d8h4', '-M1'], ['b8c6', 0]]); // Great candidate: alternative far worse
    pos[4] = ev(g.fens[4]!, []);
    const picked = selectPass2(g, pos);
    expect(picked).toContain(3);
    expect(picked).not.toContain(4);
    expect(selectPass2(g, [pos[0]])).toEqual([]);
  });
});
