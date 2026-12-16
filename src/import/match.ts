/**
 * Recognising a shared/pasted PGN (no game id) in chess.com's API data: same players
 * (case-insensitive), same date (PGN dates are `2026-12-05` from Share and `2026.12.05` in the
 * API), same result and the same moves.
 */
import type { GameRecord } from '../shared/types';
import { normaliseDate, pgnHeader, sanMoves } from './convert';

type Comparable = Pick<GameRecord, 'pgn' | 'white' | 'black' | 'result'>;

export function sameGame(a: Comparable, b: Comparable): boolean {
  if (a.white.username.toLowerCase() !== b.white.username.toLowerCase()) return false;
  if (a.black.username.toLowerCase() !== b.black.username.toLowerCase()) return false;
  if (a.result !== b.result) return false;
  const da = normaliseDate(pgnHeader(a.pgn, 'Date'));
  const db = normaliseDate(pgnHeader(b.pgn, 'Date'));
  if (da && db && da !== db) return false;
  const ma = sanMoves(a.pgn);
  const mb = sanMoves(b.pgn);
  return ma.length > 0 && ma.length === mb.length && ma.every((m, i) => m === mb[i]);
}

/**
 * A shared record merged with its chess.com record: the API record wins (URL id, PGN with
 * clocks, link, end time, accuracies); my accounts are united.
 */
export function mergeSharedWithApi(shared: GameRecord, api: GameRecord): GameRecord {
  return { ...api, myAccounts: [...new Set([...api.myAccounts, ...shared.myAccounts])] };
}

/** A stored record that is the same game as `rec` but under another id (shared ↔ API). */
export function findSameGame(rec: GameRecord, stored: Iterable<GameRecord>): GameRecord | undefined {
  for (const s of stored) {
    if (s.id === rec.id) continue;
    // Two different chess.com URLs are two different games.
    if (s.url && rec.url) continue;
    if (sameGame(s, rec)) return s;
  }
  return undefined;
}
