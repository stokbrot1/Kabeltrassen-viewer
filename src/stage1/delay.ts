/**
 * Stage 1 publish-delay test: how long after a game ends does it appear in
 * the monthly API? Pure state machine, unit-tested; the page drives it.
 *
 * Usage: finish a game, then tap Start. The page checks once a minute (and
 * immediately whenever the page becomes visible again).
 */
import type { ChessComApiGame } from '../shared/types';

/** A game that ended this long before Start counts as "the game you just finished". */
export const RECENT_WINDOW_S = 15 * 60;
export const CHECK_INTERVAL_MS = 60_000;
export const GIVE_UP_AFTER_MS = 90 * 60_000;

export interface FoundGame {
  url: string;
  endTime: number; // unix s
  opponent: string;
  /** When we first saw it (ms). */
  seenAt: number;
  /** Last check before that which did not have it (ms), if any. */
  lastMissAt?: number;
}

export interface DelayState {
  username: string;
  startedAt: number; // ms
  checks: number;
  lastCheckAt?: number;
  /** end_time of the newest game seen at the first check (s), when nothing recent was there. */
  baselineEnd?: number;
  /** URLs the user rejected with "not this game". */
  ignored: string[];
  found?: FoundGame;
  status: 'waiting' | 'found' | 'gave-up';
  lastError?: string;
}

export function startDelay(username: string, now: number): DelayState {
  return { username, startedAt: now, checks: 0, ignored: [], status: 'waiting' };
}

function opponentOf(g: ChessComApiGame, me: string): string {
  return g.white.username.toLowerCase() === me.toLowerCase() ? g.black.username : g.white.username;
}

/** Applies one successful check. `games` are all games from the fetched months. */
export function applyCheck(state: DelayState, games: ChessComApiGame[], now: number): DelayState {
  if (state.status !== 'waiting') return state;
  const s: DelayState = { ...state, checks: state.checks + 1, lastCheckAt: now };
  delete s.lastError;
  const candidates = games.filter((g) => !s.ignored.includes(g.url)).sort((a, b) => b.end_time - a.end_time);
  const newest = candidates[0];

  let hit: ChessComApiGame | undefined;
  if (state.checks === 0 && state.baselineEnd === undefined) {
    // First check: the game may already be there.
    if (newest && newest.end_time * 1000 >= state.startedAt - RECENT_WINDOW_S * 1000) hit = newest;
    else s.baselineEnd = newest?.end_time ?? 0;
  } else {
    const base = s.baselineEnd ?? 0;
    hit = candidates.find((g) => g.end_time > base);
  }

  if (hit) {
    const found: FoundGame = { url: hit.url, endTime: hit.end_time, opponent: opponentOf(hit, s.username), seenAt: now };
    if (state.lastCheckAt !== undefined) found.lastMissAt = state.lastCheckAt;
    s.found = found;
    s.status = 'found';
  } else if (now - s.startedAt > GIVE_UP_AFTER_MS) {
    s.status = 'gave-up';
  }
  return s;
}

/** "Not this game": ignore the found game and keep waiting for a newer one. */
export function rejectFound(state: DelayState): DelayState {
  if (!state.found) return state;
  const { found, ...rest } = state;
  return { ...rest, ignored: [...state.ignored, found.url], baselineEnd: Math.max(state.baselineEnd ?? 0, found.endTime), status: 'waiting' };
}

/**
 * Delay range in seconds: the game appeared after `min` and by `max` seconds.
 * `min` is undefined when it was already there at the first check.
 */
export function delayRange(f: FoundGame): { min?: number; max: number } {
  const max = Math.max(0, Math.round(f.seenAt / 1000 - f.endTime));
  if (f.lastMissAt === undefined) return { max };
  return { min: Math.max(0, Math.round(f.lastMissAt / 1000 - f.endTime)), max };
}

export function formatDuration(s: number): string {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
}
