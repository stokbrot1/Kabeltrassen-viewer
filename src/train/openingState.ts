/** Opening trainer state: load/save, learning a line, grading, progress. Pure except for the repo. */
import type { Repo } from '../data/repo';
import { loadTree } from './openingSource';
import { enumerateLines, myKeys, type Line } from './openingTree';
import { dayKey, grade, isDue, isLearned, MAX_NEW_PER_DAY, newSchedule } from './schedule';
import type { OpeningState } from './types';

export const OPENING_KEY = 'openings';

export function freshOpeningState(): OpeningState {
  return { positions: {}, learned: {}, newToday: { day: '', count: 0 } };
}

export async function loadOpeningState(repo: Pick<Repo, 'getTrain'>): Promise<OpeningState> {
  const s = await repo.getTrain<OpeningState>(OPENING_KEY);
  if (!s || typeof s !== 'object' || !s.positions || !s.learned) return freshOpeningState();
  return sanitize(s);
}

/** Old or damaged stored state must never crash the screen or switch the daily limit off. */
function sanitize(s: OpeningState): OpeningState {
  const fresh = freshOpeningState();
  const positions: OpeningState['positions'] = {};
  for (const [k, v] of Object.entries(s.positions)) {
    if (v && Number.isFinite(v.box) && v.box >= 0 && v.box <= 5 && Number.isFinite(v.dueAt)) positions[k] = { box: v.box, dueAt: v.dueAt, seen: Number.isFinite(v.seen) ? v.seen : 0 };
  }
  const learned: OpeningState['learned'] = {};
  for (const [k, v] of Object.entries(s.learned)) if (Array.isArray(v)) learned[k] = v.filter((x) => typeof x === 'string');
  const nt = s.newToday;
  const newToday = nt && typeof nt.day === 'string' && Number.isFinite(nt.count) ? { day: nt.day, count: nt.count } : fresh.newToday;
  return { positions, learned, newToday, ...(typeof s.current === 'string' ? { current: s.current } : {}) };
}

/** New lines still allowed today. */
export function newLeft(state: OpeningState, now: number): number {
  const n = state.newToday.day === dayKey(now) ? state.newToday.count : 0;
  return Math.max(0, MAX_NEW_PER_DAY - n);
}

export function isLineLearned(state: OpeningState, treeId: string, line: Line): boolean {
  return (state.learned[treeId] ?? []).includes(line.id);
}

/** A line was learned (watched and played once): its positions enter the schedule. */
export function markLearned(state: OpeningState, treeId: string, line: Line, now: number): OpeningState {
  const positions = { ...state.positions };
  for (const k of myKeys([line])) positions[k] ??= newSchedule(now);
  const already = isLineLearned(state, treeId, line);
  const learned = already ? state.learned : { ...state.learned, [treeId]: [...(state.learned[treeId] ?? []), line.id] };
  const today = dayKey(now);
  const count = state.newToday.day === today ? state.newToday.count : 0;
  return { ...state, current: treeId, positions, learned, newToday: already ? state.newToday : { day: today, count: count + 1 } };
}

/** Grades one of my moves in practice. */
export function gradePosition(state: OpeningState, key: string, correct: boolean, now: number): OpeningState {
  const cur = state.positions[key] ?? newSchedule(now);
  return { ...state, positions: { ...state.positions, [key]: grade(cur, correct, now) } };
}

export function dueKeys(state: OpeningState, keys: string[], now: number): string[] {
  return keys.filter((k) => state.positions[k] && isDue(state.positions[k]!, now));
}

/** `learned / all`: positions in box ≥ 2 out of all my positions in the tree. */
export function progress(state: OpeningState, lines: Line[]): { learned: number; total: number } {
  const keys = myKeys(lines);
  return { learned: keys.filter((k) => isLearned(state.positions[k])).length, total: keys.length };
}

/** Text of the Openings tile: the opening in progress and its progress, if any. */
export async function openingSummary(repo: Pick<Repo, 'getTrain'>): Promise<string | null> {
  const s = await loadOpeningState(repo);
  if (!s.current) return null;
  try {
    const tree = await loadTree(s.current);
    if (!tree) return null;
    const p = progress(s, enumerateLines(tree));
    if (p.total === 0) return null;
    return `${tree.name} · ${p.learned}/${p.total}`;
  } catch {
    return null;
  }
}
