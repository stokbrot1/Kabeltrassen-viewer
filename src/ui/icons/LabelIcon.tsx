import type { ReactNode } from 'react';
import type { Label } from '../../shared/types';

/** Own artwork: a filled disc in the label colour with a white glyph. 24×24 grid. */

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
  brilliant: () => [bang(9.2, 2.6), bang(14.8, 2.6)],
  great: () => bang(12, 2.9),
  best: () => <polygon points={star(5, 6.8, 2.9)} fill="#fff" stroke="#fff" strokeWidth={1} strokeLinejoin="round" />,
  excellent: () => <polygon points={star(4, 6.8, 2.2)} fill="#fff" stroke="#fff" strokeWidth={0.8} strokeLinejoin="round" />,
  good: () => <path d="M7.2 12.6 L10.6 15.9 L16.9 8.6" {...STROKE} strokeWidth={2.8} />,
  book: () => (
    <g {...STROKE} strokeWidth={1.8}>
      <path d="M5.8 8 C8 7 10.2 7.2 12 8.6 C13.8 7.2 16 7 18.2 8 V16.6 C16 15.8 13.8 15.9 12 17.2 C10.2 15.9 8 15.8 5.8 16.6 Z" />
      <path d="M12 8.6 V17" />
    </g>
  ),
  inaccuracy: () => [query(9.4, 2.6, 2.3), bang(15.6, 2.4)],
  mistake: () => query(12, 3.1, 2.7),
  miss: () => <path d="M8.3 8.3 L15.7 15.7 M15.7 8.3 L8.3 15.7" {...STROKE} strokeWidth={2.9} />,
  blunder: () => [query(8.7, 2.5, 2.3), query(15.3, 2.5, 2.3)],
  forced: () => <path d="M6.8 12 H16.6 M12.9 8.2 L16.8 12 L12.9 15.8" {...STROKE} strokeWidth={2.6} />,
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
      <circle cx="12" cy="12" r="12" fill={`var(--l-${label})`} />
      {GLYPHS[label]()}
    </svg>
  );
}
