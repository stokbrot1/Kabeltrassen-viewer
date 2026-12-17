import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { CATALOGUE } from '../../scripts/openings-catalogue';
import { TRAPS } from '../../scripts/traps-catalogue';
import { pickLine, pickRepeat, nextToLearn, repeatKey } from './openingDrill';
import { dueKeys, freshOpeningState, gradePosition, markLearned, newLeft, progress } from './openingState';
import { enumerateLines, myKeys, positionKey } from './openingTree';
import { BOX_DAYS, dayKey, grade, isDue, newSchedule } from './schedule';
import type { OpeningTree, Schedule } from './types';

const DAY = 86_400_000;
const NOW = new Date(2026, 5, 10, 12).getTime();

const tree: OpeningTree = {
  id: 't',
  name: 'Test',
  color: 'white',
  idea: '',
  keyIdeas: [],
  root: [
    {
      uci: 'e2e4',
      san: 'e4',
      children: [
        { uci: 'e7e5', san: 'e5', children: [{ uci: 'g1f3', san: 'Nf3', children: [{ uci: 'b8c6', san: 'Nc6', children: [] }] }] },
        { uci: 'c7c5', san: 'c5', children: [{ uci: 'g1f3', san: 'Nf3', children: [] }] },
      ],
    },
  ],
};

describe('schedule', () => {
  it('moves up one box when right and drops to 0 when wrong', () => {
    let s = newSchedule(NOW);
    s = grade(s, true, NOW);
    expect(s.box).toBe(1);
    expect(s.dueAt).toBe(NOW + BOX_DAYS[1] * DAY);
    s = grade(s, true, NOW);
    expect(s.box).toBe(2);
    s = grade(s, false, NOW);
    expect(s.box).toBe(0);
    expect(isDue(s, NOW)).toBe(true);
  });
  it('stops at box 5', () => {
    let s: Schedule = { box: 5, dueAt: 0, seen: 0 };
    s = grade(s, true, NOW);
    expect(s.box).toBe(5);
    expect(s.dueAt).toBe(NOW + 60 * DAY);
  });
  it('dayKey is a local date', () => expect(dayKey(NOW)).toBe('2026-06-10'));
});

describe('tree', () => {
  it('enumerates lines, main line first, with my moves marked', () => {
    const lines = enumerateLines(tree);
    expect(lines).toHaveLength(2);
    expect(lines[0]!.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(lines[0]!.moves.map((m) => m.mine)).toEqual([true, false, true, false]);
  });
  it('shares the key of a shared position, and keys differ between trees', () => {
    const [a, b] = enumerateLines(tree);
    expect(a!.moves[0]!.key).toBe(b!.moves[0]!.key);
    expect(a!.moves[2]!.key).not.toBe(b!.moves[2]!.key);
    expect(positionKey('x', a!.moves[0]!.fenBefore)).not.toBe(a!.moves[0]!.key);
    expect(myKeys([a!, b!])).toHaveLength(3);
  });
  it('skips an unreadable node instead of throwing', () => {
    const broken: OpeningTree = { ...tree, root: [{ uci: 'e2e5', san: '?', children: [] }, tree.root[0]!] };
    expect(enumerateLines(broken)).toHaveLength(2);
  });
});

describe('state', () => {
  const [a, b] = enumerateLines(tree) as [ReturnType<typeof enumerateLines>[0], ReturnType<typeof enumerateLines>[0]];
  it('learning a line schedules my positions once and counts a new line per day', () => {
    let s = freshOpeningState();
    expect(newLeft(s, NOW)).toBe(3);
    s = markLearned(s, 't', a, NOW);
    expect(Object.keys(s.positions)).toHaveLength(2);
    expect(newLeft(s, NOW)).toBe(2);
    s = markLearned(s, 't', a, NOW); // again: not a new line
    expect(newLeft(s, NOW)).toBe(2);
    s = markLearned(s, 't', b, NOW);
    expect(Object.keys(s.positions)).toHaveLength(3);
    expect(newLeft(s, NOW + DAY)).toBe(3);
  });
  it('progress counts boxes of 2 and up', () => {
    let s = markLearned(freshOpeningState(), 't', a, NOW);
    expect(progress(s, [a, b])).toEqual({ learned: 0, total: 3 });
    const k = a.moves[0]!.key;
    s = gradePosition(gradePosition(s, k, true, NOW), k, true, NOW);
    expect(progress(s, [a, b])).toEqual({ learned: 1, total: 3 });
    expect(dueKeys(s, [k], NOW)).toEqual([]);
    expect(dueKeys(s, [k], NOW + 4 * DAY)).toEqual([k]);
  });
  it('a wrong answer sends the position back to box 0', () => {
    let s = markLearned(freshOpeningState(), 't', a, NOW);
    const k = a.moves[0]!.key;
    s = gradePosition(gradePosition(s, k, true, NOW), k, true, NOW);
    s = gradePosition(s, k, false, NOW);
    expect(s.positions[k]!.box).toBe(0);
  });
});

describe('drill', () => {
  const [a, b] = enumerateLines(tree) as [ReturnType<typeof enumerateLines>[0], ReturnType<typeof enumerateLines>[0]];
  it('picks nothing when nothing is learned or due', () => {
    expect(pickLine([a, b], freshOpeningState(), NOW, [])).toBeNull();
    let s = markLearned(freshOpeningState(), 't', a, NOW);
    for (const m of a.moves) if (m.mine) s = gradePosition(s, m.key, true, NOW);
    expect(pickLine([a, b], s, NOW, [a.id])).toBeNull();
  });
  it('picks the learned line with due positions and can avoid the last one', () => {
    let s = markLearned(markLearned(freshOpeningState(), 't', a, NOW), 't', b, NOW);
    expect(pickLine([a, b], s, NOW, [a.id, b.id])?.line.id).toBe(a.id);
    expect(pickLine([a, b], s, NOW, [a.id, b.id], a.id)?.line.id).toBe(b.id);
    expect(nextToLearn([a, b], [a.id])?.id).toBe(b.id);
    expect(nextToLearn([a, b], [a.id, b.id])).toBeNull();
    s = freshOpeningState();
  });
  it('repeat goes through every learned line, then starts again without the last one', () => {
    const s = markLearned(markLearned(freshOpeningState(), 't', a, NOW), 't', b, NOW);
    const entries = [{ tree, lines: [a, b] }];
    expect(pickRepeat(entries, freshOpeningState(), new Set())).toBeNull();
    expect(pickRepeat(entries, s, new Set())?.line.id).toBe(a.id);
    expect(pickRepeat(entries, s, new Set([repeatKey('t', a.id)]))?.line.id).toBe(b.id);
    const both = new Set([repeatKey('t', a.id), repeatKey('t', b.id)]);
    expect(pickRepeat(entries, s, both, repeatKey('t', a.id))?.line.id).toBe(b.id);
    const one = markLearned(freshOpeningState(), 't', a, NOW);
    expect(pickRepeat(entries, one, new Set([repeatKey('t', a.id)]), repeatKey('t', a.id))?.line.id).toBe(a.id);
  });
});

describe('catalogue (the same lines the build script merges)', () => {
  it('has unique ids and a 50/50 split between colours', () => {
    expect(new Set(CATALOGUE.map((e) => e.id)).size).toBe(CATALOGUE.length);
    const white = CATALOGUE.filter((e) => e.color === 'white').length;
    expect(white).toBeGreaterThanOrEqual(6);
    expect(CATALOGUE.length - white).toBeGreaterThanOrEqual(6);
  });
});

describe('traps', () => {
  it('have their own ids, legal lines, and every line ends on my move', () => {
    const ids = [...CATALOGUE, ...TRAPS].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TRAPS) {
      expect(t.id.startsWith('trap-')).toBe(true);
      for (const line of t.lines) {
        const c = new Chess();
        const sans = line.split(' ');
        for (const san of sans) c.move(san);
        // The last move is the punishment, played by the learner.
        expect((sans.length % 2 === 1) === (t.color === 'white'), `${t.id}: ${line}`).toBe(true);
      }
    }
  });
});
