/** Small pieces shared by the Review screen and the free board. */
import { Chess } from 'chess.js';
import type { Label, PositionEval } from '../../shared/types';
import type { BoardMove } from './ReviewBoard';
import { evalLeader, formatEval } from './reviewModel';

export interface LineMove {
  uci: string;
  san: string;
  from: string;
  to: string;
  fen: string;
}

export const PHRASE: Record<Label, string> = {
  brilliant: 'is brilliant',
  great: 'is a great move',
  best: 'is the best move',
  excellent: 'is excellent',
  good: 'is good',
  book: 'is a book move',
  inaccuracy: 'is an inaccuracy',
  mistake: 'is a mistake',
  miss: 'is a miss',
  blunder: 'is a blunder',
  forced: 'is the only move',
};

export function moveNumber(fenBefore: string): string {
  const parts = fenBefore.split(' ');
  const no = parts[5] ?? '1';
  return parts[1] === 'b' ? `${no}…` : `${no}.`;
}

export function applyUci(fen: string, m: BoardMove): LineMove | null {
  try {
    const c = new Chess(fen);
    const r = c.move({ from: m.from, to: m.to, ...(m.promotion ? { promotion: m.promotion } : {}) });
    return { uci: `${r.from}${r.to}${r.promotion ?? ''}`, san: r.san, from: r.from, to: r.to, fen: c.fen() };
  } catch {
    return null;
  }
}

export function Spinner() {
  return <span className="rv-spinner" aria-hidden="true" />;
}

export function EvalChip({ pos, testId }: { pos: PositionEval | undefined; testId?: string }) {
  const text = formatEval(pos);
  const lead = evalLeader(pos);
  return (
    <span className={`rv-chip${lead ? ` lead-${lead}` : ''}${text ? '' : ' is-empty'}`} data-testid={testId}>
      {text || '·'}
    </span>
  );
}
