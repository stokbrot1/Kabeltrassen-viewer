import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { boardSide, useLibrary, type Library } from './app/library';
import { localGameId, useGameReview } from './app/useGameReview';
import { parsePgn } from './game/pgn';
import type { AccountSelection, Color, GameRecord, Label, ParsedGame } from './shared/types';
import { AccountButton, AccountSheet } from './ui/AccountSheet';
import type { HeaderNav, MainTab } from './ui/AppHeader';
import { FirstOpen } from './ui/FirstOpen';
import { GamesScreen } from './ui/GamesScreen';
import { loadLastPgn, saveLastPgn } from './ui/lastGame';
import { UNUSABLE_SENTENCES } from './ui/messages';
import { usePasteFlow } from './ui/PasteFlow';
import { ReviewScreen } from './ui/review/ReviewScreen';
import { firstPlyWith, parseReviewRoute } from './ui/review/reviewModel';
import { Splash } from './ui/Splash';
import { SummaryScreen } from './ui/SummaryScreen';
import { WaitingScreen } from './ui/WaitingScreen';

// Screens most visits never open are separate chunks (precached by the service worker, so they
// still work offline); the first download is only what the summary and review need.
const CheckPage = lazy(() => import('./stage1/CheckPage').then((m) => ({ default: m.CheckPage })));
const SharingPage = lazy(() => import('./ui/SharingPage').then((m) => ({ default: m.SharingPage })));
const TrainScreen = lazy(() => import('./ui/train/TrainScreen').then((m) => ({ default: m.TrainScreen })));
const PuzzleScreen = lazy(() => import('./ui/train/PuzzleScreen').then((m) => ({ default: m.PuzzleScreen })));
const OpeningScreen = lazy(() => import('./ui/train/OpeningScreen').then((m) => ({ default: m.OpeningScreen })));
const FreeBoard = lazy(() => import('./ui/train/FreeBoard').then((m) => ({ default: m.FreeBoard })));

function Later({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="kz-screen" aria-busy="true" />}>{children}</Suspense>;
}

/** Marks history entries this app pushed, so "back" can return to them instead of leaving the app. */
const PUSHED = 'kibitz-review';

/**
 * The route is the URL hash without '#': '' (summary), 'games', 'sharing', 'review', 'review=<ply>'
 * or 'check'. The Summary is the base entry; every other screen is one pushed entry above it, so
 * Android's back gesture always returns to the Summary. Moving between pushed screens replaces the
 * entry (never deeper than one), and stepping through moves only replaces the hash.
 */
function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return '';
  }
}

function useHashRoute(): { route: string; go(route: string): void; back(): void } {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, []);
  const back = useCallback(() => {
    const state = history.state as Record<string, unknown> | null;
    if (state && state[PUSHED]) {
      history.back();
      return;
    }
    history.replaceState(null, '', window.location.pathname + window.location.search);
    setHash('');
  }, []);
  const go = useCallback(
    (route: string) => {
      if (!route) return back();
      const current = window.location.hash.replace(/^#/, '');
      if (current === route) return;
      if (current === '') history.pushState({ [PUSHED]: true }, '', `#${route}`);
      else history.replaceState(history.state, '', `#${route}`);
      setHash(window.location.hash);
    },
    [back],
  );
  return { route: hash.replace(/^#/, ''), go, back };
}

const gameKeys = new WeakMap<ParsedGame, number>();
let gameKeySeq = 0;
/** A React key per loaded game, so a new game opens a fresh review. */
function localKey(g: ParsedGame): number {
  let k = gameKeys.get(g);
  if (k === undefined) gameKeys.set(g, (k = ++gameKeySeq));
  return k;
}

/** The last pasted/shared game, used on open only while no account exists. */
function lastPastedRecord(): GameRecord | null {
  const pgn = loadLastPgn();
  if (!pgn) return null;
  const r = parsePgn(pgn);
  if (!r.ok) return null;
  return { id: localGameId(r.game), pgn, white: r.game.white, black: r.game.black, result: r.game.result, myAccounts: [], source: 'paste' };
}

export function App() {
  const { route, go, back } = useHashRoute();
  if (route === 'check')
    return (
      <Later>
        <CheckPage />
      </Later>
    );
  return <Main route={route} go={go} back={back} />;
}

function Main({ route, go, back }: { route: string; go(route: string): void; back(): void }) {
  const library = useLibrary();
  if (!library.ready) return <Splash />;
  return <Ready library={library} route={route} go={go} back={back} />;
}

function Ready({ library, route, go, back }: { library: Library; route: string; go(route: string): void; back(): void }) {
  const { accounts, selection, incoming, clearIncoming } = library;
  /** A game the user chose (tapped, pasted, shared, or the one they started interacting with). */
  const [chosen, setChosen] = useState<GameRecord | null>(() => (accounts.length === 0 ? lastPastedRecord() : null));
  const [sheetOpen, setSheetOpen] = useState(false);
  const pasteFlow = usePasteFlow(library.openText);
  const { close: closePaste, showProblem } = pasteFlow;
  const paste = useCallback(() => void pasteFlow.paste(), [pasteFlow]);

  const record = chosen ?? library.newest;
  const pgn = record?.pgn ?? null;
  const game = useMemo<ParsedGame | null>(() => {
    if (!pgn) return null;
    const r = parsePgn(pgn);
    return r.ok ? r.game : null;
  }, [pgn]);
  const review = useGameReview(game, record?.id);

  // Something arrived by Paste, Share or a URL fragment.
  const routeRef = useRef(route);
  routeRef.current = route;
  useEffect(() => {
    if (!incoming) return;
    if (incoming.kind === 'game') {
      setChosen(incoming.game);
      saveLastPgn(incoming.game.pgn);
      library.markInteracting();
      closePaste();
      clearIncoming();
      if (routeRef.current !== '') back();
      window.scrollTo(0, 0);
    } else if (incoming.kind === 'unusable') {
      showProblem(UNUSABLE_SENTENCES[incoming.reason]);
      clearIncoming();
    } else {
      closePaste();
    }
  }, [incoming, clearIncoming, closePaste, showProblem, back, library]);

  // Interacting with a game freezes it: newer games no longer replace it automatically.
  const interactedId = useRef<string | null>(null);
  const onInteract = useCallback(
    (e: React.SyntheticEvent) => {
      if (!record || interactedId.current === record.id) return;
      if (e.target instanceof Element && e.target.closest('.kz-header')) return;
      interactedId.current = record.id;
      library.markInteracting();
      setChosen(record);
    },
    [record, library],
  );

  const onSelect = useCallback(
    (s: AccountSelection) => {
      library.select(s);
      setChosen(null);
      interactedId.current = null;
      setSheetOpen(false);
    },
    [library],
  );

  const report = review.report;
  const onOpenLabel = useCallback(
    (label: Label, color: Color) => {
      const ply = firstPlyWith(report, label, color);
      go(ply === null ? 'review' : `review=${ply}`);
      window.scrollTo(0, 0);
    },
    [report, go],
  );
  const onStartReview = useCallback(() => {
    go('review');
    window.scrollTo(0, 0);
  }, [go]);

  // Keep the current move in the address bar (replace, never push), a little after stepping stops.
  const plyTimer = useRef<number | undefined>(undefined);
  const onPlyChange = useCallback((ply: number) => {
    window.clearTimeout(plyTimer.current);
    plyTimer.current = window.setTimeout(() => {
      if (!parseReviewRoute(window.location.hash.replace(/^#/, ''))) return;
      history.replaceState(history.state, '', `#review=${ply}`);
    }, 300);
  }, []);
  useEffect(() => () => window.clearTimeout(plyTimer.current), []);

  const onTab = useCallback((t: MainTab) => go(t === 'games' ? 'games' : ''), [go]);
  const onOpenGame = useCallback(
    (g: GameRecord) => {
      setChosen(g);
      interactedId.current = g.id;
      library.markInteracting();
      back();
      window.scrollTo(0, 0);
    },
    [library, back],
  );

  const sheet = sheetOpen ? (
    <AccountSheet
      accounts={accounts}
      selection={selection}
      statuses={library.statuses}
      addAccount={library.addAccount}
      removeAccount={library.removeAccount}
      onSelect={onSelect}
      onSharing={() => {
        setSheetOpen(false);
        go('sharing');
      }}
      onClose={() => setSheetOpen(false)}
    />
  ) : null;

  const overlays = (
    <>
      {sheet}
      {pasteFlow.element}
    </>
  );

  const needAccount = incoming?.kind === 'need-account';
  // Training does not need an account.
  if (!needAccount && incoming?.kind !== 'waiting') {
    if (route === 'train')
      return (
        <Later>
          <TrainScreen onBack={back} onOpen={(t) => go(`train/${t}`)} />
        </Later>
      );
    if (route === 'train/puzzles')
      return (
        <Later>
          <PuzzleScreen onBack={() => go('train')} />
        </Later>
      );
    if (route === 'train/board')
      return (
        <Later>
          <FreeBoard onBack={() => go('train')} />
        </Later>
      );
    if (route.startsWith('train/board/')) {
      // train/board/<w|b>/<fen>: opened from the end of an opening line.
      const [, , c, f] = route.split('/');
      return (
        <Later>
          <FreeBoard key={route} onBack={() => go('train/openings')} orientation={c === 'b' ? 'black' : 'white'} startFen={safeDecode(f ?? '')} />
        </Later>
      );
    }
    if (route === 'train/openings')
      return (
        <Later>
          <OpeningScreen onBack={() => go('train')} onPlay={(fen, side) => go(`train/board/${side === 'black' ? 'b' : 'w'}/${encodeURIComponent(fen)}`)} />
        </Later>
      );
  }

  // First open (also when a shared link needs the username first).
  if ((accounts.length === 0 && (needAccount || (!record && route !== 'sharing')))) {
    return (
      <>
        <FirstOpen
          addAccount={library.addAccount}
          onAdded={() => setChosen(null)}
          onPaste={paste}
          note={needAccount ? 'Add your username to open that game.' : undefined}
        />
        {pasteFlow.element}
      </>
    );
  }

  if (incoming?.kind === 'waiting') {
    return (
      <>
        <WaitingScreen onPaste={paste} onCancel={clearIncoming} />
        {pasteFlow.element}
      </>
    );
  }

  if (route === 'sharing')
    return (
      <Later>
        <SharingPage onBack={back} />
      </Later>
    );

  const reviewRoute = parseReviewRoute(route);
  if (game && record && reviewRoute) {
    return (
      <div className="kz-swap" key={`r-${record.id}`} onPointerDown={onInteract} onKeyDown={onInteract}>
        <ReviewScreen
          key={localKey(game)}
          game={game}
          report={review.report}
          progress={review.progress}
          analysing={review.status === 'analysing'}
          orientation={boardSide(record, accounts, selection)}
          initialPly={reviewRoute.ply ?? -1}
          onBack={back}
          onPlyChange={onPlyChange}
        />
      </div>
    );
  }

  const tab: MainTab = route === 'games' || !game ? 'games' : 'summary';
  const nav: HeaderNav = {
    account: <AccountButton accounts={accounts} selection={selection} statuses={library.statuses} onOpen={() => setSheetOpen(true)} />,
    tab,
    onTab,
    summaryDisabled: !game,
    onTrain: () => go('train'),
  };

  if (tab === 'games') {
    const firstLoad = !game && route !== 'games' && accounts.length > 0 && library.games.length === 0 && library.syncing;
    return (
      <>
        <GamesScreen
          accounts={accounts}
          selection={selection}
          statuses={library.statuses}
          games={library.games}
          reviewed={library.reviewed}
          syncing={library.syncing || firstLoad}
          online={library.online}
          nav={nav}
          currentId={record?.id}
          onOpen={onOpenGame}
          onPaste={paste}
          onRetry={() => void library.refresh()}
          onAddAccount={() => setSheetOpen(true)}
        />
        {overlays}
      </>
    );
  }

  const avatars: Partial<Record<Color, string>> = {};
  for (const side of ['white', 'black'] as const) {
    const a = accounts.find((x) => x.id === record!.white.username.toLowerCase() && side === 'white') ?? accounts.find((x) => x.id === record!.black.username.toLowerCase() && side === 'black');
    if (a?.avatarUrl) avatars[side] = a.avatarUrl;
  }

  return (
    <>
      <div className="kz-swap" key={`s-${record!.id}`} onPointerDown={onInteract} onKeyDown={onInteract} onWheel={onInteract} onTouchMove={onInteract}>
        <SummaryScreen
          game={game!}
          report={review.report}
          progress={review.progress}
          analysing={review.status === 'analysing'}
          problem={review.status === 'error' ? 'Analysis stopped. Open the game again.' : undefined}
          avatars={avatars}
          onStartReview={onStartReview}
          onOpenLabel={onOpenLabel}
          onPaste={paste}
          nav={nav}
        />
      </div>
      {overlays}
    </>
  );
}
