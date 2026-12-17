import type { ReactNode } from 'react';
import type { Label } from '../../shared/types';

/**
 * Own artwork: a disc in the label colour with a darker lower rim (a little depth, as on review
 * boards) and a bold white glyph with a soft shadow. 24×24 grid.
 */

const STROKE = { fill: 'none', stroke: '#fff', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function bang(x: number, w = 2.7): ReactNode {
  return (
    <g key={`b${x}`}>
      <path d={`M${x} 6.6 V13.2`} {...STROKE} strokeWidth={w} />
      <circle cx={x} cy={17.3} r={w * 0.62} fill="#fff" />
    </g>
  );
}

/** A question mark centred on x; r is the radius of its hook. */
function query(x: number, r = 3, w = 2.5): ReactNode {
  const top = 6.2 + r;
  const ex = x + r * 0.4;
  const ey = top + r * 0.917; // point on the circle, a little right of the bottom
  return (
    <g key={`q${x}`}>
      <path d={`M${x - r} ${top} A${r} ${r} 0 1 1 ${ex} ${ey} C${x + 0.2} ${ey + 0.35} ${x} ${ey + 0.8} ${x} ${ey + 1.6} V${ey + 1.9}`} {...STROKE} strokeWidth={w} />
      <circle cx={x} cy={17.4} r={w * 0.62} fill="#fff" />
    </g>
  );
}

function star(points: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI / points) * i - Math.PI / 2;
    pts.push(`${(12 + r * Math.cos(a)).toFixed(2)},${(12.4 + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

const GLYPHS: Record<Label, () => ReactNode> = {
  brilliant: () => [bang(9, 3), bang(15, 3)],
  great: () => bang(12, 3.3),
  best: () => <polygon points={star(5, 6.8, 2.9)} fill="#fff" stroke="#fff" strokeWidth={1} strokeLinejoin="round" />,
  // A thumbs-up: cuff on the left, hand with the thumb raised.
  excellent: () => (
    <g fill="#fff" stroke="#fff" strokeLinejoin="round">
      <rect x="5.6" y="11" width="3" height="7" rx="0.8" strokeWidth={0.8} />
      <path d="M9.8 11.2 L12.6 6.4 C13.3 5.4 14.9 5.9 14.6 7.3 L14 10.2 H17.4 C18.4 10.2 19 11.1 18.7 12 L17.3 16.9 C17.1 17.6 16.5 18 15.8 18 H9.8 Z" strokeWidth={1} />
    </g>
  ),
  good: () => <path d="M7 12.6 L10.5 16 L17 8.4" {...STROKE} strokeWidth={3.2} />,
  book: () => (
    <g {...STROKE} strokeWidth={1.8}>
      <path d="M5.8 8 C8 7 10.2 7.2 12 8.6 C13.8 7.2 16 7 18.2 8 V16.6 C16 15.8 13.8 15.9 12 17.2 C10.2 15.9 8 15.8 5.8 16.6 Z" />
      <path d="M12 8.6 V17" />
    </g>
  ),
  inaccuracy: () => [query(9.2, 2.6, 2.7), bang(15.8, 2.8)],
  mistake: () => query(12, 3.2, 3.1),
  miss: () => <path d="M8.3 8.3 L15.7 15.7 M15.7 8.3 L8.3 15.7" {...STROKE} strokeWidth={3.3} />,
  blunder: () => [query(8.5, 2.5, 2.7), query(15.5, 2.5, 2.7)],
  forced: () => <path d="M6.8 12 H16.6 M12.9 8.2 L16.8 12 L12.9 15.8" {...STROKE} strokeWidth={3} />,
};

export function LabelIcon({ label, size = 28, className }: { label: Label; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `label-icon ${className}` : 'label-icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-label={label}
    >
      <circle cx="12" cy="12" r="12" fill={`color-mix(in srgb, var(--l-${label}) 72%, #000)`} />
      <circle cx="12" cy="11.4" r="11.4" fill={`var(--l-${label})`} />
      <g className="label-glyph">{GLYPHS[label]()}</g>
    </svg>
  );
}
