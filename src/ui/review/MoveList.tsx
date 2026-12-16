import { memo, useEffect, useRef } from 'react';
import type { Label } from '../../shared/types';
import { LabelIcon } from '../icons/LabelIcon';
import { LABEL_NAMES } from '../labels';

export interface MoveListProps {
  sans: readonly string[];
  /** Label per ply, undefined while not analysed. */
  labels: readonly (Label | undefined)[];
  ply: number;
  onJump(ply: number): void;
}

const MoveCell = memo(function MoveCell({ ply, san, label, active, tabbable, onJump }: { ply: number; san: string; label: Label | undefined; active: boolean; tabbable: boolean; onJump(ply: number): void }) {
  return (
    <button
      type="button"
      tabIndex={tabbable ? 0 : -1}
      className={`rv-move${active ? ' is-active' : ''}`}
      data-testid={`move-${ply}`}
      data-label={label ?? ''}
      data-ply={ply}
      aria-current={active ? 'step' : undefined}
      aria-label={label ? `${san}, ${LABEL_NAMES[label]}` : san}
      onClick={() => onJump(ply)}
    >
      <span className="rv-move-icon">{label ? <LabelIcon label={label} size={16} /> : null}</span>
      <span className="rv-move-san">{san}</span>
    </button>
  );
});

/** Two moves per row; the current move is highlighted and kept in view inside the list only. */
export const MoveList = memo(function MoveList({ sans, labels, ply, onJump }: MoveListProps) {
  const ref = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    if (ply < 0) {
      if (ply === -1) list.scrollTop = 0;
      return;
    }
    const el = list.querySelector<HTMLElement>(`[data-ply="${ply}"]`);
    if (!el) return;
    // One Tab stop for the whole list: keep keyboard focus on the current move.
    if (list.contains(document.activeElement) && document.activeElement !== el) el.focus({ preventScroll: true });
    // Measured on screen: offsetTop is relative to the nearest positioned ancestor, which may not be the list.
    const lr = list.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const top = er.top - lr.top + list.scrollTop;
    const bottom = top + er.height;
    const pad = 8;
    if (top < list.scrollTop + pad) list.scrollTop = Math.max(0, top - pad);
    else if (bottom > list.scrollTop + list.clientHeight - pad) list.scrollTop = bottom - list.clientHeight + pad;
  }, [ply]);

  const rows: number[] = [];
  for (let i = 0; i < sans.length; i += 2) rows.push(i);
  const tabStop = ply >= 0 && ply < sans.length ? ply : 0;

  return (
    <ol ref={ref} className="rv-moves" data-testid="move-list" aria-label="Moves">
      {rows.map((i) => (
        <li key={i} className="rv-move-row">
          <span className="rv-move-no">{i / 2 + 1}.</span>
          <MoveCell ply={i} san={sans[i] ?? ''} label={labels[i]} active={ply === i} tabbable={tabStop === i} onJump={onJump} />
          {i + 1 < sans.length ? <MoveCell ply={i + 1} san={sans[i + 1] ?? ''} label={labels[i + 1]} active={ply === i + 1} tabbable={tabStop === i + 1} onJump={onJump} /> : <span />}
        </li>
      ))}
    </ol>
  );
});
