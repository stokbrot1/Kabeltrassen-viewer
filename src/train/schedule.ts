/** Leitner boxes for opening positions. Pure: time is passed in. */
import type { Schedule } from './types';

const DAY = 86_400_000;
/** Days until the next review, by box. Box 0 is "again in this session". */
export const BOX_DAYS = [0, 1, 3, 7, 21, 60] as const;
/** A position counts as learned from this box on. */
export const LEARNED_BOX = 2;
export const MAX_NEW_PER_DAY = 3;

export function newSchedule(now: number): Schedule {
  return { box: 0, dueAt: now, seen: 0 };
}

export function isDue(s: Schedule, now: number): boolean {
  return s.dueAt <= now;
}

export function isLearned(s: Schedule | undefined): boolean {
  return !!s && s.box >= LEARNED_BOX;
}

/** Right on the first try → one box up; wrong or shown → back to box 0. */
export function grade(s: Schedule, correct: boolean, now: number): Schedule {
  const base = Number.isFinite(s.box) ? Math.min(5, Math.max(0, Math.round(s.box))) : 0;
  const box = (correct ? Math.min(5, base + 1) : 0) as Schedule['box'];
  return { box, dueAt: now + BOX_DAYS[box] * DAY, seen: s.seen + 1 };
}

/** Local calendar day as `YYYY-MM-DD`. */
export function dayKey(now: number): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
