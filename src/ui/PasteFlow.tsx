import { useCallback, useEffect, useRef, useState } from 'react';
import type { ParsedGame } from '../shared/types';
import { CloseIcon, PasteIcon } from './icons/UiIcons';
import { interpretPaste } from './pasteText';

interface SheetState {
  open: boolean;
  /** One plain sentence about the last attempt. */
  message?: string;
  tone?: 'link' | 'problem';
}

function canReadClipboard(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.clipboard && typeof navigator.clipboard.readText === 'function';
}

/**
 * Paste flow: read the clipboard; if that is denied or unsupported, open a
 * sheet with a text box. Usable text becomes a game, anything else one sentence.
 */
export function usePasteFlow(onGame: (game: ParsedGame, pgn: string) => void) {
  const [sheet, setSheet] = useState<SheetState>({ open: false });

  const handleText = useCallback(
    (text: string) => {
      const o = interpretPaste(text);
      if (o.kind === 'game') {
        setSheet({ open: false });
        onGame(o.game, o.pgn);
        return true;
      }
      setSheet({ open: true, message: o.message, tone: o.kind });
      return false;
    },
    [onGame],
  );

  const paste = useCallback(async () => {
    if (!canReadClipboard()) {
      setSheet({ open: true });
      return;
    }
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Denied or not allowed here: let the user paste by hand.
      setSheet((s) => ({ open: true, ...(s.open && s.message ? { message: s.message, tone: s.tone } : {}) }));
      return;
    }
    handleText(text);
  }, [handleText]);

  const close = useCallback(() => setSheet({ open: false }), []);

  const element = sheet.open ? <PasteSheet message={sheet.message} tone={sheet.tone} onSubmit={handleText} onPasteAgain={canReadClipboard() ? paste : undefined} onClose={close} /> : null;
  return { paste, element };
}

function PasteSheet({
  message,
  tone,
  onSubmit,
  onPasteAgain,
  onClose,
}: {
  message?: string | undefined;
  tone?: 'link' | 'problem' | undefined;
  onSubmit(text: string): boolean;
  onPasteAgain: (() => void) | undefined;
  onClose(): void;
}) {
  const [text, setText] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    if (!message) area.current?.focus();
  }, [message]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="paste-title" data-testid="paste-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id="paste-title">Paste a game</h2>
          <button type="button" className="kz-icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        {message && (
          <p className={`sheet-message tone-${tone ?? 'problem'}`} role="alert" data-testid="paste-message">
            {message}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (onSubmit(text)) setText('');
          }}
        >
          <label className="visually-hidden" htmlFor="paste-text">
            Game text
          </label>
          <textarea
            id="paste-text"
            ref={area}
            className="sheet-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'Paste the game here\n\n[White "…"]\n1. e4 e5 2. Nf3 …'}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            rows={6}
            data-testid="paste-textarea"
          />
          <div className="sheet-actions">
            {onPasteAgain && (
              <button type="button" className="kz-btn kz-btn-quiet" onClick={onPasteAgain} data-testid="paste-again">
                <PasteIcon size={18} />
                Paste again
              </button>
            )}
            <button type="submit" className="kz-btn kz-btn-primary" disabled={!text.trim()} data-testid="paste-submit">
              Review
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
