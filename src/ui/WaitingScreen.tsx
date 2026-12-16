import { PasteIcon } from './icons/UiIcons';

/** A shared link whose game chess.com has not published yet. The library re-checks every 20 s. */
export function WaitingScreen({ onPaste, onCancel }: { onPaste(): void; onCancel(): void }) {
  return (
    <div className="kz-screen waiting-screen" data-testid="waiting-state">
      <main className="state-main">
        <span className="waiting-ring" aria-hidden="true" />
        <h1 className="state-title">Waiting for chess.com to publish this game…</h1>
        <button type="button" className="kz-btn kz-btn-primary state-btn" onClick={onPaste} data-testid="waiting-paste">
          <PasteIcon size={20} />
          Paste the game
        </button>
        <button type="button" className="kz-btn state-cancel" onClick={onCancel} data-testid="waiting-cancel">
          Stop waiting
        </button>
      </main>
    </div>
  );
}
