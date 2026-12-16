import { AppMark, PasteIcon } from './icons/UiIcons';

/** Compact top bar: app name, Paste button and a thin progress line (its space is always reserved). */
export function AppHeader({ onPaste, progress, busy }: { onPaste(): void; progress?: number; busy?: boolean }) {
  const p = Math.max(0, Math.min(1, progress ?? 0));
  return (
    <header className="kz-header">
      <div className="kz-header-row">
        <div className="kz-brand">
          <AppMark size={28} />
          <span>Kibitz</span>
        </div>
        <button type="button" className="kz-btn kz-btn-quiet" onClick={onPaste} data-testid="paste-button">
          <PasteIcon size={18} />
          Paste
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
