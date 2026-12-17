/**
 * Runs the reference game through the real pipeline (EnginePool + analyseGame + scoring) and
 * prints every move with its label, explanation and engine line.
 * Usage: npx tsx scripts/explain-reference.ts [--cache <file.json>]
 *   --cache: reuse saved position evaluations from the file (written on the first run).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { analyseGame } from '../src/engine/analyseGame';
import { createNodeEngine } from '../src/engine/nodeEngine';
import { EnginePool } from '../src/engine/pool';
import { clearExplainCache, explainMove } from '../src/explain/explainMove';
import { parsePgn } from '../src/game/pgn';
import { buildReport } from '../src/scoring/buildReport';
import { selectPass2 } from '../src/scoring/pass2';
import { REFERENCE_PGN } from '../src/shared/fixtures/referenceGame';
import type { PositionEval } from '../src/shared/types';
import { loadBook } from '../src/scoring/book';

await loadBook();

const parsed = parsePgn(REFERENCE_PGN);
if (!parsed.ok) throw new Error(parsed.reason);
const game = parsed.game;

const ci = process.argv.indexOf('--cache');
const cacheFile = ci >= 0 ? process.argv[ci + 1] : undefined;

let positions: PositionEval[];
if (cacheFile && existsSync(cacheFile)) {
  positions = JSON.parse(readFileSync(cacheFile, 'utf8')) as PositionEval[];
} else {
  const pool = new EnginePool(createNodeEngine, 3);
  positions = await analyseGame({ game, pool, selectPass2: (p) => selectPass2(game, p) });
  pool.dispose();
  if (cacheFile) writeFileSync(cacheFile, JSON.stringify(positions));
}

const report = buildReport(game, positions, { gameId: 'reference' });
const timed = () => {
  clearExplainCache();
  const t0 = performance.now();
  const r = game.moves.map((m) => explainMove(game, report, m.ply));
  return { r, ms: (performance.now() - t0) / game.moves.length };
};
const cold = timed();
const warm = timed();
const out = warm.r;

game.moves.forEach((m, i) => {
  const a = report.moves.find((x) => x.ply === m.ply);
  const num = `${Math.floor(m.ply / 2) + 1}${m.color === 'white' ? '.' : '...'}`;
  const e = out[i]!;
  console.log(`${num} ${m.san} [${a?.label ?? '-'}] ${e.text}${e.line ? `  (${e.line.join(' ')})` : ''}`);
});
console.log(`\nper call on average: ${cold.ms.toFixed(2)} ms cold, ${warm.ms.toFixed(2)} ms warm (no cache hits)`);
