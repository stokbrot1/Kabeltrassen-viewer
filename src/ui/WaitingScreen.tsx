import { AppMark, PasteIcon } from './icons/UiIcons';

/** A shared link whose game chess.com has not published yet. The library re-checks every 20 s. */
export function WaitingScreen({ onPaste, onCancel }: { onPaste(): void; onCancel(): void }) {
  return (
    <div className="kz-screen waiting-screen" data-testid="waiting-state">
      <main className="state-main">
        <div className="waiting-art" aria-hidden="true">
          <span className="waiting-ring" />
          <AppMark size={64} />
        </div>
        <h1 className="state-title">Waiting for chess.com to publish this game</h1>
        <p className="state-text">This usually takes a few minutes. The review starts by itself as soon as the game is there.</p>
        <button type="button" className="kz-btn kz-btn-primary kz-btn-hero state-btn" onClick={onPaste} data-testid="waiting-paste">
          <PasteIcon size={20} />
          Paste the game instead
        </button>
        <p className="state-hint">
          Faster: on chess.com tap <b>Share</b>, choose <b>PGN</b>, copy it and paste it here.
        </p>
        <button type="button" className="kz-btn state-cancel" onClick={onCancel} data-testid="waiting-cancel">
          Stop waiting
        </button>
      </main>
    </div>
  );
}
