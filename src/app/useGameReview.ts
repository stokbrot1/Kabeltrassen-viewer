/**
 * Runs the review of one game and reports it as it fills in.
 *
 * - `game === null` → `{ report: null, progress: 0, status: 'idle' }`.
 * - A new game cancels the previous analysis and starts over: `status: 'analysing'`.
 * - Pass 1 (every position, fast) fills the report move by move; `progress` follows it.
 * - When pass 1 is complete, `status` becomes `'done'` and the report is complete. Pass 2
 *   (key positions, deep) keeps running in the background and updates labels quietly.
 */
import { useEffect, useState } from 'react';
import { analyseGame } from '../engine/analyseGame';
import { createBrowserEngine } from '../engine/browserEngine';
import { browserPoolSize, EnginePool, isAbortError } from '../engine/pool';
import { buildReport } from '../scoring/buildReport';
import { selectPass2 } from '../scoring/pass2';
import type { GameReport, ParsedGame } from '../shared/types';

export type ReviewStatus = 'idle' | 'analysing' | 'done' | 'error';

export interface GameReviewState {
  report: GameReport | null;
  progress: number;
  status: ReviewStatus;
}

const IDLE: GameReviewState = { report: null, progress: 0, status: 'idle' };

let pool: EnginePool | null = null;
function getPool(): EnginePool {
  pool ??= new EnginePool(() => createBrowserEngine(), browserPoolSize());
  return pool;
}

/** Stable id for a game without a chess.com URL: hash of its moves and players. */
export function localGameId(game: ParsedGame): string {
  const s = `${game.white.username}|${game.black.username}|${game.headers['Date'] ?? ''}|${game.moves.map((m) => m.uci).join(' ')}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `pgn:${h.toString(36)}`;
}

export function useGameReview(game: ParsedGame | null): GameReviewState {
  const [state, setState] = useState<{ game: ParsedGame | null; value: GameReviewState }>({ game: null, value: IDLE });

  useEffect(() => {
    if (!game) return;
    const ac = new AbortController();
    const gameId = localGameId(game);
    let pass1Done = false;
    setState({ game, value: { report: null, progress: 0, status: 'analysing' } });

    analyseGame({
      game,
      pool: getPool(),
      selectPass2: (positions) => selectPass2(game, positions),
      signal: ac.signal,
      onUpdate: (positions, p) => {
        if (ac.signal.aborted) return;
        const report = buildReport(game, positions, { gameId });
        if (p.pass === 1 && p.done >= p.total) pass1Done = true;
        const status = pass1Done && report.complete ? 'done' : 'analysing';
        setState({ game, value: { report, progress: status === 'done' ? 1 : report.progress, status } });
      },
    })
      .then((positions) => {
        if (ac.signal.aborted) return;
        setState({ game, value: { report: buildReport(game, positions, { gameId }), progress: 1, status: 'done' } });
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted || isAbortError(e)) return;
        setState((s) => ({ game, value: { report: s.game === game ? s.value.report : null, progress: 0, status: 'error' } }));
      });

    return () => ac.abort();
  }, [game]);

  // Until the effect has started for a new game, report it as just started (never show the old game's numbers).
  if (!game) return IDLE;
  if (state.game !== game) return { report: null, progress: 0, status: 'analysing' };
  return state.value;
}
