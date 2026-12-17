/**
 * Minimal chess.com public API client.
 *
 * Facts checked December 2026 (see DECISIONS.md):
 * - Responses carry `Access-Control-Allow-Origin: *` for plain GETs.
 * - A CORS preflight (OPTIONS) is answered with 403, so requests must stay
 *   "simple": no custom headers. Never add headers here.
 * - Requests are sent one at a time; parallel requests can return 429.
 */
import type { ApiErrorKind, ApiResult, ChessComMonthlyGames, ChessComProfile, ChessComStats } from '../shared/types';

export const API_BASE = 'https://api.chess.com/pub/player';

/** chess.com usernames: 3 to 25 letters, digits, `_` or `-`. */
const USERNAME_RE = /^[A-Za-z0-9_-]{3,25}$/;

export function normaliseUsername(raw: string): string | null {
  const u = raw.trim().replace(/^@/, '');
  return USERNAME_RE.test(u) ? u.toLowerCase() : null;
}

export function profileUrl(username: string): string {
  return `${API_BASE}/${encodeURIComponent(username.toLowerCase())}`;
}
export function statsUrl(username: string): string {
  return `${profileUrl(username)}/stats`;
}
export function monthlyUrl(username: string, year: number, month: number): string {
  return `${profileUrl(username)}/games/${year}/${String(month).padStart(2, '0')}`;
}

/** Months to fetch at `now` (UTC): the current one, plus the previous one in the first two days of a month. */
export function monthsToFetch(now: Date, currentMonthEmpty = false): Array<{ year: number; month: number }> {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const out = [{ year: y, month: m }];
  if (currentMonthEmpty || now.getUTCDate() <= 2) out.push(m === 1 ? { year: y - 1, month: 12 } : { year: y, month: m - 1 });
  return out;
}

export function classifyStatus(status: number): ApiErrorKind {
  if (status === 404 || status === 410) return 'not-found';
  if (status === 429) return 'rate-limited';
  return 'server';
}

/** One plain sentence per error kind, for the UI. */
export function errorSentence(kind: ApiErrorKind, username?: string): string {
  switch (kind) {
    case 'not-found': return username ? `chess.com has no player called “${username}”.` : 'chess.com does not know that player.';
    case 'rate-limited': return 'chess.com asked us to slow down. Trying again in a moment.';
    case 'blocked': return 'This browser could not reach chess.com.';
    case 'offline': return 'You are offline.';
    case 'server': return 'chess.com is not answering properly right now.';
    case 'bad-data': return 'chess.com sent something unexpected.';
  }
}

/* One-at-a-time queue: every request waits for the previous one. */
let queue: Promise<unknown> = Promise.resolve();

export function getJson<T>(url: string, fetchImpl: typeof fetch = fetch): Promise<ApiResult<T>> {
  const run = async (): Promise<ApiResult<T>> => {
    const t0 = performance.now();
    const ms = () => Math.round(performance.now() - t0);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, error: 'offline', ms: 0 };
    let res: Response;
    try {
      // `cache: 'no-store'` adds no request header, so it does not trigger a preflight.
      res = await fetchImpl(url, { cache: 'no-store' });
    } catch {
      return { ok: false, error: 'blocked', ms: ms() };
    }
    if (!res.ok) return { ok: false, error: classifyStatus(res.status), status: res.status, ms: ms() };
    try {
      return { ok: true, data: (await res.json()) as T, ms: ms() };
    } catch {
      return { ok: false, error: 'bad-data', status: res.status, ms: ms() };
    }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

export const fetchProfile = (u: string, f?: typeof fetch) => getJson<ChessComProfile>(profileUrl(u), f);
export const fetchStats = (u: string, f?: typeof fetch) => getJson<ChessComStats>(statsUrl(u), f);
export const fetchMonthly = (u: string, y: number, m: number, f?: typeof fetch) =>
  getJson<ChessComMonthlyGames>(monthlyUrl(u, y, m), f);
export const fetchArchives = (u: string, f?: typeof fetch) =>
  getJson<{ archives: string[] }>(`${profileUrl(u)}/games/archives`, f);
