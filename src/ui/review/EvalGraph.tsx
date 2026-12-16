import { memo, useCallback, useMemo, useRef } from 'react';
import type { Label } from '../../shared/types';

const W = 1000;
const H = 100;

interface Mark {
  ply: number;
  label: Label;
}

export interface EvalGraphProps {
  /** White win% per position (index = ply + 1); null where not evaluated yet. */
  series: readonly (number | null)[];
  marks: readonly Mark[];
  /** Current ply (−1 = start). */
  ply: number;
  onJump(ply: number): void;
}

/** Keeps the curve readable: squeezes the last few percent at both ends. */
function y(pct: number): number {
  const p = Math.max(1.5, Math.min(98.5, pct));
  return H - (p / 100) * H;
}

function xOf(index: number, count: number): number {
  return count <= 1 ? 0 : (index / (count - 1)) * W;
}

/** The area under White's curve. Memoised separately so the cursor can move without recomputing it. */
const GraphArea = memo(function GraphArea({ series }: { series: readonly (number | null)[] }) {
  const { area, line } = useMemo(() => {
    const n = series.length;
    const pts: string[] = [];
    let last = 50;
    let lastKnown = -1;
    series.forEach((v, i) => {
      if (v !== null) {
        last = v;
        lastKnown = i;
      }
    });
    if (lastKnown < 0) return { area: '', line: '' };
    last = 50;
    for (let i = 0; i <= lastKnown; i++) {
      const v = series[i];
      if (v !== null && v !== undefined) last = v;
      pts.push(`${xOf(i, n).toFixed(1)},${y(last).toFixed(1)}`);
    }
    const endX = xOf(lastKnown, n).toFixed(1);
    return { area: `M0,${H} L${pts.join(' L')} L${endX},${H} Z`, line: `M${pts.join(' L')}` };
  }, [series]);
  return (
    <svg className="rv-graph-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="rv-graph-mid" vectorEffect="non-scaling-stroke" />
      {area && <path d={area} className="rv-graph-area" />}
      {line && <path d={line} className="rv-graph-line" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
});

const GraphMarks = memo(function GraphMarks({ series, marks }: { series: readonly (number | null)[]; marks: readonly Mark[] }) {
  const n = series.length;
  return (
    <>
      {marks.map((m) => {
        const v = series[m.ply + 1];
        if (v === null || v === undefined) return null;
        return (
          <span
            key={m.ply}
            className="rv-graph-mark"
            style={{ left: `${(xOf(m.ply + 1, n) / W) * 100}%`, top: `${(y(v) / H) * 100}%`, background: `var(--l-${m.label})` }}
            data-label={m.label}
          />
        );
      })}
    </>
  );
});

/** Eval graph of the whole game (White's perspective). Tap or drag to jump. */
export const EvalGraph = memo(function EvalGraph({ series, marks, ply, onJump }: EvalGraphProps) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const n = series.length;

  const jumpAt = useCallback(
    (clientX: number) => {
      const el = ref.current;
      if (!el || n < 2) return;
      const r = el.getBoundingClientRect();
      const t = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      onJump(Math.round(t * (n - 1)) - 1);
    },
    [n, onJump],
  );

  return (
    <div
      ref={ref}
      className="rv-graph"
      data-testid="eval-graph"
      role="slider"
      tabIndex={-1}
      aria-label="Evaluation graph: tap to jump to a move"
      aria-valuemin={-1}
      aria-valuemax={n - 2}
      aria-valuenow={ply}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        jumpAt(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging.current) jumpAt(e.clientX);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
    >
      <GraphArea series={series} />
      <span className="rv-graph-cursor" style={{ left: `${(xOf(ply + 1, n) / W) * 100}%` }} />
      <GraphMarks series={series} marks={marks} />
    </div>
  );
});
