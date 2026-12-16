import { memo } from 'react';
import type { Color } from '../../shared/types';
import { Avatar } from '../Avatar';
import { formatClock } from './reviewModel';

export const PlayerStrip = memo(function PlayerStrip({
  side,
  name,
  rating,
  clock,
  toMove,
  winner,
}: {
  side: Color;
  name: string;
  rating: number | undefined;
  /** Seconds left, or undefined when the game has no clock data. */
  clock: number | undefined;
  toMove: boolean;
  winner: boolean;
}) {
  return (
    <div className={`rv-player${winner ? ' is-winner' : ''}`} data-testid={`rv-player-${side}`}>
      <Avatar name={name} side={side} size={26} />
      <span className="rv-player-name" title={name}>
        {name}
      </span>
      {rating !== undefined && <span className="rv-player-rating">({rating})</span>}
      {clock !== undefined && (
        <span className={`rv-clock rv-clock-${side}${toMove ? ' is-running' : ''}`} data-testid={`clock-${side}`}>
          {formatClock(clock)}
        </span>
      )}
    </div>
  );
});
