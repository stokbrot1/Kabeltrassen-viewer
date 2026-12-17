import { useEffect, useState } from 'react';
import { getRepo } from '../../data/repo';
import { openingSummary } from '../../train/openingState';
import { browserGetJson, browserHas, createPuzzleSource } from '../../train/puzzleSource';
import { loadPuzzleState } from '../../train/puzzleState';
import { BulbIcon } from '../review/icons';
import { BackIcon } from '../review/icons';
import { ArrowRightIcon, BookIcon } from '../icons/UiIcons';

export type TrainTarget = 'puzzles' | 'openings' | 'board';

/** Two tiles with one number each, and a slim row for the free board. Nothing else. */
export function TrainScreen({ onBack, onOpen }: { onBack(): void; onOpen(t: TrainTarget): void }) {
  const [rating, setRating] = useState<number | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadPuzzleState(getRepo()).then((s) => {
      if (!live) return;
      setRating(Math.round(s.me.rating));
      // Quietly store puzzles near the rating (a few small files, once), so they work offline.
      if (navigator.onLine) createPuzzleSource({ getJson: browserGetJson(), has: browserHas() }).warm(s.me.rating).catch(() => undefined);
    });
    void openingSummary(getRepo()).then((t) => live && setOpening(t));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="tr tr-home" data-testid="train">
      <header className="tr-header">
        <button type="button" className="kz-icon-btn" onClick={onBack} aria-label="Back" data-testid="train-back">
          <BackIcon />
        </button>
        <h1 className="rv-heading">Train</h1>
        <span />
      </header>
      <div className="tr-tiles">
        <button type="button" className="tr-tile" onClick={() => onOpen('puzzles')} data-testid="tile-puzzles">
          <span className="tr-tile-icon"><BulbIcon size={26} /></span>
          <span className="tr-tile-name">Puzzles</span>
          <span className="tr-tile-value" data-testid="puzzle-rating">{rating ?? '…'}</span>
        </button>
        <button type="button" className="tr-tile" onClick={() => onOpen('openings')} data-testid="tile-openings">
          <span className="tr-tile-icon"><BookIcon size={26} /></span>
          <span className="tr-tile-name">Openings</span>
          <span className="tr-tile-value is-text" data-testid="opening-summary">{opening ?? 'Learn one'}</span>
        </button>
        <button type="button" className="tr-tile tr-tile-wide" onClick={() => onOpen('board')} data-testid="tile-board">
          <span className="tr-tile-name">Free board</span>
          <span className="tr-tile-sub">Play any move, see its label</span>
          <span className="tr-tile-go"><ArrowRightIcon size={20} /></span>
        </button>
      </div>
    </div>
  );
}
