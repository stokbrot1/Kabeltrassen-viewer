import { useEffect, useId, useRef, useState } from 'react';
import type { AddAccountResult } from '../app/library';
import type { Account } from '../shared/types';
import { PasteIcon } from './icons/UiIcons';
import { addAccountSentence } from './messages';

export interface UsernameFormProps {
  addAccount(username: string): Promise<AddAccountResult>;
  onAdded(account: Account): void;
  /** Shown under an error, so a game can still be opened without an account. */
  onPaste?: (() => void) | undefined;
  submitLabel: string;
  /** Prefix for the test ids: `<prefix>-username`, `<prefix>-submit`, `<prefix>-error`. */
  testIdPrefix: string;
  autoFocus?: boolean;
  /** Called with true while chess.com is being asked. */
  onBusy?: (busy: boolean) => void;
}

/** One field "Your chess.com username" and one button; used by First open and "Add account". */
export function UsernameForm({ addAccount, onAdded, onPaste, submitLabel, testIdPrefix, autoFocus, onBusy }: UsernameFormProps) {
  const id = useId();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (autoFocus) input.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const submit = async () => {
    const u = name.trim();
    if (!u || busy) return;
    setBusy(true);
    onBusy?.(true);
    setError(null);
    const r = await addAccount(u);
    if (!alive.current) return;
    setBusy(false);
    onBusy?.(false);
    if (r.ok) {
      setName('');
      onAdded(r.account);
    } else {
      setError(addAccountSentence(r.error, u));
      input.current?.focus({ preventScroll: true });
    }
  };

  return (
    <form
      className={`uf${busy ? ' is-busy' : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      noValidate
    >
      <label className="uf-label" htmlFor={id}>
        Your chess.com username
      </label>
      <input
        id={id}
        ref={input}
        className="uf-input"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          if (error) setError(null);
        }}
        placeholder="e.g. magnuscarlsen"
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="username"
        spellCheck={false}
        enterKeyHint="go"
        maxLength={40}
        readOnly={busy}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : undefined}
        data-testid={`${testIdPrefix}-username`}
      />
      <button type="submit" className="kz-btn kz-btn-primary kz-btn-hero uf-submit" disabled={!name.trim() || busy} data-testid={`${testIdPrefix}-submit`}>
        {busy ? (
          <>
            <span className="kz-spinner" aria-hidden="true" />
            Checking with chess.com…
          </>
        ) : (
          submitLabel
        )}
      </button>
      <div className="uf-error-slot" aria-live="polite">
        {error && (
          <div className="uf-error" id={`${id}-err`} role="alert">
            <p data-testid={`${testIdPrefix}-error`}>{error}</p>
            {onPaste && (
              <button type="button" className="kz-btn kz-btn-quiet uf-paste" onClick={onPaste} data-testid={`${testIdPrefix}-paste`}>
                <PasteIcon size={18} />
                Paste a game instead
              </button>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
