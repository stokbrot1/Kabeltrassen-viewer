/**
 * Accuracy calibration against chess.com's accuracies from the public API
 * (calibration/api/<account>.json, collected with scripts/fetch-calibration-games.mjs).
 *
 *   npx tsx scripts/calibrate.ts --api                    evaluate (cached), score, print + write RESULTS-API section
 *   npx tsx scripts/calibrate.ts --api --set accuracy.b=0.04   try values (no files written)
 *   npx tsx scripts/calibrate.ts --api --tune             coordinate search on TRAIN only (prints, writes nothing)
 *   options: --threads 4
 *            --extra   also score the held-out games in calibration/api/extra.json (never tuned on)
 *
 * Game selection and split (fixed before any tuning):
 *   - the 17 newest games of julian_nds, the 17 newest of stokbrot, the 16 newest of magnuscarlsen
 *     (the files are newest first), concatenated in that order -> index 0..49;
 *   - index mod 10 in {2, 5, 8} -> TEST (15 games), the rest -> TRAIN (35 games);
 *   - skipped: fewer than 8 plies, no decisive/drawn result ("*"), unparsable PGN.
 * Evaluations are the real app pipeline (pass 1: 100k nodes MultiPV 2 on every position, then
 * selectPass2 + 1.5M nodes), cached in calibration/cache/api-<n>-<nodes>.json.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { createNodeEngine } from '../src/engine/nodeEngine';
import { parsePgn } from '../src/game/pgn';
import type { ParsedGame, PositionEval } from '../src/shared/types';
import { buildReport } from '../src/scoring/buildReport';
import { SCORING_CONFIG, type ScoringConfig } from '../src/scoring/config';
import { selectPass2 } from '../src/scoring/pass2';
import { loadBook } from '../src/scoring/book';

await loadBook();

const ROOT = new URL('..', import.meta.url).pathname;
const CACHE = join(ROOT, 'calibration/cache');
const MULTIPV = 2;
const PASS1 = 100_000;
const PASS2 = 1_500_000;
const argv = process.argv.slice(2);
const argVal = (n: string) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const threads = Number(argVal('--threads') ?? 4);
const sets = argv.flatMap((a, i) => (a === '--set' && argv[i + 1] ? [argv[i + 1]!] : []));

const ACCOUNTS: Array<[string, number]> = [['julian_nds', 17], ['stokbrot', 17], ['magnuscarlsen', 16]];

interface ApiGame { url: string; time_class: string; white: { username: string; rating: number }; black: { username: string; rating: number }; accuracies: { white: number; black: number }; pgn: string }
interface Item { index: number; account: string; split: 'train' | 'test' | 'holdout'; api: ApiGame; game: ParsedGame; id: string }

export function setPath(cfg: ScoringConfig, path: string, value: number): void {
  const keys = path.split('.');
  let o = cfg as unknown as Record<string, unknown>;
  for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
  const last = keys[keys.length - 1]!;
  if (typeof o[last] !== 'number') throw new Error(`unknown numeric config ${path}`);
  o[last] = value;
}
const clone = () => structuredClone(SCORING_CONFIG) as ScoringConfig;

function loadItems(skipped: string[]): Item[] {
  const items: Item[] = [];
  let index = 0;
  for (const [account, n] of ACCOUNTS) {
    const games = (JSON.parse(readFileSync(join(ROOT, `calibration/api/${account}.json`), 'utf8')) as ApiGame[]).slice(0, n);
    for (const api of games) {
      const idx = index++;
      const id = `api-${String(idx).padStart(2, '0')}`;
      const label = `${id} ${account} ${api.url.split('/').pop()}`;
      if (/\[Result "\*"\]/.test(api.pgn)) { skipped.push(`${label}: no result`); continue; }
      const p = parsePgn(api.pgn);
      if (!p.ok) { skipped.push(`${label}: PGN ${p.reason}`); continue; }
      if (p.game.moves.length < 8) { skipped.push(`${label}: only ${p.game.moves.length} plies`); continue; }
      items.push({ index: idx, account, split: [2, 5, 8].includes(idx % 10) ? 'test' : 'train', api, game: p.game, id });
    }
  }
  if (argv.includes('--extra')) {
    // Held-out set (calibration/api/extra.json, scripts/fetch-extra-games.mjs): never used for tuning.
    const extra = JSON.parse(readFileSync(join(ROOT, 'calibration/api/extra.json'), 'utf8')) as ApiGame[];
    extra.forEach((api, idx) => {
      const id = `extra-${String(idx).padStart(2, '0')}`;
      const label = `${id} ${api.url.split('/').pop()}`;
      if (/\[Result "\*"\]/.test(api.pgn)) { skipped.push(`${label}: no result`); return; }
      const p = parsePgn(api.pgn);
      if (!p.ok) { skipped.push(`${label}: PGN ${p.reason}`); return; }
      if (p.game.moves.length < 8) { skipped.push(`${label}: only ${p.game.moves.length} plies`); return; }
      items.push({ index: idx, account: 'extra', split: 'holdout', api, game: p.game, id });
    });
  }
  return items;
}

/* ---------------- engine ---------------- */
function terminal(fen: string, pass: 1 | 2): PositionEval | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { fen, lines: [], score: { kind: 'mate', value: 0 }, terminal: 'checkmate', nodes: 0, depth: 0, pass };
  if (c.isStalemate()) return { fen, lines: [], score: { kind: 'cp', value: 0 }, terminal: 'stalemate', nodes: 0, depth: 0, pass };
  if (c.isInsufficientMaterial()) return { fen, lines: [], score: { kind: 'cp', value: 0 }, terminal: 'draw', nodes: 0, depth: 0, pass };
  return null;
}
type Cache = { data: (PositionEval | null)[]; save: () => void };
function loadCache(id: string, nodes: number, size: number): Cache {
  const file = join(CACHE, `${id}-${nodes}.json`);
  const data: (PositionEval | null)[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  while (data.length < size) data.push(null);
  return { data, save: () => writeFileSync(file, JSON.stringify(data)) };
}

async function ensureEvals(items: Item[], pass: 1 | 2, wanted: (it: Item) => number[], nodes: number, cfgNote: string): Promise<void> {
  const engines = Array.from({ length: threads }, () => createNodeEngine());
  type Job = { it: Item; cache: Cache; i: number };
  const jobs: Job[] = [];
  for (const it of items) {
    const cache = loadCache(it.id, nodes, it.game.fens.length);
    let added = false;
    for (const i of wanted(it)) {
      if (cache.data[i]) continue;
      const t = terminal(it.game.fens[i]!, pass);
      if (t) { cache.data[i] = t; added = true; } else jobs.push({ it, cache, i });
    }
    if (added) cache.save();
  }
  if (jobs.length) console.log(`${cfgNote}: searching ${jobs.length} positions at ${nodes} nodes with ${threads} threads`);
  let done = 0;
  const started = Date.now();
  await Promise.all(engines.map(async (e) => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const fen = j.it.game.fens[j.i]!;
      const r = await e.search({ fen, nodes, multipv: MULTIPV });
      const first = r.lines[0];
      if (!first) throw new Error(`no line for ${fen}`);
      j.cache.data[j.i] = { fen, lines: r.lines, score: first.score, nodes: r.nodes, depth: r.depth, pass };
      j.cache.save();
      if (++done % 100 === 0) console.log(`  ${done} done, ${((Date.now() - started) / 1000).toFixed(0)} s`);
    }
  }));
  engines.forEach((e) => e.dispose());
}

/** Pass 1 everywhere, then pass 2 on selectPass2 (with `cfg`), exactly like the app. Returns merged positions + deep set. */
async function pipeline(items: Item[], cfg: ScoringConfig): Promise<Map<string, { positions: PositionEval[]; deep: number[] }>> {
  if (!existsSync(CACHE)) mkdirSync(CACHE, { recursive: true });
  await ensureEvals(items, 1, (it) => it.game.fens.map((_, i) => i), PASS1, 'pass 1');
  const deepOf = new Map<string, number[]>();
  for (const it of items) {
    const p1 = loadCache(it.id, PASS1, it.game.fens.length).data as PositionEval[];
    deepOf.set(it.id, selectPass2(it.game, p1, cfg));
  }
  await ensureEvals(items, 2, (it) => deepOf.get(it.id)!, PASS2, 'pass 2');
  const out = new Map<string, { positions: PositionEval[]; deep: number[] }>();
  for (const it of items) {
    const p1 = loadCache(it.id, PASS1, it.game.fens.length).data as PositionEval[];
    const p2 = loadCache(it.id, PASS2, it.game.fens.length).data;
    const deep = deepOf.get(it.id)!;
    out.set(it.id, { positions: p1.map((p, i) => (deep.includes(i) && p2[i] ? { ...p2[i]!, pass: 2 as const } : p)), deep });
  }
  return out;
}

/* ---------------- metrics ---------------- */
interface Side { item: Item; color: 'white' | 'black'; ours: number; theirs: number; rating: number; gameRating: number }
function score(items: Item[], data: Map<string, { positions: PositionEval[] }>, cfg: ScoringConfig): Side[] {
  const rows: Side[] = [];
  for (const it of items) {
    const r = buildReport(it.game, data.get(it.id)!.positions, { gameId: it.id, config: cfg });
    for (const color of ['white', 'black'] as const) {
      rows.push({ item: it, color, ours: r[color].accuracy, theirs: it.api.accuracies[color], rating: it.api[color].rating, gameRating: r[color].gameRating });
    }
  }
  return rows;
}
interface Stats { n: number; mad: number; bias: number; r: number; within3: number }
function stats(rows: Side[]): Stats {
  const n = rows.length;
  if (!n) return { n: 0, mad: NaN, bias: NaN, r: NaN, within3: NaN };
  const d = rows.map((x) => x.ours - x.theirs);
  const mx = rows.reduce((s, x) => s + x.ours, 0) / n;
  const my = rows.reduce((s, x) => s + x.theirs, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const x of rows) { sxy += (x.ours - mx) * (x.theirs - my); sxx += (x.ours - mx) ** 2; syy += (x.theirs - my) ** 2; }
  return { n, mad: d.reduce((s, v) => s + Math.abs(v), 0) / n, bias: d.reduce((s, v) => s + v, 0) / n, r: sxy / Math.sqrt(sxx * syy), within3: d.filter((v) => Math.abs(v) <= 3).length / n };
}
const f = (v: number, d = 2) => (Number.isNaN(v) ? '-' : v.toFixed(d));
const row = (name: string, s: Stats) => `| ${name} | ${s.n} | ${f(s.mad)} | ${f(s.bias, 2)} | ${f(s.r, 3)} | ${f(100 * s.within3, 0)}% |`;
const HEAD = ['| | sides | mean abs diff | bias (ours − chess.com) | correlation | within 3 pts |', '|---|---|---|---|---|---|'];

function report(title: string, rows: Side[]): string[] {
  const out = [`### ${title}`, '', ...HEAD];
  const train = rows.filter((x) => x.item.split === 'train');
  const test = rows.filter((x) => x.item.split === 'test');
  const holdout = rows.filter((x) => x.item.split === 'holdout');
  out.push(row('Train (all sides)', stats(train)), row('Test (all sides)', stats(test)));
  if (holdout.length) out.push(row('Holdout (extra.json)', stats(holdout)));
  out.push(row('All', stats(rows)));
  for (const [acc] of ACCOUNTS) {
    out.push(row(`${acc} games, train`, stats(train.filter((x) => x.item.account === acc))));
    out.push(row(`${acc} games, test`, stats(test.filter((x) => x.item.account === acc))));
  }
  out.push('', 'Games of an account contain both players (the account holder and the opponent).', '');
  const bands: Array<[string, (x: Side) => boolean]> = [
    ['rating < 1000', (x) => x.rating < 1000], ['1000–1999', (x) => x.rating >= 1000 && x.rating < 2000], ['2000–2999', (x) => x.rating >= 2000 && x.rating < 3000], ['≥ 3000', (x) => x.rating >= 3000],
  ];
  out.push('By player rating (train + test):', '', ...HEAD);
  for (const [n, p] of bands) out.push(row(n, stats(rows.filter(p))));
  out.push('', 'By time class and rating:', '', ...HEAD);
  for (const tc of ['bullet', 'blitz', 'rapid']) {
    for (const [n, p] of [['< 1000', (x: Side) => x.rating < 1000], ['≥ 1000', (x: Side) => x.rating >= 1000]] as const) {
      const sel = rows.filter((x) => x.item.api.time_class === tc && p(x));
      if (sel.length) out.push(row(`${tc} ${n}`, stats(sel)));
    }
  }
  out.push('');
  return out;
}

function worst(rows: Side[], k = 5): string[] {
  const sorted = [...rows].sort((a, b) => Math.abs(b.ours - b.theirs) - Math.abs(a.ours - a.theirs)).slice(0, k);
  return ['| game | split | side | rating | ours | chess.com | diff |', '|---|---|---|---|---|---|---|', ...sorted.map((x) => `| ${x.item.id} ${x.item.account} (${x.item.api.time_class}, ${x.item.game.moves.length} plies) | ${x.item.split} | ${x.color} | ${x.rating} | ${f(x.ours, 1)} | ${f(x.theirs, 1)} | ${f(x.ours - x.theirs, 1)} |`)];
}

/* ---------------- tuning (train only) ---------------- */
function trainMad(items: Item[], data: Map<string, { positions: PositionEval[] }>, cfg: ScoringConfig): number {
  return stats(score(items.filter((i) => i.split === 'train'), data, cfg)).mad;
}
function referenceOk(cfg: ScoringConfig): boolean {
  return refDiffs(cfg).every((d) => Math.abs(d) < 3);
}
let refCache: ((cfg: ScoringConfig) => number[]) | null = null;
function refDiffs(cfg: ScoringConfig): number[] {
  if (!refCache) {
    const md = readFileSync(join(ROOT, 'calibration/games/001-reference.md'), 'utf8');
    const pgn = md.split('```pgn')[1]!.split('```')[0]!;
    const g = parsePgn(pgn);
    if (!g.ok) throw new Error('reference pgn');
    const pos = JSON.parse(readFileSync(join(CACHE, '001-reference-100000.json'), 'utf8')) as (PositionEval | null)[];
    const deepC = JSON.parse(readFileSync(join(CACHE, '001-reference-1500000.json'), 'utf8')) as (PositionEval | null)[];
    const merged = pos.map((p, i) => (deepC[i] ? deepC[i]! : p)) as PositionEval[];
    refCache = (c) => {
      const r = buildReport(g.game, merged, { gameId: 'ref', config: c });
      return [r.white.accuracy - 91.6, r.black.accuracy - 80.6];
    };
  }
  return refCache(cfg);
}

const TUNABLE: Array<[string, number[]]> = [
  ['winChance.kLow', [0.0025, 0.003, 0.0035, 0.004, 0.005, 0.006, 0.007, 0.008]],
  ['winChance.kHigh', [0.0025, 0.003, 0.0035, 0.00368208, 0.0045, 0.0055]],
  ['accuracy.b', [0.03, 0.035, 0.04, 0.04354, 0.05, 0.055, 0.06, 0.07, 0.08]],
  ['accuracy.bonus', [-8, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3]],
  ['gameAccuracy.weightMax', [4, 6, 9, 12, 16]],
  ['gameAccuracy.weightMin', [0.25, 0.5, 0.75, 1, 1.5]],
];

export async function main(): Promise<void> {
  const skipped: string[] = [];
  const items = loadItems(skipped);
  console.log(`${items.length} games (${items.filter((i) => i.split === 'train').length} train, ${items.filter((i) => i.split === 'test').length} test); skipped: ${skipped.length ? skipped.join('; ') : 'none'}`);
  const base = clone();
  const data = await pipeline(items, base);
  const cfg = clone();
  for (const s of sets) { const [p, v] = s.split('='); setPath(cfg, p!, Number(v)); }

  if (argv.includes('--tune')) {
    const current = clone();
    let best = trainMad(items, data, current);
    console.log(`start: train MAD ${f(best, 3)}, reference diffs ${refDiffs(current).map((d) => f(d, 2)).join(' / ')}`);
    for (let round = 0; round < 3; round++) {
      for (const [path, grid] of TUNABLE) {
        for (const v of grid) {
          const c = structuredClone(current) as ScoringConfig;
          setPath(c, path, v);
          if (!argv.includes('--free') && !referenceOk(c)) continue;
          const m = trainMad(items, data, c);
          if (m < best - 1e-9) { best = m; setPath(current, path, v); console.log(`  ${path}=${v} -> train MAD ${f(m, 3)}`); }
        }
      }
    }
    console.log('best config values:', JSON.stringify({ accuracy: current.accuracy, winChance: current.winChance, gameAccuracy: current.gameAccuracy }));
    return;
  }

  const rows = score(items, data, cfg);
  const out = ['## Accuracy against chess.com (API games)', '', `Games: ${items.length} used (${items.filter((i) => i.split === 'train').length} train / ${items.filter((i) => i.split === 'test').length} test), skipped ${skipped.length}${skipped.length ? ': ' + skipped.join('; ') : ''}.`,
    'Selection: 17 newest julian_nds + 17 newest stokbrot + 16 newest magnuscarlsen, indices 0..49 in that order; index mod 10 in {2,5,8} is test, the rest train. Pipeline: pass 1 at 100k nodes MultiPV 2 on every position, `selectPass2` + 1.5M nodes, `buildReport`.', '',
    ...report(sets.length ? `Overrides: ${sets.join(', ')}` : 'Current config', rows), 'Worst 5 sides (absolute difference):', '', ...worst(rows), ''];
  console.log(out.join('\n'));
  if (!sets.length) {
    const baseFile = join(ROOT, 'calibration/api-baseline.md');
    const before = existsSync(baseFile) ? ['## Before tuning (scoring version 1: kLow 0.0025, weightMax 12)', '', readFileSync(baseFile, 'utf8').split('### Current config')[1]!.replace(/^/, '#### Numbers\n'), ''] : [];
    const resFile = join(ROOT, 'calibration/RESULTS.md');
    const old = existsSync(resFile) ? readFileSync(resFile, 'utf8') : '';
    const head = old.split('## Accuracy against chess.com')[0]!.trimEnd();
    writeFileSync(resFile, [head, '', ...out, ...before].join('\n'));
  }
}
