import { useCallback, useEffect, useMemo, useState } from 'react';
import { useGameReview } from './app/useGameReview';
import { parsePgn } from './game/pgn';
import type { Color, Label, ParsedGame } from './shared/types';
import { CheckPage } from './stage1/CheckPage';
import { HomeScreen } from './ui/HomeScreen';
import { LABEL_NAMES, SIDE_NAMES } from './ui/labels';
import { loadLastPgn, saveLastPgn } from './ui/lastGame';
import { usePasteFlow } from './ui/PasteFlow';
import { SummaryScreen } from './ui/SummaryScreen';
import { Toast } from './ui/Toast';

function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash.replace(/^#/, '');
}

function initialGame(): ParsedGame | null {
  const pgn = loadLastPgn();
  if (!pgn) return null;
  const r = parsePgn(pgn);
  return r.ok ? r.game : null;
}

export function App() {
  const route = useHashRoute();
  if (route === 'check') return <CheckPage />;
  return <ReviewApp />;
}

function ReviewApp() {
  const [game, setGame] = useState<ParsedGame | null>(initialGame);
  const [toast, setToast] = useState<string | null>(null);
  const review = useGameReview(game);

  const onGame = useCallback((g: ParsedGame, pgn: string) => {
    saveLastPgn(pgn);
    setGame(g);
    window.scrollTo(0, 0);
  }, []);
  const { paste, element: pasteSheet } = usePasteFlow(onGame);
  const clearToast = useCallback(() => setToast(null), []);

  const onOpenLabel = useCallback((label: Label, color: Color) => {
    setToast(`Soon this opens the review at ${SIDE_NAMES[color]}’s first ${LABEL_NAMES[label]} move.`);
  }, []);
  const onStartReview = useCallback(() => setToast('The move-by-move review arrives in the next update.'), []);

  const problem = useMemo(() => (review.status === 'error' ? 'The analysis stopped unexpectedly. Paste the game again to retry.' : undefined), [review.status]);

  return (
    <>
      {game ? (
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
      <Toast message={toast} onDone={clearToast} />
    </>
  );
}
