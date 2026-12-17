/**
 * Calibration against chess.com's review numbers.
 *
 *   npx tsx scripts/calibrate.ts                   both modes (1M nodes, and the app pipeline)
 *   npx tsx scripts/calibrate.ts --nodes 1000000   every position at N nodes
 *   npx tsx scripts/calibrate.ts --pipeline        pass 1 at 100k, then selectPass2 at 1.5M (like the app)
 *   options: --case <substring>  --threads 3  --set winChance.kLow=0.0027 (repeatable, no RESULTS.md)
 *            --moves (print every move)  --no-write
 *
 * Evaluations are cached in calibration/cache/<case>-<nodes>.json (PositionEval or null per
 * position), so reruns only re-score. Results go to stdout and calibration/RESULTS.md.
 */
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Chess } from 'chess.js';
import { createNodeEngine } from '../src/engine/nodeEngine';
import { parsePgn } from '../src/game/pgn';
import { LABELS, type Color, type GameReport, type ParsedGame, type PositionEval } from '../src/shared/types';
import { buildReport } from '../src/scoring/buildReport';
import { parseCalibrationCase, type CalibrationCase } from '../src/scoring/calibrationCase';
import { SCORING_CONFIG, type ScoringConfig } from '../src/scoring/config';
import { selectPass2 } from '../src/scoring/pass2';
import { loadBook } from '../src/scoring/book';

await loadBook();

const ROOT = new URL('..', import.meta.url).pathname;
const GAMES = join(ROOT, 'calibration/games');
const CACHE = join(ROOT, 'calibration/cache');
const RESULTS = join(ROOT, 'calibration/RESULTS.md');
const MULTIPV = 2;
const PASS1 = 100_000;
const PASS2 = 1_500_000;

/* ---------------- arguments ---------------- */
const argv = process.argv.slice(2);
function arg(name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}
const flag = (n: string) => argv.includes(n);
const sets = argv.flatMap((a, i) => (a === '--set' && argv[i + 1] ? [argv[i + 1]!] : []));
const nodesArg = arg('--nodes');
const modes: Array<{ kind: 'nodes'; nodes: number } | { kind: 'pipeline' }> = [];
if (nodesArg) modes.push({ kind: 'nodes', nodes: Number(nodesArg) });
if (flag('--pipeline')) modes.push({ kind: 'pipeline' });
if (modes.length === 0) modes.push({ kind: 'nodes', nodes: 1_000_000 }, { kind: 'pipeline' });
const threads = Number(arg('--threads') ?? 3);
const caseFilter = arg('--case');
const write = !flag('--no-write') && sets.length === 0;

function configWithOverrides(): ScoringConfig {
  const cfg = structuredClone(SCORING_CONFIG) as ScoringConfig;
  for (const s of sets) {
    const [path, value] = s.split('=');
    if (!path || value === undefined) throw new Error(`bad --set ${s}`);
    const keys = path.split('.');
    let o = cfg as unknown as Record<string, unknown>;
    for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
    const last = keys[keys.length - 1]!;
    if (typeof o[last] !== 'number') throw new Error(`unknown numeric config ${path}`);
    o[last] = Number(value);
  }
  return cfg;
}
const CFG = configWithOverrides();

/* ---------------- engine pool ---------------- */
type Engine = ReturnType<typeof createNodeEngine>;
let pool: Engine[] | null = null;
function engines(): Engine[] {
  pool ??= Array.from({ length: threads }, () => createNodeEngine());
  return pool;
}

function terminalEval(fen: string, pass: 1 | 2): PositionEval | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { fen, lines: [], score: { kind: 'mate', value: 0 }, terminal: 'checkmate', nodes: 0, depth: 0, pass };
  if (c.isStalemate()) return { fen, lines: [], score: { kind: 'cp', value: 0 }, terminal: 'stalemate', nodes: 0, depth: 0, pass };
  if (c.isInsufficientMaterial()) return { fen, lines: [], score: { kind: 'cp', value: 0 }, terminal: 'draw', nodes: 0, depth: 0, pass };
  return null;
}

async function evaluate(fens: string[], indices: number[], nodes: number, pass: 1 | 2, cache: (PositionEval | null)[], save: () => void): Promise<void> {
  const todo = indices.filter((i) => !cache[i]);
  for (const i of todo) {
    const t = terminalEval(fens[i]!, pass);
    if (t) cache[i] = t;
  }
  const queue = todo.filter((i) => !cache[i]);
  if (queue.length === 0) return;
  process.stdout.write(`  searching ${queue.length} positions at ${nodes} nodes `);
  const started = Date.now();
  await Promise.all(
    engines().map(async (e) => {
      for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
        const fen = fens[i]!;
        const r = await e.search({ fen, nodes, multipv: MULTIPV });
        const first = r.lines[0];
        if (!first) throw new Error(`no line for ${fen}`);
        cache[i] = { fen, lines: r.lines, score: first.score, nodes: r.nodes, depth: r.depth, pass };
        process.stdout.write('.');
        save();
      }
    }),
  );
  console.log(` ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

function loadCache(name: string, nodes: number, size: number) {
  const file = join(CACHE, `${name}-${nodes}.json`);
  const data: (PositionEval | null)[] = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as (PositionEval | null)[]) : [];
  while (data.length < size) data.push(null);
  const save = () => writeFileSync(file, JSON.stringify(data));
  return { data, save };
}

async function positionsFor(name: string, game: ParsedGame, mode: (typeof modes)[number]): Promise<{ positions: PositionEval[]; deep: number[] }> {
  const all = game.fens.map((_, i) => i);
  if (mode.kind === 'nodes') {
    const c = loadCache(name, mode.nodes, game.fens.length);
    await evaluate(game.fens, all, mode.nodes, 1, c.data, c.save);
    return { positions: c.data as PositionEval[], deep: [] };
  }
  const p1 = loadCache(name, PASS1, game.fens.length);
  await evaluate(game.fens, all, PASS1, 1, p1.data, p1.save);
  const first = p1.data as PositionEval[];
  const deep = selectPass2(game, first, CFG);
  const p2 = loadCache(name, PASS2, game.fens.length);
  await evaluate(game.fens, deep, PASS2, 2, p2.data, p2.save);
  const merged = first.map((p, i) => (deep.includes(i) && p2.data[i] ? { ...p2.data[i]!, pass: 2 as const } : p));
  return { positions: merged, deep };
}

/* ---------------- comparison ---------------- */
interface Row { name: string; ours: string; theirs: string; match?: boolean }
const fmt = (n: number | undefined, d = 0) => (n === undefined ? '-' : n.toFixed(d));

function sideRows(r: GameReport, cc: CalibrationCase, color: Color): Row[] {
  const s = r[color];
  const t = cc.chesscom[color];
  const rows: Row[] = [];
  const accDiff = t.accuracy !== undefined ? s.accuracy - t.accuracy : undefined;
  rows.push({ name: 'Accuracy', ours: s.accuracy.toFixed(1), theirs: fmt(t.accuracy, 1) + (accDiff !== undefined ? ` (${accDiff >= 0 ? '+' : ''}${accDiff.toFixed(1)})` : '') });
  for (const l of LABELS) {
    const theirs = t[l];
    rows.push({ name: l[0]!.toUpperCase() + l.slice(1), ours: String(s.counts[l]), theirs: fmt(theirs), ...(theirs !== undefined ? { match: theirs === s.counts[l] } : {}) });
  }
  const engineFirst = r.moves.filter((m) => m.color === color && m.uci === m.bestUci).length;
  const tg = t.brilliant !== undefined && t.great !== undefined && t.best !== undefined ? t.brilliant + t.great + t.best : undefined;
  rows.push({ name: 'Engine first choice (vs Brilliant+Great+Best)', ours: String(engineFirst), theirs: fmt(tg) });
  rows.push({ name: 'Game Rating', ours: String(s.gameRating), theirs: fmt(t.gameRating) });
  rows.push({ name: 'Moves (sum of counts / moves)', ours: `${Object.values(s.counts).reduce((a, b) => a + b, 0)} / ${s.moveCount}`, theirs: '' });
  return rows;
}

interface Totals { accDiffs: number[]; ratingDiffs: number[]; countCells: number; countMatches: number; countAbsDiff: Record<string, number>; confusion: Map<string, number>; moveLabelsKnown: number; moveLabelsMatch: number }

function caseSection(name: string, r: GameReport, cc: CalibrationCase, game: ParsedGame, deep: number[], totals: Totals): string[] {
  const out: string[] = [];
  const w = sideRows(r, cc, 'white');
  const b = sideRows(r, cc, 'black');
  out.push(`### ${name}`, '', `${game.white.username} (${game.white.rating ?? '?'}) vs ${game.black.username} (${game.black.rating ?? '?'}), ${game.moves.length} plies${deep.length ? `, pass 2 re-searched ${deep.length} of ${game.fens.length} positions` : ''}`, '');
  out.push('| | White ours | White chess.com | Black ours | Black chess.com |', '|---|---|---|---|---|');
  w.forEach((row, i) => {
    const br = b[i]!;
    const mark = (x: Row) => (x.match === undefined ? '' : x.match ? ' ✓' : ' ✗');
    out.push(`| ${row.name} | ${row.ours} | ${row.theirs}${mark(row)} | ${br.ours} | ${br.theirs}${mark(br)} |`);
  });
  for (const color of ['white', 'black'] as const) {
    const t = cc.chesscom[color];
    if (t.accuracy !== undefined) totals.accDiffs.push(Math.abs(r[color].accuracy - t.accuracy));
    for (const l of LABELS) {
      if (t[l] === undefined) continue;
      totals.countCells++;
      if (t[l] === r[color].counts[l]) totals.countMatches++;
      totals.countAbsDiff[l] = (totals.countAbsDiff[l] ?? 0) + Math.abs(t[l]! - r[color].counts[l]);
    }
    if (t.gameRating !== undefined) totals.ratingDiffs.push(Math.abs(r[color].gameRating - t.gameRating));
  }
  out.push('', '<details><summary>Every move</summary>', '', '| Ply | Move | Label | Loss | Before | After | Engine best | chess.com |', '|---|---|---|---|---|---|---|---|');
  for (const m of r.moves) {
    const theirs = cc.moveLabels?.[m.ply];
    if (theirs) {
      totals.moveLabelsKnown++;
      if (theirs === m.label) totals.moveLabelsMatch++;
      const k = `${theirs}|${m.label}`;
      totals.confusion.set(k, (totals.confusion.get(k) ?? 0) + 1);
    }
    const no = `${Math.floor(m.ply / 2) + 1}${m.color === 'white' ? '.' : '...'}`;
    out.push(`| ${m.ply} | ${no} ${m.san} | ${m.label} | ${m.expectedLoss.toFixed(3)} | ${m.expectedBefore.toFixed(3)} | ${m.expectedAfter.toFixed(3)} | ${m.bestSan} | ${theirs ?? ''} |`);
  }
  out.push('', '</details>', '');
  return out;
}

function confusionTable(c: Map<string, number>): string[] {
  const used = LABELS.filter((l) => [...c.keys()].some((k) => k.startsWith(`${l}|`) || k.endsWith(`|${l}`)));
  const out = ['| chess.com ↓ / ours → | ' + used.join(' | ') + ' |', '|---|' + used.map(() => '---').join('|') + '|'];
  for (const a of used) out.push(`| ${a} | ` + used.map((b) => String(c.get(`${a}|${b}`) ?? '')).join(' | ') + ' |');
  return out;
}

async function main() {
  if (!existsSync(CACHE)) mkdirSync(CACHE, { recursive: true });
  const files = readdirSync(GAMES).filter((f) => f.endsWith('.md') && (!caseFilter || f.includes(caseFilter))).sort();
  const md: string[] = ['# Calibration results', '', 'Generated by `npx tsx scripts/calibrate.ts`. Do not edit by hand.', ''];
  for (const mode of modes) {
    const title = mode.kind === 'nodes' ? `Every position at ${mode.nodes.toLocaleString('en')} nodes` : `App pipeline: pass 1 at ${PASS1.toLocaleString('en')}, pass 2 at ${PASS2.toLocaleString('en')} nodes`;
    console.log(`\n== ${title}`);
    md.push(`## ${title}`, '', `MultiPV ${MULTIPV}, Stockfish 19 lite-single.`, '');
    const totals: Totals = { accDiffs: [], ratingDiffs: [], countCells: 0, countMatches: 0, countAbsDiff: {}, confusion: new Map(), moveLabelsKnown: 0, moveLabelsMatch: 0 };
    for (const f of files) {
      const name = basename(f, '.md');
      let cc: CalibrationCase;
      try {
        cc = parseCalibrationCase(readFileSync(join(GAMES, f), 'utf8'));
      } catch (e) {
        console.log(`${name}: skipped (${e instanceof Error ? e.message : String(e)})`);
        continue;
      }
      const parsed = parsePgn(cc.pgn);
      if (!parsed.ok) {
        console.log(`${name}: skipped (PGN ${parsed.reason})`);
        continue;
      }
      console.log(`${name}`);
      const { positions, deep } = await positionsFor(name, parsed.game, mode);
      const report = buildReport(parsed.game, positions, { gameId: name, config: CFG });
      const section = caseSection(name, report, cc, parsed.game, deep, totals);
      const tableEnd = section.indexOf('<details><summary>Every move</summary>');
      console.log(section.slice(2, tableEnd).join('\n'));
      if (flag('--moves')) console.log(section.slice(tableEnd + 3, -2).join('\n'));
      md.push(...section);
    }
    const mad = totals.accDiffs.length ? totals.accDiffs.reduce((a, b) => a + b, 0) / totals.accDiffs.length : undefined;
    const agg = [
      `**Summary (${title}):** mean absolute accuracy difference ${fmt(mad, 2)} over ${totals.accDiffs.length} sides;`,
      `label counts matching chess.com ${totals.countMatches} of ${totals.countCells} known cells (${totals.countCells ? ((100 * totals.countMatches) / totals.countCells).toFixed(0) : '-'}%).`,
      `Sum of |ours − chess.com| over known label counts: ${Object.values(totals.countAbsDiff).reduce((a, b) => a + b, 0)} (${Object.entries(totals.countAbsDiff).map(([l, v]) => `${l} ${v}`).join(', ')}).`,
      totals.ratingDiffs.length ? `Game Rating: mean absolute difference ${fmt(totals.ratingDiffs.reduce((a, b) => a + b, 0) / totals.ratingDiffs.length)} over ${totals.ratingDiffs.length} sides.` : '',
      totals.moveLabelsKnown
        ? `Per-move labels: ${totals.moveLabelsMatch} of ${totals.moveLabelsKnown} match (${((100 * totals.moveLabelsMatch) / totals.moveLabelsKnown).toFixed(0)}%).`
        : 'No per-move labels yet, so no confusion table.',
    ].join(' ');
    console.log(`\n${agg}`);
    md.push(agg, '');
    if (totals.moveLabelsKnown) md.push(...confusionTable(totals.confusion), '');
  }
  if (sets.length) console.log(`\n(overrides: ${sets.join(', ')}; RESULTS.md not written)`);
  if (write) {
    const old = existsSync(RESULTS) ? readFileSync(RESULTS, 'utf8') : '';
    const tail = old.includes('## Accuracy against chess.com') ? '\n\n## Accuracy against chess.com' + old.split('## Accuracy against chess.com')[1] : '';
    writeFileSync(RESULTS, md.join('\n').trimEnd() + tail);
  }
  pool?.forEach((e) => e.dispose());
  process.exit(0);
}

if (flag('--api')) void import('./calibrate-api').then((m) => m.main()).then(() => process.exit(0));
else void main();
