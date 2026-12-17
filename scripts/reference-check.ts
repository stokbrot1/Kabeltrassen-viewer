/**
 * Runs the app's real pipeline (EnginePool + analyseGame + scoring) on the reference game in
 * Node and prints our numbers next to chess.com's. Usage: npx tsx scripts/reference-check.ts
 */
import { analyseGame } from '../src/engine/analyseGame';
import { createNodeEngine } from '../src/engine/nodeEngine';
import { EnginePool } from '../src/engine/pool';
import { parsePgn } from '../src/game/pgn';
import { buildReport } from '../src/scoring/buildReport';
import { selectPass2 } from '../src/scoring/pass2';
import { REFERENCE_CHESSCOM, REFERENCE_PGN } from '../src/shared/fixtures/referenceGame';
import { LABELS } from '../src/shared/types';
import { loadBook } from '../src/scoring/book';

await loadBook();

const parsed = parsePgn(REFERENCE_PGN);
if (!parsed.ok) throw new Error(parsed.reason);
const game = parsed.game;
const pool = new EnginePool(createNodeEngine, 3);
const t0 = Date.now();
let pass1Ms = 0;
const positions = await analyseGame({
  game,
  pool,
  selectPass2: (p) => { if (!pass1Ms) pass1Ms = Date.now() - t0; return selectPass2(game, p); },
});
const totalMs = Date.now() - t0;
pool.dispose();
const r = buildReport(game, positions, { gameId: 'reference' });
const c = REFERENCE_CHESSCOM;
const row = (name: string, w: string | number, cw: string | number, b: string | number, cb: string | number) =>
  console.log(`| ${name} | ${w} | ${cw} | ${b} | ${cb} |`);
console.log(`pass 1: ${(pass1Ms / 1000).toFixed(1)} s, both passes: ${(totalMs / 1000).toFixed(1)} s (3 engines)\n`);
console.log('| | White (ours) | White (chess.com) | Black (ours) | Black (chess.com) |\n|---|---|---|---|---|');
row('Accuracy', r.white.accuracy.toFixed(1), c.white.accuracy, r.black.accuracy.toFixed(1), c.black.accuracy);
for (const l of LABELS) {
  const k = l as keyof typeof c.white;
  const cw = k in c.white ? c.white[k] : '–';
  const cb = k in c.black ? c.black[k] : '–';
  row(l[0]!.toUpperCase() + l.slice(1), r.white.counts[l], cw, r.black.counts[l], cb);
}
row('Game Rating', r.white.gameRating, c.white.gameRating, r.black.gameRating, c.black.gameRating);
const sum = (s: 'white' | 'black') => LABELS.reduce((a, l) => a + r[s].counts[l], 0);
row('Counts / moves', `${sum('white')}/${r.white.moveCount}`, '', `${sum('black')}/${r.black.moveCount}`, '');
