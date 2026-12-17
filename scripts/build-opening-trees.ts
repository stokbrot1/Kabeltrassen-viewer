/**
 * Builds `public/openings/` from `scripts/openings-catalogue.ts`:
 *  - every line is replayed with chess.js (an illegal move stops the build),
 *  - the lines of one opening are merged into a tree,
 *  - the learner's side must have exactly one move per position (a conflict stops the build),
 *  - every move of the learner's side is checked with Stockfish (a loss above 0.05 expected points
 *    stops the build), moves of the other side are only reported when they look weak.
 *  - traps (`scripts/traps-catalogue.ts`) allow 0.15 for my moves (some traps start from a
 *    slightly dubious gambit). Every trap line must end clearly better for me (at least 0.6 expected
 *    points: the lines where the opponent defends best) and one line per trap clearly won (mate, or
 *    at least 0.8).
 *
 *   npx tsx scripts/build-opening-trees.ts [--no-engine]
 *
 * Run by hand; the output is committed.
 */
import { Chess } from 'chess.js';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createNodeEngine } from '../src/engine/nodeEngine';
import { EnginePool, type SearchResult } from '../src/engine/pool';
import { bookKey, bookName, loadBook } from '../src/scoring/book';
import { expectedFromScore } from '../src/scoring/winChance';
import type { OpeningNode, OpeningTree } from '../src/train/types';
import { CATALOGUE, type CatalogueEntry } from './openings-catalogue';
import { TRAPS } from './traps-catalogue';

await loadBook();

const OUT = path.resolve('public/openings');
const NODES = 300_000;
const RATING = 1500;
const MY_MAX_LOSS = 0.05;
const THEIR_WARN_LOSS = 0.15;
const TRAP_MAX_LOSS = 0.15;
const TRAP_MIN_END = 0.6;
const TRAP_MIN_BEST = 0.8;
const ALL: CatalogueEntry[] = [...CATALOGUE, ...TRAPS];
const isTrap = new Set(TRAPS.map((t) => t.id));
/** Trap lines: the final position of every line, to check that it is won. */
const ends = new Map<string, { fen: string; where: string }[]>();
const useEngine = !process.argv.includes('--no-engine');

interface Check {
  fenBefore: string;
  uci: string;
  san: string;
  mine: boolean;
  where: string;
}

function buildTree(e: CatalogueEntry, checks: Check[]): OpeningTree {
  const root: OpeningNode[] = [];
  const lineEnds: { fen: string; where: string }[] = [];
  ends.set(e.id, lineEnds);
  const mineAt = new Map<string, string>(); // position key → my uci
  e.lines.forEach((line, li) => {
    const chess = new Chess();
    let siblings = root;
    let parentName: string | undefined;
    line.split(' ').forEach((san, ply) => {
      const fenBefore = chess.fen();
      let m;
      try {
        m = chess.move(san);
      } catch {
        throw new Error(`${e.id} line ${li + 1}: illegal move ${san} at ply ${ply + 1} (${fenBefore})`);
      }
      const uci = m.from + m.to + (m.promotion ?? '');
      const mine = (ply % 2 === 0) === (e.color === 'white');
      if (mine) {
        const key = bookKey(fenBefore);
        const prev = mineAt.get(key);
        if (prev && prev !== uci) throw new Error(`${e.id} line ${li + 1}: two different moves of mine in one position (${prev} and ${uci}) at ply ${ply + 1}`);
        mineAt.set(key, uci);
      }
      let node = siblings.find((n) => n.uci === uci);
      if (!node) {
        node = { uci, san: m.san, children: [] };
        const name = bookName(chess.fen());
        if (name && name !== parentName) node.name = name;
        siblings.push(node);
        checks.push({ fenBefore, uci, san: m.san, mine, where: `${e.id} line ${li + 1} ply ${ply + 1}` });
      }
      if (node.name) parentName = node.name;
      siblings = node.children;
    });
    lineEnds.push({ fen: chess.fen(), where: `${e.id} line ${li + 1}` });
  });
  return { id: e.id, name: e.name, color: e.color, idea: e.idea, keyIdeas: e.keyIdeas, root };
}

function countLines(nodes: OpeningNode[]): number {
  return nodes.reduce((a, n) => a + (n.children.length ? countLines(n.children) : 1), 0);
}
function myPositions(nodes: OpeningNode[], color: 'white' | 'black', fen = new Chess().fen(), ply = 0, out = new Set<string>()): Set<string> {
  for (const n of nodes) {
    if ((ply % 2 === 0) === (color === 'white')) out.add(bookKey(fen));
    const c = new Chess(fen);
    c.move({ from: n.uci.slice(0, 2), to: n.uci.slice(2, 4), ...(n.uci.length > 4 ? { promotion: n.uci[4]! } : {}) });
    myPositions(n.children, color, c.fen(), ply + 1, out);
  }
  return out;
}

const checks = new Map<string, Check[]>();
const trees = ALL.map((e) => {
  const c: Check[] = [];
  checks.set(e.id, c);
  return buildTree(e, c);
});

let failed = 0;
let checked = 0;
if (useEngine) {
  const pool = new EnginePool(createNodeEngine, 3);
  const cache = new Map<string, Promise<SearchResult>>();
  const search = (fen: string) => {
    let p = cache.get(fen);
    if (!p) cache.set(fen, (p = pool.search({ fen, nodes: NODES, multipv: 1 }, { priority: 'pass1' })));
    return p;
  };
  const toMove = (fen: string) => (fen.split(' ')[1] === 'b' ? 'black' : 'white') as 'white' | 'black';
  for (const tree of trees) {
    const list = checks.get(tree.id)!;
    await Promise.all(
      list.map(async (c) => {
        const mover = toMove(c.fenBefore);
        const after = new Chess(c.fenBefore);
        after.move({ from: c.uci.slice(0, 2), to: c.uci.slice(2, 4), ...(c.uci.length > 4 ? { promotion: c.uci[4]! } : {}) });
        if (after.isCheckmate()) {
          checked++;
          return;
        }
        const [b, a] = await Promise.all([search(c.fenBefore), search(after.fen())]);
        const sb = b.lines[0]?.score;
        const sa = a.lines[0]?.score;
        if (!sb || !sa) {
          console.log(`warn  ${c.where}: no engine score, not checked`);
          return;
        }
        checked++;
        const before = expectedFromScore(sb, mover, mover, RATING);
        const afterE = expectedFromScore(sa, mover, mover === 'white' ? 'black' : 'white', RATING);
        const loss = before - afterE;
        if (c.mine && loss > (isTrap.has(tree.id) ? TRAP_MAX_LOSS : MY_MAX_LOSS)) {
          failed++;
          console.log(`FAIL  ${c.where}: ${c.san} loses ${loss.toFixed(3)} (best ${b.lines[0]!.pv[0]})`);
        } else if (!c.mine && loss > THEIR_WARN_LOSS) {
          console.log(`warn  ${c.where}: opponent move ${c.san} loses ${loss.toFixed(3)}`);
        }
      }),
    );
    if (!isTrap.has(tree.id)) continue;
    let bestEnd = 0;
    for (const end of ends.get(tree.id) ?? []) {
      const pos = new Chess(end.fen);
      const mover = toMove(end.fen);
      if (pos.isCheckmate()) {
        if (mover === tree.color) {
          failed++;
          console.log(`FAIL  ${end.where}: ends with me mated`);
        } else bestEnd = 1;
        continue;
      }
      const sc = (await search(end.fen)).lines[0]?.score;
      const mine = sc ? expectedFromScore(sc, tree.color, mover, RATING) : 0;
      bestEnd = Math.max(bestEnd, mine);
      const shown = !sc ? '?' : sc.kind === 'mate' ? `mate ${sc.value}` : `${(sc.value / 100).toFixed(1)}`;
      console.log(`trap  ${end.where}: ends at ${mine.toFixed(2)} for me (white ${shown})`);
      if (mine < TRAP_MIN_END) {
        failed++;
        console.log(`FAIL  ${end.where}: not clearly better at the end`);
      }
    }
    if (bestEnd < TRAP_MIN_BEST) {
      failed++;
      console.log(`FAIL  ${tree.id}: no line ends clearly won`);
    }
  }
  pool.dispose();
  console.log(`engine-checked ${checked} moves`);
}
if (failed) {
  console.error(`${failed} move(s) of the learner's side are too weak: fix the catalogue.`);
  process.exit(1);
}

await mkdir(OUT, { recursive: true });
for (const f of await readdir(OUT)) await rm(path.join(OUT, f), { recursive: true, force: true });
const index = [];
for (const t of trees) {
  await writeFile(path.join(OUT, `${t.id}.json`), JSON.stringify(t));
  const first: string[] = [];
  let level = t.root;
  while (level[0] && first.length < 6) {
    first.push(level[0].san);
    level = level[0].children;
  }
  index.push({ id: t.id, name: t.name, color: t.color, ...(isTrap.has(t.id) ? { trap: true } : {}), idea: t.idea, lines: countLines(t.root), positions: myPositions(t.root, t.color).size, start: first.join(' ') });
}
await writeFile(path.join(OUT, 'index.json'), JSON.stringify(index));
console.log(index.map((i) => `${i.id}: ${i.lines} lines, ${i.positions} of my positions`).join('\n'));
