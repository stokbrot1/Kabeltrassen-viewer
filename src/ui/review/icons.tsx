/** Review screen icons (own artwork), 24×24 grid, currentColor. */

const BASE = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Svg({ size, children }: { size: number; children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export function BackIcon({ size = 22 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M14.5 5.5L8 12l6.5 6.5" {...BASE} strokeWidth={2.5} />
    </Svg>
  );
}

export function PrevIcon({ size = 26 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M15 5.5L8.5 12l6.5 6.5" {...BASE} strokeWidth={2.8} />
    </Svg>
  );
}

export function NextIcon({ size = 26 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M9 5.5l6.5 6.5L9 18.5" {...BASE} strokeWidth={2.8} />
    </Svg>
  );
}

export function KeyMomentIcon({ size = 20 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M5 20V4.5M5 5h11.5l-2.2 3.8 2.2 3.7H5" {...BASE} />
    </Svg>
  );
}

export function SoundIcon({ size = 22, muted }: { size?: number; muted: boolean }) {
  return (
    <Svg size={size}>
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" {...BASE} fill="currentColor" strokeWidth={1.6} />
      {muted ? <path d="M16 9.5l5 5M21 9.5l-5 5" {...BASE} /> : <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" {...BASE} />}
    </Svg>
  );
}

export function RetryIcon({ size = 18 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4v4.5H9" {...BASE} />
    </Svg>
  );
}

export function DeeperIcon({ size = 18 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="10.5" cy="10.5" r="5.8" {...BASE} />
      <path d="M15 15l4.8 4.8M8 10.5h5M10.5 8v5" {...BASE} />
    </Svg>
  );
}

export function BulbIcon({ size = 18 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V17h5.2v-.7c0-.8.4-1.5 1-2A6 6 0 0 0 12 3.5z" {...BASE} strokeWidth={2} />
    </Svg>
  );
}
