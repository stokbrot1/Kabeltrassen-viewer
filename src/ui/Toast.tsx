import { useEffect } from 'react';

/** A short note floating above the bottom edge; it never moves the layout. */
export function Toast({ message, onDone, ms = 3600 }: { message: string | null; onDone(): void; ms?: number }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, ms);
    return () => clearTimeout(t);
  }, [message, onDone, ms]);
  return (
    <div className="toast-slot" aria-live="polite">
      {message && (
        <div className="toast" role="status" data-testid="toast" onClick={onDone}>
          {message}
        </div>
      )}
    </div>
  );
}
