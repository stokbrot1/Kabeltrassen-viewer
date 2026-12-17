/** Which line to practise next. Pure. */
import type { Line } from './openingTree';
import { isDue } from './schedule';
import type { OpeningState } from './types';

export interface DrillChoice {
  line: Line;
  due: number;
}

/**
 * Among the learned lines, the one with the most due positions (ties: the one with the
 * earliest due position). Lines are tried in the order given, so the main line wins a tie.
 */
export function pickLine(lines: Line[], state: OpeningState, now: number, learnedIds: string[], avoid?: string): DrillChoice | null {
  let best: (DrillChoice & { first: number }) | null = null;
  for (const line of lines) {
    if (!learnedIds.includes(line.id)) continue;
    if (line.id === avoid && lines.length > 1) continue;
    let due = 0;
    let first = Infinity;
    const seen = new Set<string>();
    for (const m of line.moves) {
      if (!m.mine || seen.has(m.key)) continue;
      seen.add(m.key);
      const s = state.positions[m.key];
      if (s && isDue(s, now)) {
        due++;
        first = Math.min(first, s.dueAt);
      }
    }
    if (!due) continue;
    if (!best || due > best.due || (due === best.due && first < best.first)) best = { line, due, first };
  }
  return best ? { line: best.line, due: best.due } : null;
}

/** The next line to learn: the first one not learned yet. */
export function nextToLearn(lines: Line[], learnedIds: string[]): Line | null {
  return lines.find((l) => !learnedIds.includes(l.id)) ?? null;
}

/** Key of a line across openings (line ids repeat between trees). */
export const repeatKey = (treeId: string, lineId: string) => `${treeId}:${lineId}`;

/**
 * Repeat mode: the next learned line not played in this round yet, in tree order.
 * When the round is over it starts again, but not with the line just played.
 */
export function pickRepeat<E extends { tree: { id: string }; lines: Line[] }>(
  entries: E[],
  state: OpeningState,
  played: Set<string>,
  last?: string,
): { entry: E; line: Line } | null {
  const all = entries.flatMap((entry) =>
    entry.lines.filter((l) => (state.learned[entry.tree.id] ?? []).includes(l.id)).map((line) => ({ entry, line, key: repeatKey(entry.tree.id, line.id) })),
  );
  if (!all.length) return null;
  const pick = all.find((x) => !played.has(x.key)) ?? all.find((x) => x.key !== last) ?? all[0]!;
  return { entry: pick.entry, line: pick.line };
}
