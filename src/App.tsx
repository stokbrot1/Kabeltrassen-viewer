import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGameReview } from './app/useGameReview';
import { parsePgn } from './game/pgn';
import type { Color, Label, ParsedGame } from './shared/types';
import { CheckPage } from './stage1/CheckPage';
import { HomeScreen } from './ui/HomeScreen';
import { loadLastPgn, saveLastPgn } from './ui/lastGame';
import { usePasteFlow } from './ui/PasteFlow';
import { ReviewScreen } from './ui/review/ReviewScreen';
import { firstPlyWith, parseReviewRoute } from './ui/review/reviewModel';
import { SummaryScreen } from './ui/SummaryScreen';

/** Marks history entries this app pushed, so "back" can return to them instead of leaving the app. */
const PUSHED = 'kibitz-review';

/**
 * The route is the URL hash without '#': '' (summary or home), 'check', 'review' or 'review=<ply>'.
 * Opening the review pushes a history entry, so Android's back gesture returns to the Summary.
 * Stepping through moves only replaces the hash (no extra history entries).
 */
function useHashRoute(): { route: string; push(route: string): void; clear(): void } {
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
  const push = useCallback((route: string) => {
    history.pushState({ [PUSHED]: true }, '', route ? `#${route}` : window.location.pathname + window.location.search);
    setHash(window.location.hash);
  }, []);
  /** Back to the Summary: pops our own entry when there is one, otherwise just drops the hash. */
  const clear = useCallback(() => {
    const state = history.state as Record<string, unknown> | null;
    if (state && state[PUSHED]) {
      history.back();
      return;
    }
    history.replaceState(null, '', window.location.pathname + window.location.search);
    setHash('');
  }, []);
  return { route: hash.replace(/^#/, ''), push, clear };
}

const gameKeys = new WeakMap<ParsedGame, number>();
let gameKeySeq = 0;
/** A React key per loaded game, so a new game opens a fresh review. */
function localKey(g: ParsedGame): number {
  let k = gameKeys.get(g);
  if (k === undefined) gameKeys.set(g, (k = ++gameKeySeq));
  return k;
}

function initialGame(): ParsedGame | null {
  const pgn = loadLastPgn();
  if (!pgn) return null;
  const r = parsePgn(pgn);
  return r.ok ? r.game : null;
}

export function App() {
  const { route, push, clear } = useHashRoute();
  if (route === 'check') return <CheckPage />;
  return <ReviewApp route={route} push={push} onBack={clear} />;
}

function ReviewApp({ route, push, onBack }: { route: string; push(route: string): void; onBack(): void }) {
  const [game, setGame] = useState<ParsedGame | null>(initialGame);
  const review = useGameReview(game);

  const onGame = useCallback((g: ParsedGame, pgn: string) => {
    saveLastPgn(pgn);
    setGame(g);
    window.scrollTo(0, 0);
  }, []);
  const { paste, element: pasteSheet } = usePasteFlow(onGame);

  const report = review.report;
  const onOpenLabel = useCallback(
    (label: Label, color: Color) => {
      const ply = firstPlyWith(report, label, color);
      push(ply === null ? 'review' : `review=${ply}`);
      window.scrollTo(0, 0);
    },
    [report, push],
  );
  const onStartReview = useCallback(() => {
    push('review');
    window.scrollTo(0, 0);
  }, [push]);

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

  const problem = useMemo(() => (review.status === 'error' ? 'The analysis stopped unexpectedly. Paste the game again to retry.' : undefined), [review.status]);

  const reviewRoute = parseReviewRoute(route);

  return (
    <>
      {game && reviewRoute ? (
        <ReviewScreen
          key={localKey(game)}
          game={game}
          report={review.report}
          progress={review.progress}
          analysing={review.status === 'analysing'}
          orientation="white"
          initialPly={reviewRoute.ply ?? -1}
          onBack={onBack}
          onPlyChange={onPlyChange}
        />
      ) : game ? (
        <SummaryScreen
          game={game}
          report={review.report}
          progress={review.progress}
          analysing={review.status === 'analysing'}
          problem={problem}
          onStartReview={onStartReview}
          onOpenLabel={onOpenLabel}
          onPaste={() => void paste()}
        />
      ) : (
        <HomeScreen onPaste={() => void paste()} />
      )}
      {pasteSheet}
    </>
  );
}
