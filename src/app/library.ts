/**
 * The app's game library: saved accounts, imported games, shared/pasted games, stored reports.
 *
 * CONTRACT between the data side (Import, stage 4) and the screens (Interface, stage 4).
 * The screens use only `useLibrary()` and the pure helpers exported here.
 *
 * Rules the implementation follows (SPEC "Importing games", "Sharing from chess.com to the app"):
 * - On open and whenever the app regains focus: fetch the current month for every saved account,
 *   one request at a time, whichever account is selected; also the previous month when the
 *   current one is empty or in the first two days of a month.
 * - Usernames match case-insensitively. Each game is stored once by its chess.com URL, even if
 *   two of my accounts played in it. Only finished standard games are imported.
 * - If one account fails to load, the others still show; `statuses` names the failed one.
 * - When the newest game is already reviewed: quietly re-check every 20 s for 3 min, alternating
 *   between the accounts in view; `newest` switches to a new game when it arrives, unless
 *   `markInteracting()` was called.
 * - A shared/pasted PGN is used directly (`incoming.kind === 'game'`). It is later recognised in
 *   the API data by players, date, result and moves and merged (URL and clocks added), never
 *   listed twice.
 * - A shared/pasted link is matched by game ID against the `url` field of the saved accounts'
 *   monthly data; if absent: `waiting` (re-checked every 20 s); with no saved account:
 *   `need-account`.
 * - Finished reports are stored in IndexedDB and reopen instantly, also offline.
 */
import type { Account, AccountSelection, ApiErrorKind, Color, GameRecord } from '../shared/types';

export interface AccountStatus {
  accountId: string;
  state: 'idle' | 'loading' | 'ok' | 'error';
  error?: ApiErrorKind;
  /** Unix ms of the last successful sync. */
  lastSync?: number;
}

/** Something that arrived by Share, Paste or a `#pgn=` / `#game=` URL fragment. */
export type Incoming =
  | { kind: 'game'; game: GameRecord }
  /** A link whose game chess.com has not published yet. Re-checked every 20 s. */
  | { kind: 'waiting'; url: string }
  /** A link arrived but no account is saved: ask for the username first, then resolve it. */
  | { kind: 'need-account'; url: string }
  /** Unusable input. `reason` maps to one plain sentence in the UI. */
  | { kind: 'unusable'; reason: 'image' | 'not-a-game' | 'variant' | 'unfinished' | 'illegal' | 'empty' | 'not-found' };

export type AddAccountResult =
  | { ok: true; account: Account }
  | { ok: false; error: ApiErrorKind | 'invalid' | 'duplicate' };

export interface Library {
  /** False until accounts, games and the selection are loaded from storage. */
  ready: boolean;
  accounts: Account[];
  selection: AccountSelection;
  statuses: AccountStatus[];
  /** Games for the current selection (all accounts under "All"), newest first. */
  games: GameRecord[];
  /** The game the app should open by default: the newest game for the selection. */
  newest: GameRecord | null;
  /** Game ids that have a stored finished report, with our accuracies. */
  reviewed: Map<string, { white: number; black: number }>;
  /** True while any account is being fetched. */
  syncing: boolean;
  online: boolean;

  incoming: Incoming | null;
  clearIncoming(): void;
  /** Paste: interprets clipboard text (PGN or chess.com game link) and sets `incoming`. */
  openText(text: string): void;

  /** Checks the name with chess.com (profile + stats) and saves the account (with picture and rating). */
  addAccount(username: string): Promise<AddAccountResult>;
  removeAccount(accountId: string): Promise<void>;
  select(selection: AccountSelection): void;
  /** Fetches now (also called automatically on open and focus). */
  refresh(): Promise<void>;
  /** The user started interacting with the current game: stop switching to newer games automatically. */
  markInteracting(): void;
}

/**
 * Board side for a game (SPEC "2. Review"): from my side, based on which of my accounts played.
 * If both did: the selected account, or White under "All". If neither did: White.
 */
export function boardSide(game: Pick<GameRecord, 'white' | 'black'>, accounts: Account[], selection: AccountSelection): Color {
  const ids = new Set(accounts.map((a) => a.id));
  const w = ids.has(game.white.username.toLowerCase());
  const b = ids.has(game.black.username.toLowerCase());
  if (w && b) {
    if (selection.kind === 'one') return selection.accountId === game.black.username.toLowerCase() ? 'black' : 'white';
    return 'white';
  }
  if (b) return 'black';
  return 'white';
}

/** Which of my accounts played a game (for the Games list under "All"). */
export function myAccountIn(game: Pick<GameRecord, 'white' | 'black'>, accounts: Account[]): Account | undefined {
  return accounts.find((a) => a.id === game.white.username.toLowerCase() || a.id === game.black.username.toLowerCase());
}

/** IMPLEMENTATION: provided by `src/app/useLibraryImpl.ts` (Import, stage 4). */
export { useLibrary } from './useLibraryImpl';
