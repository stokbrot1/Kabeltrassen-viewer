/** Small interface icons (own artwork), drawn on a 24×24 grid with currentColor. */

const BASE = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export function PasteIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g {...BASE}>
        <path d="M9 4.5H7.5A2.5 2.5 0 0 0 5 7v11.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V7a2.5 2.5 0 0 0-2.5-2.5H15" />
        <rect x="9" y="3" width="6" height="3.5" rx="1.2" />
        <path d="M9 12.5h6M9 16h4" />
      </g>
    </svg>
  );
}

export function ChevronIcon({ size = 20, up = false }: { size?: number; up?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={{ transform: up ? 'rotate(180deg)' : undefined, transition: 'transform 200ms ease' }}>
      <path d="M6 9.5l6 6 6-6" {...BASE} strokeWidth={2.4} />
    </svg>
  );
}

export function CrownIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 17.5L3 8l5 4 4-6.5 4 6.5 5-4-1 9.5z" fill="currentColor" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" />
      <rect x="4" y="18.6" width="16" height="2.4" rx="1" fill="currentColor" />
    </svg>
  );
}

export function CloseIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" {...BASE} strokeWidth={2.2} />
    </svg>
  );
}

export function PlayIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8 5.8v12.4a1 1 0 0 0 1.5.86l10-6.2a1 1 0 0 0 0-1.72l-10-6.2A1 1 0 0 0 8 5.8z" fill="currentColor" />
    </svg>
  );
}

/** The app mark: a chunky "K" on a pressable green tile, set a little off-square (same artwork as public/icon.svg). */
export function AppMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" focusable="false" className="app-mark">
      <rect width="512" height="512" rx="96" fill="#45753c" />
      <rect width="512" height="472" rx="96" fill="#81b64c" />
      <g transform="rotate(-5 256 236)" fill="none" stroke="#fff" strokeWidth="76">
        <path d="M168 96 V376" />
        <path d="M348 96 L222 240" />
        <path d="M262 214 L360 376" />
      </g>
    </svg>
  );
}

/** Lowercase, slightly tilted word with a green block after it. */
export function Wordmark({ size = 24 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      <span aria-hidden="true">kibitz</span>
      <i aria-hidden="true" />
      <span className="visually-hidden">Kibitz</span>
    </span>
  );
}

export function CheckIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12.5l4.5 4.5L19 7.5" {...BASE} strokeWidth={2.6} />
    </svg>
  );
}

export function PlusIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 5.5v13M5.5 12h13" {...BASE} strokeWidth={2.4} />
    </svg>
  );
}

export function PersonIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g {...BASE}>
        <circle cx="12" cy="8.5" r="3.8" />
        <path d="M4.5 20c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
      </g>
    </svg>
  );
}

export function ShareIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g {...BASE}>
        <circle cx="6.5" cy="12" r="2.6" />
        <circle cx="17.5" cy="6" r="2.6" />
        <circle cx="17.5" cy="18" r="2.6" />
        <path d="M8.8 10.8l6.4-3.5M8.8 13.2l6.4 3.5" />
      </g>
    </svg>
  );
}

export function RefreshIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g {...BASE}>
        <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
        <path d="M19.5 4.5v4h-4" />
      </g>
    </svg>
  );
}

export function OfflineIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g {...BASE}>
        <path d="M2.5 9a14 14 0 0 1 6-3.3M21.5 9a14 14 0 0 0-8.7-3.5M5.5 12.5a9.5 9.5 0 0 1 4-2.3M18.5 12.5a9.5 9.5 0 0 0-2.1-1.6M9 16a4.5 4.5 0 0 1 4.2-1" />
        <circle cx="12" cy="19" r="0.6" fill="currentColor" />
        <path d="M4 3.5l16 17" />
      </g>
    </svg>
  );
}

export function TrashIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g {...BASE}>
        <path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3L17.5 7" />
        <path d="M10.2 11v6M13.8 11v6" />
      </g>
    </svg>
  );
}

export function MoreIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g fill="currentColor">
        <circle cx="12" cy="5.5" r="1.9" />
        <circle cx="12" cy="12" r="1.9" />
        <circle cx="12" cy="18.5" r="1.9" />
      </g>
    </svg>
  );
}

export function ArrowLeftIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M14.5 5.5L8 12l6.5 6.5" {...BASE} strokeWidth={2.5} />
    </svg>
  );
}

export function ArrowRightIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M9.5 5.5L16 12l-6.5 6.5" {...BASE} strokeWidth={2.4} />
    </svg>
  );
}

/** Training: a target. */
export function TrainIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g {...BASE}>
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="4.2" />
      </g>
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
    </svg>
  );
}

/** An open book (openings). */
export function BookIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g {...BASE}>
        <path d="M3.5 6C6.5 4.8 9.6 5.1 12 7c2.4-1.9 5.5-2.2 8.5-1v12.5c-3-1.2-6.1-.9-8.5 1-2.4-1.9-5.5-2.2-8.5-1z" />
        <path d="M12 7v12.5" />
      </g>
    </svg>
  );
}
