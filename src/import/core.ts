/**
 * The library's logic without React: accounts, sync with chess.com, quiet polling, shared games,
 * links and storage. `useLibraryImpl.ts` wraps it for the screens. Every rule of the contract in
 * `src/app/library.ts` lives here.
 *
 * Requests: all network work runs through one serial task queue (and `getJson` keeps its own
 * one-at-a-time queue), so requests are never parallel. A 429 sets a cooldown: the request is
 * retried after 5 s and then 15 s; quiet polls skip their turn while a cooldown runs.
 */
import { normaliseUsername } from '../api/chesscom';
import type { Repo, ReviewedIndex } from '../data/repo';
import type { SharePayload } from '../data/share';
import type {
  Account,
  AccountSelection,
  ApiErrorKind,
  ApiResult,
  ChessComApiGame,
  ChessComMonthlyGames,
  ChessComProfile,
  ChessComStats,
  GameRecord,
} from '../shared/types';
import type { AccountStatus, AddAccountResult, Incoming } from '../app/library';
import { apiGameToRecord, mergeSameUrl, myAccountsOf, newestFirst, sameRecord } from './convert';
import { interpretShare, interpretText, parseFragment, type Interpreted } from './interpret';
import { linkMatchesUrl, parseGameLink, type GameLink } from './links';
import { findSameGame, mergeSharedWithApi } from './match';

export interface ApiClient {
  monthly(username: string, year: number, month: number): Promise<ApiResult<ChessComMonthlyGames>>;
  profile(username: string): Promise<ApiResult<ChessComProfile>>;
  stats(username: string): Promise<ApiResult<ChessComStats>>;
  /** Monthly archive URLs of a player (documented `/games/archives`). Optional. */
  archives?(username: string): Promise<ApiResult<{ archives: string[] }>>;
}

/** Months searched for a shared link of other players, newest first. */
const PLAYER_SEARCH_MONTHS = 8;

export interface CoreDeps {
  repo: Repo;
  api: ApiClient;
  /** Scoring version of reports that count as reviewed. */
  scoringVersion: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface CoreSnapshot {
  ready: boolean;
  accounts: Account[];
  selection: AccountSelection;
  statuses: AccountStatus[];
  games: GameRecord[];
  newest: GameRecord | null;
  reviewed: Map<string, { white: number; black: number }>;
  syncing: boolean;
  online: boolean;
  incoming: Incoming | null;
}

/* Timing (ms). */
export const POLL_INTERVAL = 20_000;
export const POLL_WINDOW = 180_000;
export const WAIT_INTERVAL = 20_000;
export const BACKOFF = [5_000, 15_000];
export const QUIET_COOLDOWN = 60_000;
/** Focus events closer together than this do not fetch again. */
export const FOCUS_THROTTLE = 5_000;
/** After being away this long, "interacting" is forgotten and the newest game is shown again. */
export const AWAY_RESET = 5 * 60_000;

type FetchOutcome = { ok: true; records: GameRecord[]; skipped: Map<string, 'variant' | 'unfinished' | 'no-pgn'> } | { ok: false; error: ApiErrorKind };

export class LibraryCore {
  private repo: Repo;
  private api: ApiClient;
  private version: number;
  private now: () => number;
  private sleep: (ms: number) => Promise<void>;

  private ready = false;
  private accounts: Account[] = [];
  private selection: AccountSelection = { kind: 'all' };
  private statuses: AccountStatus[] = [];
  private gamesById = new Map<string, GameRecord>();
  /** API urls that exist but are not importable (variants, unfinished). */
  private skipped = new Map<string, 'variant' | 'unfinished' | 'no-pgn'>();
  private reviewed = new Map<string, { white: number; black: number }>();
  private syncing = false;
  private online = true;
  private incoming: Incoming | null = null;
  private waitingLink: GameLink | null = null;
  private searchedDeep = false;
  private interacting = false;
  private pinnedId: string | null = null;
  private lastSync: Record<string, number> = {};

  private snapshot: CoreSnapshot;
  private listeners = new Set<() => void>();
  private tasks: Promise<unknown> = Promise.resolve();
  private refreshing: Promise<void> | null = null;
  private cooldownUntil = 0;
  private lastFocusFetch = 0;
  private hiddenAt: number | null = null;
  private disposed = false;

  private poll: { until: number; next: number; timer: ReturnType<typeof setTimeout> | null } | null = null;
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubReports: (() => void) | null = null;

  constructor(deps: CoreDeps) {
    this.repo = deps.repo;
    this.api = deps.api;
    this.version = deps.scoringVersion;
    this.now = deps.now ?? (() => Date.now());
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.snapshot = this.build();
  }

  /* ---------------------------------------------------------------- */
  /* Subscription                                                      */
  /* ---------------------------------------------------------------- */

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = (): CoreSnapshot => this.snapshot;

  private emit(): void {
    if (this.disposed) return;
    this.snapshot = this.build();
    this.listeners.forEach((l) => l());
  }

  private inView(): Account[] {
    const s = this.selection;
    return s.kind === 'all' ? this.accounts : this.accounts.filter((a) => a.id === s.accountId);
  }

  private build(): CoreSnapshot {
    const ids = new Set(this.inView().map((a) => a.id));
    const games = [...this.gamesById.values()].filter((g) => g.myAccounts.some((id) => ids.has(id))).sort(newestFirst);
    const pinned = this.interacting && this.pinnedId ? games.find((g) => g.id === this.pinnedId) : undefined;
    return {
      ready: this.ready,
      accounts: this.accounts,
      selection: this.selection,
      statuses: this.statuses,
      games,
      newest: pinned ?? games[0] ?? null,
      reviewed: this.reviewed,
      syncing: this.syncing,
      online: this.online,
      incoming: this.incoming,
    };
  }

  /** Runs network work one task at a time. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.tasks.then(fn, fn);
    this.tasks = p.catch(() => undefined);
    return p;
  }

  /* ---------------------------------------------------------------- */
  /* Startup                                                           */
  /* ---------------------------------------------------------------- */

  /**
   * Loads storage, takes a pending Android share and a `#pgn=`/`#game=` fragment (if given),
   * then fetches every account. Resolves once storage is loaded and incoming input is handled.
   */
  async start(opts: { fragment?: string; online?: boolean } = {}): Promise<void> {
    if (opts.online !== undefined) this.online = opts.online;
    const [accounts, games, selection, lastSync, index] = await Promise.all([
      this.repo.listAccounts(),
      this.repo.listGames(),
      this.repo.getSelection(),
      this.repo.getLastSync(),
      this.repo.reviewedIndex(),
    ]);
    this.accounts = accounts;
    this.lastSync = lastSync;
    this.statuses = accounts.map((a) => this.idleStatus(a.id));
    const ids = accounts.map((a) => a.id);
    const fixed: GameRecord[] = [];
    for (const g of games) {
      const mine = myAccountsOf(g.white.username, g.black.username, ids);
      const rec = mine.join() === g.myAccounts.join() ? g : { ...g, myAccounts: mine };
      if (rec !== g) fixed.push(rec);
      this.gamesById.set(rec.id, rec);
    }
    if (fixed.length) void this.repo.saveGames(fixed);
    if (selection && (selection.kind === 'all' || ids.includes(selection.accountId))) this.selection = selection;
    this.setReviewed(index);
    this.unsubReports = this.repo.onReportsChanged(() => void this.repo.reviewedIndex().then((i) => this.setReviewed(i, true)));
    this.ready = true;
    this.emit();

    await this.takePendingShare();
    if (opts.fragment) await this.handleFragment(opts.fragment);
    void this.refresh();
  }

  /** `#pgn=<urlencoded PGN>` or `#game=<urlencoded link>`. */
  async handleFragment(hash: string): Promise<void> {
    const frag = parseFragment(hash);
    if (frag) await this.handle(interpretText(frag.text, frag.kind === 'pgn' ? 'share' : 'link'));
  }

  dispose(): void {
    this.disposed = true;
    this.stopPoll();
    this.stopWaiting();
    this.unsubReports?.();
    this.listeners.clear();
  }

  private idleStatus(id: string): AccountStatus {
    const t = this.lastSync[id];
    return { accountId: id, state: 'idle', ...(t ? { lastSync: t } : {}) };
  }

  private setReviewed(index: ReviewedIndex, emit = false): void {
    const m = new Map<string, { white: number; black: number }>();
    for (const [id, e] of Object.entries(index)) if (e.scoringVersion === this.version) m.set(id, { white: e.white, black: e.black });
    this.reviewed = m;
    if (emit) this.emit();
  }

  /* ---------------------------------------------------------------- */
  /* Fetching                                                          */
  /* ---------------------------------------------------------------- */

  /**
   * One API call with 429 handling: back off 5 s, then 15 s; quiet calls never retry.
   * Interactive calls (someone is waiting on a form) wait at most 5 s and retry once, so the
   * "busy" sentence appears within seconds.
   */
  private async call<T>(fn: () => Promise<ApiResult<T>>, quiet = false, interactive = false): Promise<ApiResult<T>> {
    const backoff = interactive ? BACKOFF.slice(0, 1) : BACKOFF;
    for (let attempt = 0; ; attempt++) {
      const wait = this.cooldownUntil - this.now();
      if (wait > 0) {
        if (quiet) return { ok: false, error: 'rate-limited', ms: 0 };
        if (interactive && wait > BACKOFF[0]!) return { ok: false, error: 'rate-limited', ms: 0 };
        await this.sleep(wait);
      }
      const r = await fn();
      if (r.ok || r.error !== 'rate-limited') return r;
      const delay = quiet ? QUIET_COOLDOWN : backoff[attempt];
      this.cooldownUntil = this.now() + (delay ?? QUIET_COOLDOWN);
      if (quiet || delay === undefined) return r;
    }
  }

  /** The current month, plus the previous one when the current one has no games or in the first two days. */
  private async fetchAccount(a: Account, quiet = false): Promise<FetchOutcome> {
    const d = new Date(this.now());
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const ids = this.accounts.map((x) => x.id);
    const records: GameRecord[] = [];
    const skipped = new Map<string, 'variant' | 'unfinished' | 'no-pgn'>();
    const take = (games: ChessComApiGame[]) => {
      for (const g of Array.isArray(games) ? games : []) {
        const r = apiGameToRecord(g, ids);
        if (r.ok) records.push(r.record);
        else if (g.url) skipped.set(g.url, r.skip);
      }
    };
    const cur = await this.call(() => this.api.monthly(a.username, y, m), quiet);
    if (!cur.ok) return { ok: false, error: cur.error };
    if (!Array.isArray(cur.data?.games)) return { ok: false, error: 'bad-data' };
    take(cur.data.games);
    if (records.length === 0 || d.getUTCDate() <= 2) {
      const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
      const r = await this.call(() => this.api.monthly(a.username, prev.y, prev.m), quiet);
      if (r.ok && Array.isArray(r.data?.games)) take(r.data.games);
      else if (!r.ok && records.length === 0) return { ok: false, error: r.error };
    }
    return { ok: true, records, skipped };
  }

  /** Stores fetched games: one record per URL, shared copies merged into their API record. */
  private async apply(records: GameRecord[], skipped: Map<string, 'variant' | 'unfinished' | 'no-pgn'>): Promise<void> {
    for (const [u, s] of skipped) this.skipped.set(u, s);
    const puts: GameRecord[] = [];
    const deletes: string[] = [];
    for (const rec of records) {
      const old = this.gamesById.get(rec.id);
      if (old) {
        const merged = mergeSameUrl(old, rec);
        if (!sameRecord(old, merged)) {
          this.gamesById.set(merged.id, merged);
          puts.push(merged);
        }
        continue;
      }
      const shared = findSameGame(rec, [...this.gamesById.values()].filter((g) => !g.url));
      let next = rec;
      if (shared) {
        next = mergeSharedWithApi(shared, rec);
        this.gamesById.delete(shared.id);
        deletes.push(shared.id);
        await this.repo.rekeyReport(shared.id, next.id);
      }
      this.gamesById.set(next.id, next);
      puts.push(next);
    }
    if (puts.length || deletes.length) await this.repo.saveGames(puts, deletes);
  }

  private setStatus(id: string, s: Partial<AccountStatus>): void {
    this.statuses = this.statuses.map((x) => (x.accountId === id ? { accountId: id, state: s.state ?? x.state, ...(s.error ? { error: s.error } : {}), ...((s.lastSync ?? x.lastSync) ? { lastSync: s.lastSync ?? x.lastSync } : {}) } : x));
  }

  private async syncAccount(a: Account, quiet: boolean): Promise<boolean> {
    if (!quiet) {
      this.setStatus(a.id, { state: 'loading' });
      this.emit();
    }
    const before = this.snapshot.newest?.id;
    const r = await this.fetchAccount(a, quiet);
    if (!this.accounts.some((x) => x.id === a.id)) return false; // removed meanwhile
    if (r.ok) {
      await this.apply(r.records, r.skipped);
      const t = this.now();
      this.lastSync = { ...this.lastSync, [a.id]: t };
      void this.repo.setLastSync(this.lastSync);
      this.setStatus(a.id, { state: 'ok', lastSync: t });
    } else if (!quiet) {
      this.setStatus(a.id, { state: 'error', error: r.error });
    }
    this.emit();
    this.checkWaiting();
    return this.snapshot.newest?.id !== before;
  }

  /** Fetches every saved account, one after the other. Calls during a running refresh join it. */
  refresh(): Promise<void> {
    if (this.refreshing) return this.refreshing;
    const run = this.serial(async () => {
      if (this.accounts.length === 0) return;
      this.syncing = true;
      this.emit();
      for (const a of [...this.accounts]) await this.syncAccount(a, false);
      this.syncing = false;
      this.emit();
    }).finally(() => {
      this.refreshing = null;
      if (this.syncing) {
        this.syncing = false;
        this.emit();
      }
      this.maybeStartPoll();
    });
    this.refreshing = run;
    return run;
  }

  /** The app regained focus / became visible. */
  onFocus(): void {
    const t = this.now();
    if (this.hiddenAt !== null && t - this.hiddenAt >= AWAY_RESET) {
      this.interacting = false;
      this.pinnedId = null;
      this.emit();
    }
    this.hiddenAt = null;
    void this.takePendingShare();
    if (t - this.lastFocusFetch < FOCUS_THROTTLE) return;
    this.lastFocusFetch = t;
    void this.refresh();
  }

  onHidden(): void {
    this.hiddenAt = this.now();
  }

  setOnline(online: boolean): void {
    if (this.online === online) return;
    this.online = online;
    this.emit();
    if (online) void this.refresh();
  }

  /* ---------------------------------------------------------------- */
  /* Quiet polling                                                     */
  /* ---------------------------------------------------------------- */

  private maybeStartPoll(): void {
    const n = this.snapshot.newest;
    if (this.disposed || this.interacting || !n || !this.reviewed.has(n.id) || this.inView().length === 0) return;
    this.stopPoll();
    this.poll = { until: this.now() + POLL_WINDOW, next: 0, timer: null };
    this.schedulePoll();
  }

  private schedulePoll(): void {
    const p = this.poll;
    if (!p) return;
    p.timer = setTimeout(() => void this.pollTick(), POLL_INTERVAL);
  }

  private async pollTick(): Promise<void> {
    const p = this.poll;
    if (!p || this.disposed) return;
    if (this.now() > p.until) {
      this.stopPoll();
      return;
    }
    const view = this.inView();
    const a = view[p.next % Math.max(1, view.length)];
    p.next++;
    if (a) {
      const switched = await this.serial(() => this.syncAccount(a, true));
      if (this.poll !== p) return;
      if (switched && this.snapshot.newest && !this.reviewed.has(this.snapshot.newest.id)) {
        this.stopPoll();
        return;
      }
    }
    if (this.now() + POLL_INTERVAL > p.until + 1) {
      this.stopPoll();
      return;
    }
    this.schedulePoll();
  }

  private stopPoll(): void {
    if (this.poll?.timer) clearTimeout(this.poll.timer);
    this.poll = null;
  }

  /** For tests and the UI: whether quiet polling is running. */
  get polling(): boolean {
    return this.poll !== null;
  }

  markInteracting(): void {
    if (!this.interacting) {
      this.interacting = true;
      this.pinnedId = this.snapshot.newest?.id ?? null;
    }
    this.stopPoll();
    this.emit();
  }

  /* ---------------------------------------------------------------- */
  /* Accounts and selection                                            */
  /* ---------------------------------------------------------------- */

  select(selection: AccountSelection): void {
    if (selection.kind === 'one' && !this.accounts.some((a) => a.id === selection.accountId)) return;
    this.selection = selection;
    this.interacting = false;
    this.pinnedId = null;
    void this.repo.setSelection(selection);
    this.emit();
  }

  private recomputeMine(): GameRecord[] {
    const ids = this.accounts.map((a) => a.id);
    const changed: GameRecord[] = [];
    for (const g of this.gamesById.values()) {
      const mine = myAccountsOf(g.white.username, g.black.username, ids);
      if (mine.join() !== g.myAccounts.join()) {
        const rec = { ...g, myAccounts: mine };
        this.gamesById.set(g.id, rec);
        changed.push(rec);
      }
    }
    return changed;
  }

  async addAccount(username: string): Promise<AddAccountResult> {
    const id = normaliseUsername(username);
    if (!id) return { ok: false, error: 'invalid' };
    if (this.accounts.some((a) => a.id === id)) return { ok: false, error: 'duplicate' };
    const result = await this.serial(async (): Promise<AddAccountResult> => {
      const p = await this.call(() => this.api.profile(id), false, true);
      if (!p.ok) return { ok: false, error: p.error };
      if (!p.data || typeof p.data !== 'object') return { ok: false, error: 'bad-data' };
      const s = await this.call(() => this.api.stats(id), false, true);
      const st = s.ok ? s.data : undefined;
      const rating = st?.chess_rapid?.last?.rating ?? st?.chess_blitz?.last?.rating ?? st?.chess_bullet?.last?.rating ?? st?.chess_daily?.last?.rating;
      if (this.accounts.some((a) => a.id === id)) return { ok: false, error: 'duplicate' };
      const account: Account = {
        id,
        username: typeof p.data.username === 'string' && p.data.username.toLowerCase() === id ? p.data.username : username.trim().replace(/^@/, ''),
        addedAt: this.now(),
        ...(p.data.avatar ? { avatarUrl: p.data.avatar } : {}),
        ...(rating ? { rating } : {}),
      };
      await this.repo.putAccount(account);
      this.accounts = [...this.accounts, account];
      this.statuses = [...this.statuses, this.idleStatus(id)];
      const changed = this.recomputeMine();
      if (changed.length) await this.repo.saveGames(changed);
      this.emit();
      return { ok: true, account };
    });
    if (result.ok) {
      const acc = result.account;
      void this.serial(async () => {
        this.syncing = true;
        await this.syncAccount(acc, false);
        this.syncing = false;
        this.emit();
      }).then(() => {
        const inc = this.incoming;
        if (inc?.kind === 'need-account') void this.openLink(inc.url);
        this.maybeStartPoll();
      });
    }
    return result;
  }

  async removeAccount(accountId: string): Promise<void> {
    if (!this.accounts.some((a) => a.id === accountId)) return;
    await this.repo.deleteAccount(accountId);
    this.accounts = this.accounts.filter((a) => a.id !== accountId);
    this.statuses = this.statuses.filter((s) => s.accountId !== accountId);
    const { [accountId]: _gone, ...rest } = this.lastSync;
    this.lastSync = rest;
    void this.repo.setLastSync(rest);
    const deletes: string[] = [];
    for (const g of [...this.gamesById.values()]) {
      if (g.myAccounts.includes(accountId) && g.myAccounts.every((id) => id === accountId)) {
        this.gamesById.delete(g.id);
        deletes.push(g.id);
      }
    }
    const changed = this.recomputeMine();
    await this.repo.saveGames(changed, deletes);
    if (this.selection.kind === 'one' && this.selection.accountId === accountId) {
      this.selection = { kind: 'all' };
      await this.repo.setSelection(this.selection);
    }
    this.emit();
  }

  /* ---------------------------------------------------------------- */
  /* Incoming: paste, share, fragment, links                           */
  /* ---------------------------------------------------------------- */

  private setIncoming(i: Incoming | null): void {
    this.incoming = i;
    if (i?.kind !== 'waiting') this.stopWaiting();
    this.emit();
  }

  clearIncoming(): void {
    this.waitingLink = null;
    this.setIncoming(null);
  }

  openText(text: string): Promise<void> {
    return this.handle(interpretText(text, 'paste'));
  }

  /** Reads and deletes the share stored by the service worker. */
  async takePendingShare(): Promise<void> {
    let p: SharePayload | undefined;
    try {
      p = await this.repo.takePendingShare();
    } catch {
      return;
    }
    if (p) await this.handle(interpretShare(p));
  }

  async handle(r: Interpreted): Promise<void> {
    if (r.kind === 'unusable') {
      this.waitingLink = null;
      this.setIncoming({ kind: 'unusable', reason: r.reason });
      return;
    }
    if (r.kind === 'link') return this.openLink(r.link.url, r.link);
    // A PGN: the same game may already be stored (from the API or an earlier share).
    const ids = this.accounts.map((a) => a.id);
    const rec: GameRecord = { ...r.record, myAccounts: myAccountsOf(r.record.white.username, r.record.black.username, ids) };
    const existing = this.gamesById.get(rec.id) ?? findSameGame(rec, this.gamesById.values());
    this.waitingLink = null;
    if (existing) {
      this.setIncoming({ kind: 'game', game: existing });
      return;
    }
    this.gamesById.set(rec.id, rec);
    await this.repo.saveGames([rec]);
    this.setIncoming({ kind: 'game', game: rec });
  }

  private findLink(link: GameLink): GameRecord | 'variant' | 'unfinished' | null {
    for (const g of this.gamesById.values()) if (linkMatchesUrl(link, g.url)) return g;
    for (const [u, s] of this.skipped) if (linkMatchesUrl(link, u)) return s === 'variant' ? 'variant' : 'unfinished';
    return null;
  }

  private async openLink(url: string, parsed?: GameLink): Promise<void> {
    const link = parsed ?? parseGameLink(url);
    if (!link) {
      this.setIncoming({ kind: 'unusable', reason: 'not-a-game' });
      return;
    }
    this.waitingLink = null;
    const found = this.findLink(link);
    if (found && typeof found === 'object') return this.setIncoming({ kind: 'game', game: found });
    if (found) return this.setIncoming({ kind: 'unusable', reason: found });
    if (this.accounts.length === 0 && !link.players?.length) return this.setIncoming({ kind: 'need-account', url: link.url });
    this.waitingLink = link;
    this.searchedDeep = false;
    this.setIncoming({ kind: 'waiting', url: link.url });
    this.scheduleWaiting(0);
  }

  /** After every sync: resolves a waiting link if its game arrived. */
  private checkWaiting(): void {
    const link = this.waitingLink;
    if (!link || this.incoming?.kind !== 'waiting') return;
    const found = this.findLink(link);
    if (!found) return;
    this.waitingLink = null;
    if (typeof found === 'object') this.setIncoming({ kind: 'game', game: found });
    else this.setIncoming({ kind: 'unusable', reason: found });
  }

  private scheduleWaiting(delay: number): void {
    this.stopWaiting();
    this.waitTimer = setTimeout(() => {
      this.waitTimer = null;
      void this.serial(async () => {
        for (const a of [...this.accounts]) {
          if (!this.waitingLink) return;
          await this.syncAccount(a, true);
        }
        const link = this.waitingLink;
        if (link?.players?.length && this.incoming?.kind === 'waiting') await this.searchPlayers(link);
      }).then(() => {
        if (this.waitingLink && this.incoming?.kind === 'waiting' && !this.disposed) this.scheduleWaiting(WAIT_INTERVAL);
      });
    }, delay);
  }

  /**
   * A shared link of a game that is not in the saved accounts (someone else's game, or an older one):
   * looks through the archives of the players named in the share text, one request at a time.
   * The first search goes back up to {@link PLAYER_SEARCH_MONTHS} months; later ticks only check the
   * current month (the game may not be published yet).
   */
  private async searchPlayers(link: GameLink): Promise<void> {
    const deep = !this.searchedDeep;
    this.searchedDeep = true;
    const d = new Date(this.now());
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    for (const raw of link.players ?? []) {
      const user = normaliseUsername(raw);
      if (!user) continue;
      const months: Array<{ y: number; m: number }> = [{ y, m }];
      if (deep) {
        months.push(m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 });
      }
      let first = true;
      let notFound = false;
      const tryMonth = async (mo: { y: number; m: number }): Promise<boolean> => {
        if (this.waitingLink !== link || this.disposed) return true;
        const r = await this.call(() => this.api.monthly(user, mo.y, mo.m), !deep);
        if (!r.ok) {
          if (first && r.error === 'not-found') notFound = true;
          first = false;
          return false;
        }
        first = false;
        const games = Array.isArray(r.data?.games) ? r.data.games : [];
        const g = games.find((x) => x.url && linkMatchesUrl(link, x.url));
        if (!g) return false;
        const conv = apiGameToRecord(g, this.accounts.map((a) => a.id));
        if (conv.ok) await this.apply([conv.record], new Map());
        else this.skipped.set(g.url, conv.skip);
        this.emit();
        this.checkWaiting();
        return true;
      };
      for (const mo of months) {
        if (await tryMonth(mo)) return;
        if (notFound) break;
      }
      if (notFound) continue; // wrong name: try the other player
      if (deep && this.api.archives) {
        const a = await this.call(() => this.api.archives!(user), false);
        const seen = new Set(months.map((x) => x.y * 100 + x.m));
        const older = (a.ok && Array.isArray(a.data?.archives) ? a.data.archives : [])
          .map((u) => /\/(\d{4})\/(\d{2})\/?$/.exec(u))
          .filter((x): x is RegExpExecArray => !!x)
          .map((x) => ({ y: Number(x[1]), m: Number(x[2]) }))
          .filter((x) => !seen.has(x.y * 100 + x.m))
          .sort((p, q) => q.y * 100 + q.m - (p.y * 100 + p.m))
          .slice(0, PLAYER_SEARCH_MONTHS - months.length);
        for (const mo of older) if (await tryMonth(mo)) return;
      }
      return; // the player exists: the game is not published yet (or too old)
    }
  }

  private stopWaiting(): void {
    if (this.waitTimer) clearTimeout(this.waitTimer);
    this.waitTimer = null;
  }
}
