/**
 * The library (contract in `library.ts`) for React: one {@link LibraryCore} per page, started on
 * first use, fed with focus, visibility and online events. All rules live in `src/import/core.ts`.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { fetchArchives, fetchMonthly, fetchProfile, fetchStats } from '../api/chesscom';
import { getRepo } from '../data/repo';
import { LibraryCore } from '../import/core';
import { SCORING_VERSION } from '../scoring/buildReport';
import type { Library } from './library';

let core: LibraryCore | null = null;
let started = false;

function getCore(): LibraryCore {
  if (!core) {
    core = new LibraryCore({
      repo: getRepo(),
      api: { monthly: (u, y, m) => fetchMonthly(u, y, m), profile: (u) => fetchProfile(u), stats: (u) => fetchStats(u), archives: (u) => fetchArchives(u) },
      scoringVersion: SCORING_VERSION,
    });
  }
  return core;
}

/** Reads a `#pgn=` / `#game=` fragment once and removes it (and `?shared=1`) from the address bar. */
function takeStartupUrl(): string | undefined {
  const { hash, search, pathname } = window.location;
  const frag = /^#(pgn|game)=/.test(hash) ? hash : undefined;
  const params = new URLSearchParams(search);
  const shared = params.has('shared');
  if (frag || shared) {
    params.delete('shared');
    const q = params.toString();
    history.replaceState(history.state, '', pathname + (q ? `?${q}` : '') + (frag ? '' : hash));
  }
  return frag;
}

function startOnce(c: LibraryCore): void {
  if (started) return;
  started = true;
  void c.start({ fragment: takeStartupUrl(), online: navigator.onLine });
  const onVisibility = () => (document.visibilityState === 'visible' ? c.onFocus() : c.onHidden());
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', () => c.onFocus());
  window.addEventListener('online', () => c.setOnline(true));
  window.addEventListener('offline', () => c.setOnline(false));
  // A `#pgn=` / `#game=` fragment set while the app is open (e.g. by the desktop extension).
  window.addEventListener('hashchange', () => {
    const frag = takeStartupUrl();
    if (frag) void c.handleFragment(frag);
  });
}

export function useLibrary(): Library {
  const c = getCore();
  useEffect(() => startOnce(c), [c]);
  const s = useSyncExternalStore(c.subscribe, c.getSnapshot);
  return {
    ...s,
    clearIncoming: () => c.clearIncoming(),
    openText: (text) => void c.openText(text),
    addAccount: (u) => c.addAccount(u),
    removeAccount: (id) => c.removeAccount(id),
    select: (sel) => c.select(sel),
    refresh: () => c.refresh(),
    markInteracting: () => c.markInteracting(),
  };
}
