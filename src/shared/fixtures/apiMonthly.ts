/**
 * A chess.com monthly-games response shaped exactly like the real API
 * (checked December 2026), built around the reference game. For tests and mocks.
 */
import type { ChessComMonthlyGames } from '../types';
import { REFERENCE_PGN } from './referenceGame';

/** 2026-12-05 18:00:00 UTC */
export const REFERENCE_END_TIME = 1796493600;

export function makeMonthly(extra: ChessComMonthlyGames['games'] = []): ChessComMonthlyGames {
  return {
    games: [
      {
        url: 'https://www.chess.com/game/live/100000000001',
        pgn: REFERENCE_PGN,
        time_control: '600',
        end_time: REFERENCE_END_TIME,
        rated: true,
        uuid: '00000000-0000-0000-0000-000000000001',
        initial_setup: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        time_class: 'rapid',
        rules: 'chess',
        white: { username: 'stokbrot', rating: 707, result: 'win' },
        black: { username: 'fahadkhan1059', rating: 668, result: 'checkmated' },
      },
      ...extra,
    ],
  };
}
