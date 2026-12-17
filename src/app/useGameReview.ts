/**
 * Runs the review of one game and reports it as it fills in.
 *
 * - `game === null` → `{ report: null, progress: 0, status: 'idle' }`.
 * - A new game cancels the previous analysis and starts over: `status: 'analysing'`.
 * - Pass 1 (every position, fast) fills the report move by move; `progress` follows it.
 * - When pass 1 is complete, `status` becomes `'done'` and the report is complete. Pass 2
 *   (key positions, deep) keeps running in the background and updates labels quietly.
 * - Storage: a stored finished report for `gameId` with the current scoring version is shown at
 *   once (`status: 'done'`, no engine), also offline. Otherwise the report is saved when pass 1
 *   is complete and again when pass 2 is complete. Pass the game record's `id` as `gameId`
 *   (the chess.com URL for API games); without it the id is derived from the PGN.
 */
import { useEffect, useState } from 'react';
import { analyseGame } from '../engine/analyseGame';
import { isAbortError } from '../engine/pool';
import { loadBook } from '../scoring/book';
import { buildReport, SCORING_VERSION } from '../scoring/buildReport';
import { selectPass2 } from '../scoring/pass2';
import type { GameReport, ParsedGame } from '../shared/types';
import { getRepo } from '../data/repo';
import { localGameId } from '../import/interpret';
import { getPool } from './engineService';

export type ReviewStatus = 'idle' | 'analysing' | 'done' | 'error';

export interface GameReviewState {
  report: GameReport | null;
  progress: number;
  status: ReviewStatus;
}

const IDLE: GameReviewState = { report: null, progress: 0, status: 'idle' };


export { localGameId };

export function useGameReview(game: ParsedGame | null, gameId?: string): GameReviewState {
  const [state, setState] = useState<{ game: ParsedGame | null; value: GameReviewState }>({ game: null, value: IDLE });

  useEffect(() => {
    if (!game) return;
    const ac = new AbortController();
    const id = gameId ?? localGameId(game);
    const repo = getRepo();
    let pass1Done = false;
    let pass1Saved = false;
    setState({ game, value: { report: null, progress: 0, status: 'analysing' } });

    const save = (report: GameReport, deep: boolean) => {
      repo.putReport(report, deep).catch(() => undefined);
    };

    const analyse = () =>
      loadBook().then(() => analyseGame({
        game,
        pool: getPool(),
        selectPass2: (positions) => selectPass2(game, positions),
        signal: ac.signal,
        onUpdate: (positions, p) => {
          if (ac.signal.aborted) return;
          const report = buildReport(game, positions, { gameId: id });
          if (p.pass === 1 && p.done >= p.total) pass1Done = true;
          const status = pass1Done && report.complete ? 'done' : 'analysing';
          if (status === 'done' && !pass1Saved) {
            pass1Saved = true;
            save(report, false);
          }
          setState({ game, value: { report, progress: status === 'done' ? 1 : report.progress, status } });
        },
      }))
        .then((positions) => {
          if (ac.signal.aborted) return;
          const report = buildReport(game, positions, { gameId: id });
          save(report, true);
          setState({ game, value: { report, progress: 1, status: 'done' } });
        })
        .catch((e: unknown) => {
          if (ac.signal.aborted || isAbortError(e)) return;
          setState((s) => ({ game, value: { report: s.game === game ? s.value.report : null, progress: 0, status: 'error' } }));
        });

    repo
      .getReport(id)
      .catch(() => undefined)
      .then((stored) => {
        if (ac.signal.aborted) return;
        if (stored && stored.complete && stored.scoringVersion === SCORING_VERSION && stored.moves.length === game.moves.length) {
          const { deep: _deep, savedAt: _savedAt, ...report } = stored;
          setState({ game, value: { report: { ...report, gameId: id }, progress: 1, status: 'done' } });
          return;
        }
        void analyse();
      });

    return () => ac.abort();
  }, [game, gameId]);

  // Until the effect has started for a new game, report it as just started (never show the old game's numbers).
  if (!game) return IDLE;
  if (state.game !== game) return { report: null, progress: 0, status: 'analysing' };
  return state.value;
}
