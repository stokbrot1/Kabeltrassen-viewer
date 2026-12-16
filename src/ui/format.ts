/** Small display helpers for the Games list and account menu. Pure, tested in format.test.ts. */
import type { Color, GameRecord } from '../shared/types';

/** chess.com time control → "10 min", "3|2", "1 day", "30 s". Empty string when unknown. */
export function formatTimeControl(tc: string | undefined): string {
  if (!tc || tc === '-' || tc === '?') return '';
  const daily = /^1\/(\d+)$/.exec(tc);
  if (daily) {
    const days = Math.max(1, Math.round(Number(daily[1]) / 86400));
    return days === 1 ? '1 day' : `${days} days`;
  }
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc);
  if (!m) return '';
  const base = Number(m[1]);
  const inc = m[2] ? Number(m[2]) : 0;
  const baseText = base % 60 === 0 ? String(base / 60) : base < 60 ? `${base} s` : (base / 60).toFixed(1).replace(/\.0$/, '');
  if (inc > 0) return `${base < 60 ? base + 's' : baseText}|${inc}`;
  return base < 60 ? `${base} s` : `${baseText} min`;
}

/** "Today", "Yesterday", or a short date ("Dec 5", with the year when it is not this year). */
export function formatGameDate(endTime: number | undefined, now: Date = new Date(), locale?: string): string {
  if (!endTime) return '';
  const d = new Date(endTime * 1000);
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(locale, opts);
}

export type Outcome = 'won' | 'lost' | 'draw' | 'unknown';

/** The result of a game seen from one side. */
export function outcomeFor(result: GameRecord['result'], side: Color): Outcome {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return side === 'white' ? 'won' : 'lost';
  if (result === '0-1') return side === 'black' ? 'won' : 'lost';
  return 'unknown';
}

export const OUTCOME_TEXT: Record<Outcome, string> = { won: 'Won', lost: 'Lost', draw: 'Draw', unknown: '' };
