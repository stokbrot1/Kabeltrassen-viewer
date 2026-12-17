/** Opening trees: lines, my positions, keys. Pure. */
import { Chess } from 'chess.js';
import { epdOf, hash53 } from '../scoring/book';
import type { OpeningNode, OpeningTree } from './types';

export interface LineMove {
  uci: string;
  san: string;
  /** Position before the move. */
  fenBefore: string;
  /** Position after the move. */
  fenAfter: string;
  /** True when this is a move of the side the learner plays. */
  mine: boolean;
  /** Schedule key of the position before the move (only used when mine). */
  key: string;
  name?: string;
}

export interface Line {
  /** Stable id: a hash of the moves. */
  id: string;
  moves: LineMove[];
}

export function positionKey(treeId: string, fen: string): string {
  return `${treeId}:${hash53(epdOf(fen)).toString(36)}`;
}

export function toMove(fen: string): 'white' | 'black' {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/** All root-to-leaf lines, main line first (children keep the catalogue order). */
export function enumerateLines(tree: OpeningTree): Line[] {
  const out: Line[] = [];
  const walk = (nodes: OpeningNode[], fen: string, acc: LineMove[]) => {
    for (const n of nodes) {
      const c = new Chess(fen);
      let m;
      try {
        m = c.move({ from: n.uci.slice(0, 2), to: n.uci.slice(2, 4), ...(n.uci.length > 4 ? { promotion: n.uci[4]! } : {}) });
      } catch {
        continue; // a broken node must not break the screen
      }
      const mine = toMove(fen) === tree.color;
      const move: LineMove = { uci: n.uci, san: m.san, fenBefore: fen, fenAfter: c.fen(), mine, key: positionKey(tree.id, fen), ...(n.name ? { name: n.name } : {}) };
      const next = [...acc, move];
      if (n.children.length) walk(n.children, c.fen(), next);
      else out.push({ id: hash53(next.map((x) => x.uci).join(' ')).toString(36), moves: next });
    }
  };
  walk(tree.root, new Chess().fen(), []);
  return out;
}

/** Keys of every position where the learner moves, once each. */
export function myKeys(lines: Line[]): string[] {
  const set = new Set<string>();
  for (const l of lines) for (const m of l.moves) if (m.mine) set.add(m.key);
  return [...set];
}

/** The name of the opening at the end of a line (last named node). */
export function lineName(line: Line): string | undefined {
  for (let i = line.moves.length - 1; i >= 0; i--) if (line.moves[i]!.name) return line.moves[i]!.name;
  return undefined;
}
