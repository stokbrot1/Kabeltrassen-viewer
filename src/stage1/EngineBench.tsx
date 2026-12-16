import { useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { StockfishEngine } from '../engine/engine';
import { formatScore } from '../engine/uci';
import { plannedWorkers, referencePositions, spreadPositions } from './positions';

const NODES = 100_000;
const SINGLE_FEN = referencePositions()[38]!; // before 20. Nd5

interface Single { loadMs: number; ms: number; depth: number; nps: number; best: string; scores: string[] }
interface Multi { positions: number; totalMs: number; medianDepth: number }

const isPhone = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 1 : 1;

export function EngineBench() {
  const [single, setSingle] = useState<Single | null>(null);
  const [multi, setMulti] = useState<Multi | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const engine = useRef<StockfishEngine | null>(null);
  const loadMs = useRef(0);

  async function getEngine() {
    if (!engine.current) {
      setStatus('Loading engine…');
      const t0 = performance.now();
      const e = new StockfishEngine();
      engine.current = e;
      try {
        await e.init();
      } catch (err) {
        engine.current = null;
        e.terminate();
        throw err;
      }
      loadMs.current = Math.round(performance.now() - t0);
    }
    return engine.current;
  }

  async function runSingle() {
    setError(null);
    try {
      const e = await getEngine();
      setStatus('Analysing one position…');
      const t0 = performance.now();
      const r = await e.analyse(SINGLE_FEN, { nodes: NODES, multipv: 2 });
      const ms = Math.round(performance.now() - t0);
      setSingle({ loadMs: loadMs.current, ms, depth: r.depth, nps: r.nps, best: r.bestmove ?? '-', scores: r.lines.map((l) => formatScore(l.score)) });
    } catch {
      setError('The engine could not start in this browser.');
    }
    setStatus(null);
  }

  async function runMulti() {
    setError(null);
    try {
      const e = await getEngine();
      const fens = spreadPositions(10);
      const depths: number[] = [];
      const t0 = performance.now();
      for (const [i, fen] of fens.entries()) {
        setStatus(`Analysing position ${i + 1} of ${fens.length}…`);
        const r = await e.analyse(fen, { nodes: NODES, multipv: 2 });
        depths.push(r.depth);
      }
      depths.sort((a, b) => a - b);
      setMulti({ positions: fens.length, totalMs: Math.round(performance.now() - t0), medianDepth: depths[Math.floor(depths.length / 2)] ?? 0 });
    } catch {
      setError('The engine could not start in this browser.');
    }
    setStatus(null);
  }

  const workers = plannedWorkers(cores, isPhone);
  const perPos = multi ? multi.totalMs / multi.positions : single?.ms;
  const estimate = perPos ? Math.round((perPos * 81) / workers / 100) / 10 : null;
  const bestArrow = single && single.best.length >= 4 ? [{ startSquare: single.best.slice(0, 2), endSquare: single.best.slice(2, 4), color: 'rgba(240,180,60,0.9)' }] : [];

  return (
    <section className="card" aria-labelledby="eng-h">
      <h2 id="eng-h"><span className="step">3</span> Engine speed</h2>
      <p className="muted">Stockfish 19 lite in a background worker, {NODES.toLocaleString('en')} nodes per position, two lines.</p>
      <div className="board-wrap">
        <Chessboard options={{ position: SINGLE_FEN, allowDragging: false, arrows: bestArrow, showNotation: false, id: 'bench' }} />
      </div>
      <div className="btn-row">
        <button className="btn primary" onClick={runSingle} disabled={!!status} data-testid="eng-single">One position</button>
        <button className="btn" onClick={runMulti} disabled={!!status} data-testid="eng-multi">10 positions</button>
      </div>
      {status && <p className="muted" role="status">{status}</p>}
      {error && <p className="verdict bad">{error}</p>}
      <dl className="stats" data-testid="eng-stats">
        {single && (
          <>
            <dt>Engine load</dt><dd>{single.loadMs} ms</dd>
            <dt>One position</dt><dd data-testid="eng-single-ms">{(single.ms / 1000).toFixed(2)} s</dd>
            <dt>Depth</dt><dd>{single.depth}</dd>
            <dt>Nodes per second</dt><dd>{Math.round(single.nps / 1000)}k</dd>
            <dt>Best move</dt><dd>{single.best}</dd>
            <dt>Two best lines</dt><dd>{single.scores.join(' / ')}</dd>
          </>
        )}
        {multi && (
          <>
            <dt>10 positions</dt><dd data-testid="eng-multi-ms">{(multi.totalMs / 1000).toFixed(1)} s</dd>
            <dt>Median depth</dt><dd>{multi.medianDepth}</dd>
          </>
        )}
        <dt>Cores</dt><dd>{cores}</dd>
        <dt>Workers the app will use</dt><dd>{workers}</dd>
        {estimate !== null && (<><dt>40-move game, fast pass</dt><dd data-testid="eng-estimate">≈ {estimate} s</dd></>)}
      </dl>
    </section>
  );
}
