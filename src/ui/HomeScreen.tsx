import type { Label } from '../shared/types';
import { LabelIcon } from './icons/LabelIcon';
import { AppMark, PasteIcon } from './icons/UiIcons';

const TEASER: readonly Label[] = ['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'blunder'];

/** Empty state: nothing pasted yet. */
export function HomeScreen({ onPaste }: { onPaste(): void }) {
  return (
    <div className="kz-screen home" data-testid="home">
      <main className="home-main">
        <div className="home-mark" aria-hidden="true">
          <div className="home-board" />
          <AppMark size={84} />
        </div>
        <h1 className="home-title">Kibitz</h1>
        <p className="home-lead">Your chess.com games, reviewed move by move: what went well, what went wrong.</p>

        <button type="button" className="kz-btn kz-btn-primary kz-btn-hero home-paste" onClick={onPaste} data-testid="paste-button">
          <PasteIcon size={22} />
          Paste a game
        </button>
        <p className="home-hint">
          On chess.com, open a finished game, tap <b>Share</b>, choose <b>PGN</b> and copy it.
        </p>

        <ul className="home-teaser" aria-hidden="true">
          {TEASER.map((l) => (
            <li key={l}>
              <LabelIcon label={l} size={26} />
            </li>
          ))}
        </ul>
      </main>
      <footer className="home-foot">Analysis runs on this device. Nothing is uploaded.</footer>
    </div>
  );
}
