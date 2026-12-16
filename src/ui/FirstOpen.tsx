import { useState } from 'react';
import type { AddAccountResult } from '../app/library';
import type { Account } from '../shared/types';
import { AppMark, PasteIcon } from './icons/UiIcons';
import { UsernameForm } from './UsernameForm';

export interface FirstOpenProps {
  addAccount(username: string): Promise<AddAccountResult>;
  onAdded(account: Account): void;
  onPaste(): void;
  /** One extra line above the field, e.g. when a shared link needs the username first. */
  note?: string | undefined;
}

/** First open: app name, one field, one button. Shows until the first account exists. */
export function FirstOpen({ addAccount, onAdded, onPaste, note }: FirstOpenProps) {
  const [busy, setBusy] = useState(false);

  return (
    <div className="kz-screen first" data-testid="first-open" data-state={busy ? 'checking' : 'idle'}>
      <main className="first-main">
        {(
          <>
            <div className={`first-mark${busy ? ' is-busy' : ''}`} aria-hidden="true">
              <div className="home-board" />
              <AppMark size={76} />
            </div>
            <h1 className="first-title">Kibitz</h1>
            <p className="first-lead">Your chess.com games, reviewed move by move.</p>
            {note && (
              <p className="first-note" data-testid="first-open-note">
                {note}
              </p>
            )}
            <UsernameForm addAccount={addAccount} onAdded={onAdded} onBusy={setBusy} submitLabel="Show my games" testIdPrefix="first-open" />
            <div className="first-or" aria-hidden="true">
              <span>or</span>
            </div>
            <button type="button" className="kz-btn kz-btn-quiet first-paste" onClick={onPaste} data-testid="paste-button">
              <PasteIcon size={18} />
              Paste a game
            </button>
          </>
        )}
      </main>
      <footer className="home-foot">Analysis runs on this device. Nothing is uploaded.</footer>
    </div>
  );
}
