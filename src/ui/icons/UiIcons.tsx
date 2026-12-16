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

/** The app mark: a 2×2 board tile with a rising line (same artwork as public/icon.svg). */
export function AppMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" focusable="false" className="app-mark">
      <rect width="512" height="512" rx="112" fill="#121418" />
      <g transform="translate(96 96)">
        <rect width="160" height="160" fill="#2a2f38" />
        <rect x="160" y="160" width="160" height="160" fill="#2a2f38" />
        <rect x="160" width="160" height="160" fill="#1b1f26" />
        <rect y="160" width="160" height="160" fill="#1b1f26" />
      </g>
      <path d="M120 352 L200 288 L264 316 L392 160" fill="none" stroke="#f0b43c" strokeWidth="36" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="392" cy="160" r="30" fill="#f0b43c" />
    </svg>
  );
}
