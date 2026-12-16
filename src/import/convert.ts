/**
 * chess.com API games → GameRecord, and the cheap PGN helpers used to recognise the same game
 * from different sources (no full chess.js parse per API game: a month can hold hundreds).
 */
import type { ChessComApiGame, GameRecord, GameResult } from '../shared/types';

/** `2026.12.05`, `2026-12-05`, `2026/12/05` → `2026-12-05`. Unknown dates (`????.??.??`) → undefined. */
export function normaliseDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const m = /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/.exec(raw.trim());
  if (!m) return undefined;
  return `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
}

export function pgnHeader(pgn: string, name: string): string | undefined {
  const m = new RegExp(`^\\s*\\[${name}\\s+"([^"]*)"\\s*\\]`, 'm').exec(pgn);
  return m ? m[1] : undefined;
}

/** The SAN moves of a PGN without numbers, comments, clocks, variations, NAGs or annotations. */
export function sanMoves(pgn: string): string[] {
  let body = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ');
  body = body.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  // Remove variations (possibly nested).
  for (let i = 0; i < 10 && /\([^()]*\)/.test(body); i++) body = body.replace(/\([^()]*\)/g, ' ');
  return body
    .split(/\s+/)
    .map((t) => t.replace(/^\d+\.+/, '').replace(/[+#!?]+$/g, '').replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O'))
    .filter((t) => t && !/^\$\d+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) && !/^\d+\.*$/.test(t));
}

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

/** Result from the API player objects, falling back to the PGN header. `*` = not finished. */
export function apiResult(g: ChessComApiGame): GameResult {
  if (g.white.result === 'win') return '1-0';
  if (g.black.result === 'win') return '0-1';
  if (DRAWS.has(g.white.result) && DRAWS.has(g.black.result)) return '1/2-1/2';
  const h = g.pgn ? pgnHeader(g.pgn, 'Result') : undefined;
  return h === '1-0' || h === '0-1' || h === '1/2-1/2' ? h : '*';
}

/** Which of my accounts (lowercased ids) played a game. */
export function myAccountsOf(white: string, black: string, accountIds: readonly string[]): string[] {
  const w = white.toLowerCase();
  const b = black.toLowerCase();
  return accountIds.filter((id) => id === w || id === b);
}

export type ConvertResult = { ok: true; record: GameRecord } | { ok: false; skip: 'variant' | 'unfinished' | 'no-pgn' };

export function apiGameToRecord(g: ChessComApiGame, accountIds: readonly string[]): ConvertResult {
  if (g.rules !== 'chess') return { ok: false, skip: 'variant' };
  if (!g.pgn || !g.url) return { ok: false, skip: 'no-pgn' };
  const result = apiResult(g);
  if (result === '*' || pgnHeader(g.pgn, 'Result') === '*') return { ok: false, skip: 'unfinished' };
  const record: GameRecord = {
    id: g.url,
    url: g.url,
    pgn: g.pgn,
    white: { username: g.white.username, ...(g.white.rating ? { rating: g.white.rating } : {}) },
    black: { username: g.black.username, ...(g.black.rating ? { rating: g.black.rating } : {}) },
    result,
    endTime: g.end_time,
    timeControl: g.time_control,
    myAccounts: myAccountsOf(g.white.username, g.black.username, accountIds),
    source: 'api',
  };
  if (g.accuracies && typeof g.accuracies.white === 'number' && typeof g.accuracies.black === 'number') {
    record.chesscomAccuracy = { white: g.accuracies.white, black: g.accuracies.black };
  }
  return { ok: true, record };
}

/** Sort key (Unix seconds): the end time, else the end of the PGN's date, else 0. */
export function sortKey(g: GameRecord): number {
  if (g.endTime) return g.endTime;
  const d = normaliseDate(pgnHeader(g.pgn, 'Date'));
  return d ? Date.parse(`${d}T23:59:59Z`) / 1000 : 0;
}

export function newestFirst(a: GameRecord, b: GameRecord): number {
  return sortKey(b) - sortKey(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Same chess.com game seen by another of my accounts or a later sync: newer data wins, my accounts are united. */
export function mergeSameUrl(old: GameRecord, next: GameRecord): GameRecord {
  const merged: GameRecord = { ...old, ...next, myAccounts: [...new Set([...old.myAccounts, ...next.myAccounts])] };
  if (!next.chesscomAccuracy && old.chesscomAccuracy) merged.chesscomAccuracy = old.chesscomAccuracy;
  return merged;
}

export function sameRecord(a: GameRecord, b: GameRecord): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
