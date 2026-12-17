import type { ReactNode } from 'react';
import { PasteIcon, TrainIcon, Wordmark } from './icons/UiIcons';

export type MainTab = 'summary' | 'games';

/** The account button and the Summary/Games switch, shared by both main screens. */
export interface HeaderNav {
  /** The account button (profile picture). */
  account: ReactNode;
  tab: MainTab;
  onTab(tab: MainTab): void;
  /** No game to summarise yet. */
  summaryDisabled?: boolean;
  /** Opens the Train screen (puzzles, openings). */
  onTrain?(): void;
}

/**
 * Compact top bar: account picture, a two-item Summary/Games switch, Paste, and a thin progress
 * line underneath (its space is always reserved, so nothing jumps).
 */
export function AppHeader({ onPaste, progress, busy, nav }: { onPaste(): void; progress?: number; busy?: boolean; nav?: HeaderNav | undefined }) {
  const p = Math.max(0, Math.min(1, progress ?? 0));
  return (
    <header className="kz-header">
      <div className="kz-header-row">
        {nav ? (
          <>
            {nav.account}
            <nav className="kz-tabs" aria-label="Screens">
              <button
                type="button"
                className={`kz-tab${nav.tab === 'summary' ? ' is-active' : ''}`}
                aria-current={nav.tab === 'summary' ? 'page' : undefined}
                disabled={nav.summaryDisabled}
                onClick={() => nav.onTab('summary')}
                data-testid="summary-tab"
              >
                Summary
              </button>
              <button
                type="button"
                className={`kz-tab${nav.tab === 'games' ? ' is-active' : ''}`}
                aria-current={nav.tab === 'games' ? 'page' : undefined}
                onClick={() => nav.onTab('games')}
                data-testid="games-tab"
              >
                Games
              </button>
            </nav>
          </>
        ) : (
          <div className="kz-brand">
            <Wordmark size={22} />
          </div>
        )}
        {nav?.onTrain ? (
          <button type="button" className="kz-btn kz-btn-quiet kz-train" onClick={nav.onTrain} data-testid="train-button" aria-label="Train">
            <TrainIcon size={18} />
            <span className="kz-train-text">Train</span>
          </button>
        ) : null}
        <button type="button" className="kz-btn kz-btn-quiet kz-paste" onClick={onPaste} data-testid="paste-button" aria-label="Paste a game">
          <PasteIcon size={18} />
          <span className="kz-paste-text">Paste</span>
        </button>
      </div>
      <div
        className={`kz-progress${busy ? ' is-busy' : ''}`}
        role="progressbar"
        aria-label="Analysis progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p * 100)}
        aria-hidden={!busy}
        data-testid="progress"
      >
        <span style={{ transform: `scaleX(${busy ? Math.max(0.02, p) : 1})` }} />
      </div>
    </header>
  );
}
