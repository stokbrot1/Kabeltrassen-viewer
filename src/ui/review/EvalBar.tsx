import { memo } from 'react';
import type { Color } from '../../shared/types';

/**
 * Vertical evaluation bar from White's perspective. `whitePct` is White's win chance (0..100),
 * null while the position is not evaluated (the bar keeps its last height).
 */
export const EvalBar = memo(function EvalBar({ whitePct, text, orientation }: { whitePct: number | null; text: string; orientation: Color }) {
  const pct = whitePct === null ? 50 : Math.max(2, Math.min(98, whitePct));
  const whiteAhead = whitePct === null || whitePct >= 50;
  // The white part grows from the bottom when White is at the bottom.
  const whiteAtBottom = orientation === 'white';
  return (
    <div
      className={`rv-evalbar${whiteAtBottom ? '' : ' is-flipped'}${whitePct === null ? ' is-pending' : ''}`}
      data-testid="eval-bar"
      data-white-pct={whitePct === null ? '' : whitePct.toFixed(1)}
      role="img"
      aria-label={text ? `Evaluation ${text}` : 'Evaluation not ready yet'}
    >
      <span className="rv-evalbar-fill" style={{ transform: `scaleY(${pct / 100})` }} />
      <span className={`rv-evalbar-text ${whiteAhead === whiteAtBottom ? 'at-bottom' : 'at-top'} ${whiteAhead ? 'on-white' : 'on-black'}`}>{text.replace(/^[+−]/, '')}</span>
    </div>
  );
});
