import { useEffect, useState } from 'react';
import type { AddAccountResult } from '../app/library';
import type { Account } from '../shared/types';
import { AccountPicture } from './AccountPicture';
import { AppMark, PasteIcon } from './icons/UiIcons';
import { UsernameForm } from './UsernameForm';

/** How long the "this is you" card stays before the newest game opens (a tap skips it). */
export const CONFIRM_MS = 1200;

export interface FirstOpenProps {
  addAccount(username: string): Promise<AddAccountResult>;
  onAdded(account: Account): void;
  /** Set right after the account was added: shows its picture and rating, then calls `onContinue`. */
  confirmed?: Account | null | undefined;
  onContinue(): void;
  onPaste(): void;
  /** One extra line above the field, e.g. when a shared link needs the username first. */
  note?: string | undefined;
}

/** First open: app name, one field, one button. Shows until the first account exists. */
export function FirstOpen({ addAccount, onAdded, confirmed, onContinue, onPaste, note }: FirstOpenProps) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!confirmed) return;
    const t = window.setTimeout(onContinue, CONFIRM_MS);
    return () => window.clearTimeout(t);
  }, [confirmed, onContinue]);

  return (
    <div className="kz-screen first" data-testid="first-open" data-state={confirmed ? 'confirmed' : busy ? 'checking' : 'idle'}>
      <main className="first-main">
        {confirmed ? (
          <button type="button" className="first-confirm" onClick={onContinue} data-testid="first-open-confirmed" aria-live="polite">
            <span className="first-confirm-pic">
              <AccountPicture account={confirmed} size={104} />
            </span>
            <span className="first-confirm-name">{confirmed.username}</span>
            {confirmed.rating !== undefined && <span className="first-confirm-rating">Rating {confirmed.rating}</span>}
            <span className="first-confirm-next">
              <span className="kz-spinner" aria-hidden="true" />
              Opening your newest game
            </span>
          </button>
        ) : (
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
