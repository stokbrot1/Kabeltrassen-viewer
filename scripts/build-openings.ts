/**
 * Builds src/scoring/openings.json from the CC0 lichess-org/chess-openings data.
 *
 *   npx tsx scripts/build-openings.ts            (downloads the five TSV files)
 *   npx tsx scripts/build-openings.ts <dir>      (reads a.tsv..e.tsv from <dir>)
 *
 * Output: { names: string[], book: { [key]: nameIndex } } where key is
 * bookKey(fen): a 53-bit hash of the first four FEN fields (see src/scoring/book.ts).
 * Every position along every named line is book; a position without its own name gets the name of the deepest named
 * position before it on that line. Exact names always win over inherited ones.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { bookKey, epdOf } from '../src/scoring/book';

const BASE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';
const FILES = ['a', 'b', 'c', 'd', 'e'];
const OUT = new URL('../src/scoring/openings.json', import.meta.url);

async function load(dir: string | undefined): Promise<string[]> {
  const texts: string[] = [];
  for (const f of FILES) {
    if (dir) texts.push(readFileSync(join(dir, `${f}.tsv`), 'utf8'));
    else {
      const res = await fetch(`${BASE}${f}.tsv`);
      if (!res.ok) throw new Error(`${f}.tsv: HTTP ${res.status}`);
      texts.push(await res.text());
    }
  }
  return texts;
}

async function main() {
  const texts = await load(process.argv[2]);
  const rows: Array<{ name: string; sans: string[] }> = [];
  for (const t of texts) {
    for (const line of t.split('\n').slice(1)) {
      const [, name, pgn] = line.split('\t');
      if (!name || !pgn) continue;
      const sans = pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/);
      rows.push({ name: name.trim(), sans });
    }
  }
  const exact = new Map<string, string>();
  const lines: string[][] = [];
  for (const r of rows) {
    const c = new Chess();
    const epds: string[] = [];
    for (const san of r.sans) {
      c.move(san);
      epds.push(epdOf(c.fen()));
    }
    const last = epds[epds.length - 1];
    if (!last) continue;
    // Shortest line wins for a name collision on the same position (lichess convention).
    if (!exact.has(last)) exact.set(last, r.name);
    lines.push(epds);
  }
  const all = new Map<string, string>(exact);
  for (const epds of lines) {
    let current: string | undefined;
    for (const e of epds) {
      const own = exact.get(e);
      if (own) current = own;
      if (!all.has(e) && current) all.set(e, current);
    }
  }
  const names = [...new Set(all.values())].sort();
  const idx = new Map(names.map((n, i) => [n, i]));
  const book: Record<string, number> = {};
  for (const [e, n] of [...all.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const key = bookKey(e);
    if (key in book) throw new Error(`hash collision: ${e}`);
    book[key] = idx.get(n)!;
  }
  const json = JSON.stringify({ source: 'lichess-org/chess-openings (CC0)', names, book });
  writeFileSync(OUT, json);
  console.log(`${rows.length} lines, ${names.length} names, ${all.size} positions (${exact.size} named), ${(json.length / 1024).toFixed(0)} KB`);
}

void main();
