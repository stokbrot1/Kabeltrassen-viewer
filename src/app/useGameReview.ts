/**
 * Runs the review of one game and reports it as it fills in.
 *
 * TEMPORARY STUB: simulates analysis by revealing a sample report move by
 * move over about four seconds. The real implementation (engine pool +
 * scoring) replaces the body and keeps this signature.
 *
 * Contract:
 * - `game === null` → `{ report: null, progress: 0, status: 'idle' }`.
 * - A new game resets to `report: null, progress: 0, status: 'analysing'`;
 *   work for the previous game is cancelled (timers cleared).
 * - While analysing, `report.moves` grows; `report.white/black.counts` cover
 *   the analysed moves only; `report.complete` is false.
 * - When finished: `status: 'done'`, `progress: 1`, `report.complete: true`,
 *   each side's counts add up to its `moveCount`.
 */
import { useEffect, useState } from 'react';
import type { GameReport, ParsedGame } from '../shared/types';
import { buildSampleReport, partialSampleReport } from '../ui/fixtures/sampleReport';

export type ReviewStatus = 'idle' | 'analysing' | 'done' | 'error';

export interface GameReviewState {
  report: GameReport | null;
  progress: number;
  status: ReviewStatus;
}

const IDLE: GameReviewState = { report: null, progress: 0, status: 'idle' };
const SIMULATED_MS = 4000;
const START_DELAY_MS = 350;

export function useGameReview(game: ParsedGame | null): GameReviewState {
  const [state, setState] = useState<{ game: ParsedGame | null; value: GameReviewState }>({ game: null, value: IDLE });

  useEffect(() => {
    if (!game) return;
    setState({ game, value: { report: null, progress: 0, status: 'analysing' } });
    const full = buildSampleReport(game);
    const plies = full.moves.length;
    const step = Math.max(30, Math.round(SIMULATED_MS / Math.max(1, plies)));
    let shown = 0;
    let interval: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      interval = setInterval(() => {
        shown += 1;
        const done = shown >= plies;
        const report = done ? full : partialSampleReport(full, shown);
        setState({ game, value: { report, progress: done ? 1 : shown / plies, status: done ? 'done' : 'analysing' } });
        if (done && interval) clearInterval(interval);
      }, step);
    }, START_DELAY_MS);
    return () => {
      clearTimeout(start);
      if (interval) clearInterval(interval);
    };
  }, [game]);

  // Until the effect has started for a new game, report it as just started (never show the old game's numbers).
  if (!game) return IDLE;
  if (state.game !== game) return { report: null, progress: 0, status: 'analysing' };
  return state.value;
}
