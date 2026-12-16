/**
 * TEMPORARY STUB of the library (stage 4 contract in `library.ts`), good enough to build screens
 * against: accounts in memory + localStorage, current month only, no polling, no IndexedDB,
 * no merging. The Import work replaces this file, keeping `useLibrary(): Library`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchMonthly, fetchProfile, fetchStats, normaliseUsername } from '../api/chesscom';
import { parsePgn } from '../game/pgn';
import type { Account, AccountSelection, ChessComApiGame, GameRecord, GameResult } from '../shared/types';
import type { AccountStatus, AddAccountResult, Incoming, Library } from './library';

const KEY = 'kibitz.stub.accounts';

function load(): Account[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Account[];
  } catch {
    return [];
  }
}

function toRecord(g: ChessComApiGame, me: string): GameRecord | null {
  if (g.rules !== 'chess' || !g.pgn) return null;
  const p = parsePgn(g.pgn);
  if (!p.ok) return null;
  return {
    id: g.url,
    url: g.url,
    pgn: g.pgn,
    white: { username: g.white.username, rating: g.white.rating },
    black: { username: g.black.username, rating: g.black.rating },
    result: p.game.result as GameResult,
    endTime: g.end_time,
    timeControl: g.time_control,
    myAccounts: [me],
    source: 'api',
    ...(g.accuracies ? { chesscomAccuracy: g.accuracies } : {}),
  };
}

export function useLibrary(): Library {
  const [accounts, setAccounts] = useState<Account[]>(load);
  const [selection, setSelection] = useState<AccountSelection>({ kind: 'all' });
  const [statuses, setStatuses] = useState<AccountStatus[]>([]);
  const [all, setAll] = useState<GameRecord[]>([]);
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => localStorage.setItem(KEY, JSON.stringify(accounts)), [accounts]);

  const refresh = useCallback(async () => {
    setSyncing(true);
    const now = new Date();
    const out: GameRecord[] = [];
    const st: AccountStatus[] = [];
    for (const a of accounts) {
      const r = await fetchMonthly(a.username, now.getUTCFullYear(), now.getUTCMonth() + 1);
      if (r.ok) {
        for (const g of r.data.games) {
          const rec = toRecord(g, a.id);
          if (rec && !out.some((o) => o.id === rec.id)) out.push(rec);
        }
        st.push({ accountId: a.id, state: 'ok', lastSync: Date.now() });
      } else st.push({ accountId: a.id, state: 'error', error: r.error });
    }
    out.sort((x, y) => (y.endTime ?? 0) - (x.endTime ?? 0));
    setAll(out);
    setStatuses(st);
    setSyncing(false);
  }, [accounts]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const addAccount = useCallback(
    async (username: string): Promise<AddAccountResult> => {
      const id = normaliseUsername(username);
      if (!id) return { ok: false, error: 'invalid' };
      if (accounts.some((a) => a.id === id)) return { ok: false, error: 'duplicate' };
      const p = await fetchProfile(id);
      if (!p.ok) return { ok: false, error: p.error };
      const s = await fetchStats(id);
      const rating = s.ok ? (s.data.chess_rapid?.last?.rating ?? s.data.chess_blitz?.last?.rating ?? s.data.chess_bullet?.last?.rating) : undefined;
      const account: Account = { id, username: p.data.username ?? id, addedAt: Date.now(), ...(p.data.avatar ? { avatarUrl: p.data.avatar } : {}), ...(rating ? { rating } : {}) };
      setAccounts((as) => [...as, account]);
      return { ok: true, account };
    },
    [accounts],
  );

  const games = useMemo(
    () => (selection.kind === 'all' ? all : all.filter((g) => g.white.username.toLowerCase() === selection.accountId || g.black.username.toLowerCase() === selection.accountId)),
    [all, selection],
  );

  const openText = useCallback((text: string) => {
    const p = parsePgn(text);
    if (!p.ok) {
      setIncoming({ kind: 'unusable', reason: p.reason === 'variant' ? 'variant' : p.reason === 'illegal-move' ? 'illegal' : p.reason === 'empty' ? 'empty' : 'not-a-game' });
      return;
    }
    const g = p.game;
    setIncoming({
      kind: 'game',
      game: { id: `paste:${Date.now()}`, pgn: text, white: g.white, black: g.black, result: g.result, myAccounts: [], source: 'paste' },
    });
  }, []);

  return {
    ready: true,
    accounts,
    selection,
    statuses,
    games,
    newest: games[0] ?? null,
    reviewed: new Map(),
    syncing,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    incoming,
    clearIncoming: () => setIncoming(null),
    openText,
    addAccount,
    removeAccount: async (id) => {
      setAccounts((as) => as.filter((a) => a.id !== id));
      setSelection((s) => (s.kind === 'one' && s.accountId === id ? { kind: 'all' } : s));
    },
    select: setSelection,
    refresh,
    markInteracting: () => undefined,
  };
}
