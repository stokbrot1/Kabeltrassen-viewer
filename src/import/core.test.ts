import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryAdapter } from '../data/memory';
import { createRepo, type Repo } from '../data/repo';
import { makeMonthly, REFERENCE_END_TIME } from '../shared/fixtures/apiMonthly';
import { REFERENCE_PGN } from '../shared/fixtures/referenceGame';
import type { Account, ApiResult, ChessComApiGame, ChessComMonthlyGames, ChessComProfile, ChessComStats, GameReport, PlayerSummary } from '../shared/types';
import { LibraryCore, POLL_INTERVAL, POLL_WINDOW, WAIT_INTERVAL, type ApiClient } from './core';

const REF_URL = 'https://www.chess.com/game/live/100000000001';
const ref = makeMonthly().games[0]!;

function game(id: number, white: string, black: string, endTime: number, over: Partial<ChessComApiGame> = {}): ChessComApiGame {
  return { ...ref, url: `https://www.chess.com/game/live/${id}`, end_time: endTime, white: { ...ref.white, username: white }, black: { ...ref.black, username: black }, ...over };
}

const ok = <T,>(data: T): ApiResult<T> => ({ ok: true, data, ms: 1 });
const fail = (error: 'not-found' | 'rate-limited' | 'server' | 'offline'): ApiResult<never> => ({ ok: false, error, ms: 1 });

/** A fake chess.com: monthly data per `user/YYYY/MM` (lowercase), call log, parallelism check. */
class FakeApi {
  months = new Map<string, ChessComApiGame[] | (() => ApiResult<ChessComMonthlyGames>)>();
  profiles = new Map<string, ChessComProfile>();
  archiveList = new Map<string, string[]>();
  missing = new Set<string>();
  stats = new Map<string, ChessComStats>();
  calls: Array<{ url: string; at: number }> = [];
  inFlight = 0;
  maxInFlight = 0;

  private async track<T>(url: string, fn: () => ApiResult<T>): Promise<ApiResult<T>> {
    this.calls.push({ url, at: Date.now() });
    this.inFlight++;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    await Promise.resolve();
    this.inFlight--;
    return fn();
  }
  monthly(u: string, y: number, m: number) {
    const key = `${u.toLowerCase()}/${y}/${String(m).padStart(2, '0')}`;
    return this.track(key, () => {
      if (this.missing.has(u.toLowerCase())) return fail('not-found');
      const v = this.months.get(key);
      if (typeof v === 'function') return v();
      return ok({ games: v ?? [] });
    });
  }
  profile(u: string) {
    return this.track(`profile/${u}`, () => {
      const p = this.profiles.get(u.toLowerCase());
      return p ? ok(p) : fail('not-found');
    });
  }
  archives(u: string) {
    return this.track(`archives/${u.toLowerCase()}`, () => {
      const a = this.archiveList.get(u.toLowerCase());
      return a ? ok({ archives: a }) : fail('not-found');
    });
  }
  stats_(u: string) {
    return this.stats.get(u.toLowerCase()) ?? {};
  }
}
function client(api: FakeApi): ApiClient {
  return { monthly: (u, y, m) => api.monthly(u, y, m), profile: (u) => api.profile(u), stats: async (u) => ok(api.stats_(u)), archives: (u) => api.archives(u) };
}

const acc = (id: string, username = id, addedAt = 1): Account => ({ id, username, addedAt });
const side = (accuracy: number): PlayerSummary => ({ accuracy, counts: {} as PlayerSummary['counts'], gameRating: 0, moveCount: 0 });
const report = (gameId: string): GameReport => ({ gameId, moves: [], positions: [], white: side(90), black: side(80), progress: 1, complete: true, scoringVersion: 1 });

let repo: Repo;
let api: FakeApi;
let core: LibraryCore;

async function setup(accounts: Account[] = [], opts: { fragment?: string } = {}) {
  for (const a of accounts) await repo.putAccount(a);
  core = new LibraryCore({ repo, api: client(api), scoringVersion: 1 });
  await core.start(opts);
  await core.refresh();
  return core;
}
const snap = () => core.getSnapshot();
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-16T12:00:00Z') });
  repo = createRepo(memoryAdapter());
  api = new FakeApi();
});
afterEach(() => {
  core?.dispose();
  vi.useRealTimers();
});

describe('sync', () => {
  it('stores a game both of my accounts played once, listing both accounts', async () => {
    api.months.set('stokbrot/2026/12', [ref]);
    api.months.set('fahadkhan1059/2026/12', [ref]);
    await setup([acc('stokbrot', 'StokBrot', 1), acc('fahadkhan1059', 'fahadkhan1059', 2)]);
    expect(snap().games).toHaveLength(1);
    expect(snap().games[0]!.myAccounts).toEqual(['stokbrot', 'fahadkhan1059']);
    expect(snap().newest?.id).toBe(REF_URL);
    core.select({ kind: 'one', accountId: 'fahadkhan1059' });
    expect(snap().games).toHaveLength(1);
    expect(api.maxInFlight).toBe(1);
  });

  it('matches usernames case-insensitively and skips variants and unfinished games', async () => {
    api.months.set('stokbrot/2026/12', [
      game(1, 'STOKBROT', 'x', REFERENCE_END_TIME),
      game(2, 'StokBrot', 'y', REFERENCE_END_TIME + 10, { rules: 'chess960' }),
      game(3, 'stokbrot', 'z', REFERENCE_END_TIME + 20, { white: { ...ref.white, username: 'stokbrot', result: 'playing' }, black: { ...ref.black, username: 'z', result: 'playing' }, pgn: REFERENCE_PGN.replace('[Result "1-0"]', '[Result "*"]') }),
    ]);
    await setup([acc('stokbrot', 'StokBrot')]);
    expect(snap().games.map((g) => g.id)).toEqual(['https://www.chess.com/game/live/1']);
    expect(snap().games[0]!.myAccounts).toEqual(['stokbrot']);
  });

  it('fetches only the current month mid-month, the previous one when the current is empty', async () => {
    api.months.set('a/2026/12', [game(1, 'a', 'x', REFERENCE_END_TIME)]);
    await setup([acc('a')]);
    expect(api.calls.map((c) => c.url)).toEqual(['a/2026/12']);
    api.calls = [];
    api.months.set('a/2026/12', []);
    await core.refresh();
    expect(api.calls.map((c) => c.url)).toEqual(['a/2026/12', 'a/2026/11']);
  });

  it('also fetches the previous month in the first two days, across the year boundary', async () => {
    vi.setSystemTime(Date.parse('2027-01-02T08:00:00Z'));
    api.months.set('a/2027/01', [game(1, 'a', 'x', REFERENCE_END_TIME)]);
    await setup([acc('a')]);
    expect(api.calls.map((c) => c.url)).toEqual(['a/2027/01', 'a/2026/12']);
  });

  it('shows the other accounts when one fails and names the failed one', async () => {
    api.months.set('good/2026/12', [game(1, 'good', 'x', REFERENCE_END_TIME)]);
    api.months.set('bad/2026/12', () => fail('server'));
    await setup([acc('bad', 'bad', 1), acc('good', 'good', 2)]);
    expect(snap().games).toHaveLength(1);
    expect(snap().statuses).toEqual([
      { accountId: 'bad', state: 'error', error: 'server' },
      { accountId: 'good', state: 'ok', lastSync: Date.now() },
    ]);
    expect(snap().syncing).toBe(false);
  });

  it('backs off after a 429 and retries, never in parallel', async () => {
    let n = 0;
    api.months.set('a/2026/12', () => (n++ === 0 ? fail('rate-limited') : ok({ games: [game(1, 'a', 'x', REFERENCE_END_TIME)] })));
    for (const a of [acc('a')]) await repo.putAccount(a);
    core = new LibraryCore({ repo, api: client(api), scoringVersion: 1 });
    await core.start();
    const done = core.refresh();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(api.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(api.calls).toHaveLength(2);
    expect(api.calls[1]!.at - api.calls[0]!.at).toBe(5_000);
    expect(snap().games).toHaveLength(1);
    expect(api.maxInFlight).toBe(1);
  });

  it('reports rate-limited after repeated 429s', async () => {
    api.months.set('a/2026/12', () => fail('rate-limited'));
    await repo.putAccount(acc('a'));
    core = new LibraryCore({ repo, api: client(api), scoringVersion: 1 });
    await core.start();
    const done = core.refresh();
    await vi.advanceTimersByTimeAsync(30_000);
    await done;
    expect(api.calls).toHaveLength(3);
    expect(snap().statuses[0]).toMatchObject({ state: 'error', error: 'rate-limited' });
  });

  it('adding an account while chess.com is busy says so within about 5 s', async () => {
    core = new LibraryCore({ repo, api: client(api), scoringVersion: 1 });
    await core.start();
    let n = 0;
    api.profile = () => {
      n++;
      return Promise.resolve(fail('rate-limited'));
    };
    const r = core.addAccount('stokbrot');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await r).toEqual({ ok: false, error: 'rate-limited' });
    expect(n).toBe(2);
    // A second try during the cooldown answers at once instead of waiting a minute.
    const r2 = core.addAccount('stokbrot');
    await vi.advanceTimersByTimeAsync(0);
    expect(await r2).toEqual({ ok: false, error: 'rate-limited' });
  });

  it('keeps games and the selection across restarts', async () => {
    api.months.set('a/2026/12', [game(1, 'a', 'x', REFERENCE_END_TIME)]);
    api.months.set('b/2026/12', [game(2, 'y', 'b', REFERENCE_END_TIME)]);
    await setup([acc('a', 'a', 1), acc('b', 'b', 2)]);
    core.select({ kind: 'one', accountId: 'b' });
    core.dispose();
    api.months.clear();
    core = new LibraryCore({ repo, api: client(api), scoringVersion: 1 });
    await core.start();
    expect(snap().ready).toBe(true);
    expect(snap().selection).toEqual({ kind: 'one', accountId: 'b' });
    expect(snap().games.map((g) => g.id)).toEqual(['https://www.chess.com/game/live/2']);
  });
});

describe('quiet polling', () => {
  async function reviewedSetup() {
    api.months.set('a/2026/12', [game(1, 'a', 'x', REFERENCE_END_TIME)]);
    api.months.set('b/2026/12', [game(2, 'b', 'y', REFERENCE_END_TIME - 100)]);
    await repo.putReport(report('https://www.chess.com/game/live/1'), true);
    await setup([acc('a', 'a', 1), acc('b', 'b', 2)]);
    await flush();
    api.calls = [];
  }

  it('re-checks every 20 s for 3 minutes, alternating accounts, when the newest game is reviewed', async () => {
    await reviewedSetup();
    expect(core.polling).toBe(true);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL - 1);
    expect(api.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(api.calls.map((c) => c.url)).toEqual(['a/2026/12']);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL);
    expect(api.calls.map((c) => c.url)).toEqual(['a/2026/12', 'b/2026/12']);
    await vi.advanceTimersByTimeAsync(POLL_WINDOW);
    expect(api.calls).toHaveLength(POLL_WINDOW / POLL_INTERVAL);
    expect(core.polling).toBe(false);
    expect(snap().syncing).toBe(false);
  });

  it('switches to a new game when it arrives', async () => {
    await reviewedSetup();
    api.months.set('b/2026/12', [game(2, 'b', 'y', REFERENCE_END_TIME - 100), game(3, 'b', 'z', REFERENCE_END_TIME + 500)]);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL * 2);
    expect(snap().newest?.id).toBe('https://www.chess.com/game/live/3');
    expect(core.polling).toBe(false);
  });

  it('stops polling and keeps the current game once I interact', async () => {
    await reviewedSetup();
    core.markInteracting();
    expect(core.polling).toBe(false);
    await vi.advanceTimersByTimeAsync(POLL_WINDOW);
    expect(api.calls).toHaveLength(0);
    api.months.set('a/2026/12', [game(1, 'a', 'x', REFERENCE_END_TIME), game(4, 'a', 'w', REFERENCE_END_TIME + 900)]);
    await core.refresh();
    expect(snap().games[0]!.id).toBe('https://www.chess.com/game/live/4');
    expect(snap().newest?.id).toBe('https://www.chess.com/game/live/1');
    core.select({ kind: 'all' });
    expect(snap().newest?.id).toBe('https://www.chess.com/game/live/4');
  });

  it('only polls the selected account', async () => {
    await reviewedSetup();
    core.select({ kind: 'one', accountId: 'a' });
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL * 3);
    expect(api.calls.map((c) => c.url)).toEqual(['a/2026/12', 'a/2026/12', 'a/2026/12']);
  });

  it('does not poll when the newest game is not reviewed', async () => {
    api.months.set('a/2026/12', [game(1, 'a', 'x', REFERENCE_END_TIME)]);
    await setup([acc('a')]);
    expect(core.polling).toBe(false);
  });
});

describe('shared and pasted games', () => {
  it('uses a pasted PGN directly and merges it with the API record later, moving its report', async () => {
    await setup([acc('stokbrot')]);
    await core.openText(REFERENCE_PGN);
    const inc = snap().incoming;
    expect(inc?.kind).toBe('game');
    if (inc?.kind !== 'game') return;
    expect(inc.game.id).toMatch(/^pgn:/);
    expect(inc.game.myAccounts).toEqual(['stokbrot']);
    expect(snap().games.map((g) => g.id)).toEqual([inc.game.id]);
    await repo.putReport(report(inc.game.id), true);
    await flush();
    expect(snap().reviewed.has(inc.game.id)).toBe(true);

    api.months.set('stokbrot/2026/12', [{ ...ref, pgn: ref.pgn!.replace('2026-12-05', '2026.12.05'), accuracies: { white: 91.6, black: 80.6 } }]);
    await core.refresh();
    await flush();
    expect(snap().games.map((g) => g.id)).toEqual([REF_URL]);
    expect(snap().games[0]!.chesscomAccuracy).toEqual({ white: 91.6, black: 80.6 });
    expect(snap().reviewed.has(REF_URL)).toBe(true);
    expect(snap().reviewed.has(inc.game.id)).toBe(false);
    expect((await repo.getReport(inc.game.id))?.gameId).toBe(REF_URL);
    expect((await repo.listGames()).map((g) => g.id)).toEqual([REF_URL]);
  });

  it('opens the stored API record when the shared PGN is already known', async () => {
    api.months.set('stokbrot/2026/12', [ref]);
    await setup([acc('stokbrot')]);
    await core.openText(REFERENCE_PGN);
    expect(snap().incoming).toMatchObject({ kind: 'game', game: { id: REF_URL } });
    expect(snap().games).toHaveLength(1);
  });

  it('reviews a shared game of other players without listing it', async () => {
    await setup([acc('someone')]);
    await core.openText(REFERENCE_PGN);
    expect(snap().incoming?.kind).toBe('game');
    expect(snap().games).toHaveLength(0);
  });

  it('names unusable input', async () => {
    await setup();
    await core.openText('just some words');
    expect(snap().incoming).toEqual({ kind: 'unusable', reason: 'not-a-game' });
    core.clearIncoming();
    expect(snap().incoming).toBeNull();
  });

  it('turns a pending Android share into incoming at startup', async () => {
    const kv = memoryAdapter();
    repo = createRepo(kv);
    await kv.put('meta', 'pendingShare', { files: [{ kind: 'text', name: 'g.pgn', type: 'application/x-chess-pgn', text: REFERENCE_PGN }], receivedAt: 1 });
    await setup();
    expect(snap().incoming).toMatchObject({ kind: 'game', game: { source: 'share' } });
    expect(await kv.get('meta', 'pendingShare')).toBeUndefined();
  });

  it('reads a #pgn= fragment at startup', async () => {
    await setup([], { fragment: `#pgn=${encodeURIComponent(REFERENCE_PGN)}` });
    expect(snap().incoming).toMatchObject({ kind: 'game', game: { white: { username: 'stokbrot' } } });
  });
});

describe('links', () => {
  it('opens a linked game found in the monthly data', async () => {
    api.months.set('stokbrot/2026/12', [ref]);
    await setup([acc('stokbrot')]);
    await core.openText('https://www.chess.com/analysis/game/live/100000000001?tab=review');
    expect(snap().incoming).toMatchObject({ kind: 'game', game: { id: REF_URL } });
  });

  it('waits for an unpublished game and re-checks every 20 s', async () => {
    await setup([acc('stokbrot')]);
    api.calls = [];
    await core.openText(REF_URL);
    expect(snap().incoming).toEqual({ kind: 'waiting', url: REF_URL });
    await flush();
    expect(api.calls).toHaveLength(2); // immediate check: current month (empty) + previous
    expect(snap().incoming?.kind).toBe('waiting');
    api.months.set('stokbrot/2026/12', [ref]);
    await vi.advanceTimersByTimeAsync(WAIT_INTERVAL);
    expect(snap().incoming).toMatchObject({ kind: 'game', game: { id: REF_URL } });
    api.calls = [];
    await vi.advanceTimersByTimeAsync(WAIT_INTERVAL * 3);
    expect(api.calls).toHaveLength(0);
  });

  it('finds a shared game of other players through the names in the share text', async () => {
    const SHARE = 'Check out this #chess game: Check out this #chess game: Julian_nds vs PapaSantiSuk - https://www.chess.com/live/game/189807658856';
    const theirs = game(189807658856, 'Julian_nds', 'PapaSantiSuk', REFERENCE_END_TIME);
    api.months.set('julian_nds/2026/12', [theirs]);
    await setup([acc('stokbrot')]);
    await core.openText(SHARE);
    await flush();
    expect(snap().incoming).toMatchObject({ kind: 'game', game: { id: 'https://www.chess.com/game/live/189807658856' } });
    expect(api.maxInFlight).toBe(1);
  });

  it('searches older months from the archive list, and the second player if the first is unknown', async () => {
    const SHARE = 'Ghost_x vs Julian_nds - https://www.chess.com/game/live/42424242';
    api.missing.add('ghost_x');
    api.archiveList.set('julian_nds', ['2026/05', '2026/09', '2026/10', '2026/11', '2026/12'].map((m) => `https://api.chess.com/pub/player/julian_nds/games/${m}`));
    api.months.set('julian_nds/2026/09', [game(42424242, 'Ghost_x', 'Julian_nds', REFERENCE_END_TIME)]);
    await setup();
    await core.openText(SHARE);
    expect(snap().incoming?.kind).not.toBe('need-account');
    await flush();
    expect(snap().incoming).toMatchObject({ kind: 'game', game: { id: 'https://www.chess.com/game/live/42424242' } });
    const urls = api.calls.map((c) => c.url);
    expect(urls).toEqual(['ghost_x/2026/12', 'julian_nds/2026/12', 'julian_nds/2026/11', 'archives/julian_nds', 'julian_nds/2026/10', 'julian_nds/2026/09']);
  });

  it('keeps checking the current month of the players while a shared game is unpublished', async () => {
    await setup();
    await core.openText('Julian_nds vs PapaSantiSuk - https://www.chess.com/game/live/777');
    await flush();
    expect(snap().incoming?.kind).toBe('waiting');
    api.months.set('julian_nds/2026/12', [game(777, 'Julian_nds', 'PapaSantiSuk', REFERENCE_END_TIME)]);
    api.calls = [];
    await vi.advanceTimersByTimeAsync(WAIT_INTERVAL);
    expect(api.calls.map((c) => c.url)).toEqual(['julian_nds/2026/12']);
    expect(snap().incoming).toMatchObject({ kind: 'game', game: { id: 'https://www.chess.com/game/live/777' } });
  });

  it('says when a linked game is a variant', async () => {
    api.months.set('stokbrot/2026/12', [{ ...ref, rules: 'crazyhouse' }]);
    await setup([acc('stokbrot')]);
    await core.openText(REF_URL);
    expect(snap().incoming).toEqual({ kind: 'unusable', reason: 'variant' });
  });

  it('asks for an account first, then resolves the link after it is added', async () => {
    await setup();
    await core.openText(REF_URL);
    expect(snap().incoming).toEqual({ kind: 'need-account', url: REF_URL });
    api.profiles.set('stokbrot', { username: 'stokbrot' });
    api.months.set('stokbrot/2026/12', [ref]);
    const r = await core.addAccount('stokbrot');
    expect(r.ok).toBe(true);
    await flush();
    await flush();
    expect(snap().incoming).toMatchObject({ kind: 'game', game: { id: REF_URL } });
  });
});

describe('accounts', () => {
  it('validates, checks with chess.com, picks a representative rating and rejects duplicates', async () => {
    await setup();
    expect(await core.addAccount('no spaces allowed')).toEqual({ ok: false, error: 'invalid' });
    expect(await core.addAccount('nobody')).toEqual({ ok: false, error: 'not-found' });
    api.profiles.set('stokbrot', { username: 'StokBrot', avatar: 'https://img/x.png' });
    api.stats.set('stokbrot', { chess_blitz: { last: { rating: 650, date: 1 } }, chess_daily: { last: { rating: 900, date: 1 } } });
    const r = await core.addAccount(' @StokBrot ');
    expect(r).toEqual({ ok: true, account: { id: 'stokbrot', username: 'StokBrot', avatarUrl: 'https://img/x.png', rating: 650, addedAt: Date.now() } });
    expect(await core.addAccount('stokbrot')).toEqual({ ok: false, error: 'duplicate' });
    expect((await repo.listAccounts()).map((a) => a.id)).toEqual(['stokbrot']);
    expect(snap().statuses.map((s) => s.accountId)).toEqual(['stokbrot']);
  });

  it('removes an account with the games only it played, keeps reports, resets the selection', async () => {
    api.months.set('a/2026/12', [game(1, 'a', 'x', REFERENCE_END_TIME), game(3, 'a', 'b', REFERENCE_END_TIME + 5)]);
    api.months.set('b/2026/12', [game(2, 'b', 'y', REFERENCE_END_TIME), game(3, 'a', 'b', REFERENCE_END_TIME + 5)]);
    await repo.putReport(report('https://www.chess.com/game/live/1'), true);
    await setup([acc('a', 'a', 1), acc('b', 'b', 2)]);
    core.select({ kind: 'one', accountId: 'a' });
    await core.removeAccount('a');
    expect(snap().selection).toEqual({ kind: 'all' });
    expect(snap().accounts.map((a) => a.id)).toEqual(['b']);
    expect(snap().games.map((g) => g.id).sort()).toEqual(['https://www.chess.com/game/live/2', 'https://www.chess.com/game/live/3']);
    expect(snap().games.find((g) => g.id.endsWith('/3'))!.myAccounts).toEqual(['b']);
    expect((await repo.listGames()).map((g) => g.id).sort()).toEqual(['https://www.chess.com/game/live/2', 'https://www.chess.com/game/live/3']);
    expect(await repo.getReport('https://www.chess.com/game/live/1')).toBeDefined();
  });
});
