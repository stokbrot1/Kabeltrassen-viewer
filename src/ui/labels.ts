import type { Color, Label } from '../shared/types';

export const LABEL_NAMES: Record<Label, string> = {
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
  forced: 'Forced',
};

export const SIDE_NAMES: Record<Color, string> = { white: 'White', black: 'Black' };

/** "Brilliant moves", "Book moves", "Misses", … for sentences. */
export function labelPlural(label: Label, n: number): string {
  const name = LABEL_NAMES[label];
  if (label === 'miss') return n === 1 ? 'miss' : 'misses';
  if (label === 'mistake' || label === 'blunder' || label === 'inaccuracy') return n === 1 ? name.toLowerCase() : label === 'inaccuracy' ? 'inaccuracies' : `${name.toLowerCase()}s`;
  return `${name} move${n === 1 ? '' : 's'}`;
}
