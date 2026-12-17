import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Color } from '../../shared/types';
import type { Line } from '../../train/openingTree';
import { pickLine, pickRepeat, repeatKey, nextToLearn } from '../../train/openingDrill';
import { gradePosition, markLearned, newLeft } from '../../train/openingState';
import { isDue } from '../../train/schedule';
import { applyUci } from '../../train/puzzleRules';
import type { OpeningState, OpeningTree } from '../../train/types';
import { BackIcon, SoundIcon } from '../review/icons';
import { ReviewBoard, type BoardMove } from '../review/ReviewBoard';
import { isMuted, playSound, setMuted, soundForSan } from '../sound';

export interface RunEntry {
  tree: OpeningTree;
  lines: Line[];
}

type Phase = 'watch' | 'play' | 'done' | 'idle';

interface View {
  entry: RunEntry | null;
  line: Line | null;
  /** Index of the next move of the line. */
  i: number;
  fen: string;
  lastMove: { from: string; to: string } | null;
  arrow: string | null;
  tone: 'normal' | 'wrong' | 'right';
  phase: Phase;
  note: string;
  /** Practice: positions answered right / wrong in this line. */
  right: number;
  wrong: number;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY: View = { entry: null, line: null, i: 0, fen: START_FEN, lastMove: null, arrow: null, tone: 'normal', phase: 'idle', note: '', right: 0, wrong: 0 };
const WATCH_MS = 850;
const OPP_MS = 450;
const WRONG_MS = 650;

const sq = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) });

/** learn: watch, then play a new line. practise: due positions, graded. repeat: any learned line, nothing saved. */
export type RunMode = 'learn' | 'practise' | 'repeat';

export interface OpeningRunProps {
  mode: RunMode;
  entries: RunEntry[];
  initial: OpeningState;
  /** Learn mode: start with this line (the first one not learned yet when omitted). */
  onSave(s: OpeningState): void;
  onExit(): void;
  /** Continue freely from the line's final position, with analysis. */
  onPlay?(fen: string, side: Color): void;
  now?: () => number;
}

/** One line at a time: watch it (learn mode), then play my side of it. */
export function OpeningRun({ mode, entries, initial, onSave, onExit, onPlay, now = Date.now }: OpeningRunProps) {
  const [v, setV] = useState<View>(EMPTY);
  const [muted, setMutedState] = useState(isMuted());
  const st = useRef<OpeningState>(initial);
  const token = useRef(0);
  const timers = useRef<number[]>([]);
  const busy = useRef(false);
  const alive = useRef(true);
  const vRef = useRef(v);
  vRef.current = v;
  const graded = useRef<Set<string>>(new Set());
  const lastLine = useRef<string | undefined>(undefined);
  /** Repeat: lines already played in this round. */
  const repeated = useRef<Set<string>>(new Set());
  const lastKey = useRef<string | undefined>(undefined);

  const later = useCallback((ms: number, fn: () => void) => {
    const t = token.current;
    timers.current.push(
      window.setTimeout(() => {
        if (t === token.current && alive.current) fn();
      }, ms),
    );
  }, []);
  const clearTimers = useCallback(() => {
    token.current++;
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
    busy.current = false;
  }, []);

  const save = useCallback(
    (s: OpeningState) => {
      st.current = s;
      onSave(s);
    },
    [onSave],
  );

  /** From move `i` on: the opponent's moves play themselves, my move waits. */
  const advance = useCallback(
    (entry: RunEntry, line: Line, i: number) => {
      const m = line.moves[i];
      if (!m) {
        // The line is over.
        if (mode === 'learn') save(markLearned(st.current, entry.tree.id, line, now()));
        lastLine.current = line.id;
        lastKey.current = repeatKey(entry.tree.id, line.id);
        setV((c) => ({ ...c, phase: 'done', arrow: null, tone: 'right', note: '' }));
        return;
      }
      if (m.mine) {
        busy.current = false;
        setV((c) => ({ ...c, i, phase: 'play', tone: 'normal' }));
        return;
      }
      busy.current = true;
      later(OPP_MS, () => {
        playSound(soundForSan(m.san));
        setV((c) => ({ ...c, i: i + 1, fen: m.fenAfter, lastMove: sq(m.uci), tone: 'normal' }));
        advance(entry, line, i + 1);
      });
    },
    [later, mode, now, save],
  );

  const begin = useCallback(
    (entry: RunEntry, line: Line) => {
      clearTimers();
      graded.current = new Set();
      const base = { ...EMPTY, entry, line };
      if (mode === 'learn') {
        setV({ ...base, phase: 'watch' });
        const step = (i: number) => {
          const m = line.moves[i];
          if (!m) {
            later(1100, () => {
              setV({ ...base, phase: 'play' });
              advance(entry, line, 0);
            });
            return;
          }
          later(i === 0 ? 500 : WATCH_MS, () => {
            playSound(soundForSan(m.san));
            setV((c) => ({ ...c, i: i + 1, fen: m.fenAfter, lastMove: sq(m.uci) }));
            step(i + 1);
          });
        };
        step(0);
      } else {
        setV({ ...base, phase: 'play' });
        advance(entry, line, 0);
      }
    },
    [advance, clearTimers, later, mode],
  );

  /** The next line to work on, or null. */
  const choose = useCallback((): { entry: RunEntry; line: Line } | null => {
    const s = st.current;
    if (mode === 'learn') {
      if (newLeft(s, now()) <= 0) return null;
      const e = entries[0];
      const line = e ? nextToLearn(e.lines, s.learned[e.tree.id] ?? []) : null;
      return e && line ? { entry: e, line } : null;
    }
    if (mode === 'repeat') return pickRepeat(entries, s, repeated.current, lastKey.current);
    let best: { entry: RunEntry; line: Line; due: number } | null = null;
    for (const e of entries) {
      const ids = s.learned[e.tree.id] ?? [];
      const c = pickLine(e.lines, s, now(), ids, lastLine.current) ?? pickLine(e.lines, s, now(), ids);
      if (c && (!best || c.due > best.due)) best = { entry: e, line: c.line, due: c.due };
    }
    return best;
  }, [entries, mode, now]);

  const next = useCallback(() => {
    const c = choose();
    if (!c) {
      clearTimers();
      setV({ ...EMPTY, phase: 'idle' });
      return;
    }
    if (mode === 'repeat') {
      const k = repeatKey(c.entry.tree.id, c.line.id);
      if (repeated.current.has(k)) repeated.current = new Set();
      repeated.current.add(k);
    }
    begin(c.entry, c.line);
  }, [begin, choose, clearTimers, mode]);

  useEffect(() => {
    alive.current = true;
    next();
    return () => {
      alive.current = false;
      clearTimers();
    };
    // Started once per mount; later lines start from the buttons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Practice only: this position is due and not graded in this run yet. */
  const gradable = (key: string): boolean => {
    if (mode !== 'practise' || graded.current.has(key)) return false;
    const s = st.current.positions[key];
    return !!s && isDue(s, now());
  };
  /** Repeat: the first try at each position counts, nothing is saved. */
  const countable = (key: string) => mode === 'repeat' && !graded.current.has(key);
  const count = (key: string, correct: boolean) => {
    graded.current.add(key);
    setV((c) => ({ ...c, right: c.right + (correct ? 1 : 0), wrong: c.wrong + (correct ? 0 : 1) }));
  };
  const grade = (key: string, correct: boolean) => {
    graded.current.add(key);
    save(gradePosition(st.current, key, correct, now()));
    setV((c) => ({ ...c, right: c.right + (correct ? 1 : 0), wrong: c.wrong + (correct ? 0 : 1) }));
  };

  const onMove = useCallback(
    (bm: BoardMove) => {
      const cur = vRef.current;
      if (busy.current || cur.phase !== 'play' || !cur.line || !cur.entry) return;
      const m = cur.line.moves[cur.i];
      if (!m || !m.mine) return;
      const uci = bm.from + bm.to + (bm.promotion ?? '');
      const entry = cur.entry;
      const line = cur.line;
      const i = cur.i;
      if (uci === m.uci) {
        if (gradable(m.key)) grade(m.key, true);
        else if (countable(m.key)) count(m.key, true);
        playSound(soundForSan(m.san));
        busy.current = true;
        setV((c) => ({ ...c, i: i + 1, fen: m.fenAfter, lastMove: sq(m.uci), arrow: null, tone: 'right', note: m.name ?? '' }));
        advance(entry, line, i + 1);
        return;
      }
      const wrong = applyUci(cur.fen, uci);
      if (!wrong) return;
      if (gradable(m.key)) grade(m.key, false);
      else if (countable(m.key)) count(m.key, false);
      busy.current = true;
      playSound(soundForSan(wrong.san));
      setV((c) => ({ ...c, fen: wrong.fen, lastMove: sq(wrong.uci), tone: 'wrong', note: 'Not this line.' }));
      later(WRONG_MS, () => {
        busy.current = false;
        setV((c) => ({ ...c, fen: m.fenBefore, lastMove: i > 0 ? sq(line.moves[i - 1]!.uci) : null, tone: 'normal', arrow: m.uci }));
      });
    },
    // gradable/grade/countable/count read refs and props only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [advance, later],
  );

  const showMove = () => {
    const cur = vRef.current;
    const m = cur.line?.moves[cur.i];
    if (!m || !m.mine || cur.phase !== 'play' || busy.current) return;
    if (gradable(m.key)) grade(m.key, false);
    else if (countable(m.key)) count(m.key, false);
    setV((c) => ({ ...c, arrow: m.uci, note: '' }));
  };

  const skipWatch = () => {
    const cur = vRef.current;
    if (cur.phase !== 'watch' || !cur.entry || !cur.line) return;
    clearTimers();
    setV({ ...EMPTY, entry: cur.entry, line: cur.line, phase: 'play' });
    advance(cur.entry, cur.line, 0);
  };

  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  const tree = v.entry?.tree ?? entries[0]?.tree;
  const color = tree?.color ?? 'white';
  const interactive = v.phase === 'play' && !!v.line?.moves[v.i]?.mine;
  const lastMove = useMemo(() => v.lastMove, [v.lastMove]);
  const expected = v.line?.moves[v.i]?.uci ?? '';
  const nameNow = useMemo(() => {
    if (!v.line) return '';
    for (let k = Math.min(v.i, v.line.moves.length) - 1; k >= 0; k--) {
      const n = v.line.moves[k]!.name;
      if (n) return n;
    }
    return '';
  }, [v.line, v.i]);
  const canNext = (v.phase === 'done' || v.phase === 'idle') && choose() !== null;

  const idleText =
    mode === 'learn'
      ? newLeft(st.current, now()) <= 0
        ? 'That is enough new lines for today. Come back tomorrow.'
        : 'You have learned every line of this opening.'
      : mode === 'repeat'
        ? 'Learn a line first.'
        : 'Nothing to practise right now. Come back later or learn a new line.';

  return (
    <div className="rv tr tr-play" data-testid="opening-run" data-mode={mode} data-phase={v.phase} data-fen={v.fen} data-orientation={color} data-expected={interactive ? expected : ''} data-line={v.line?.id ?? ''} data-opening={tree?.id ?? ''}>
      <header className="rv-header">
        <div className="rv-header-row">
          <button type="button" className="kz-icon-btn rv-back" onClick={onExit} aria-label="Back" data-testid="opening-run-back">
            <BackIcon />
          </button>
          <h1 className="rv-heading">{tree?.name ?? 'Openings'}</h1>
          <button type="button" className="kz-icon-btn" onClick={toggleMute} aria-label={muted ? 'Turn sounds on' : 'Turn sounds off'} aria-pressed={muted} data-testid="mute">
            <SoundIcon muted={muted} />
          </button>
        </div>
      </header>

      <div className="rv-stage">
        <div className="tr-bar">
          <span className="tr-side" data-testid="opening-heading">{mode === 'learn' ? (v.phase === 'watch' ? 'Watch the line' : v.phase === 'done' ? 'Line learned' : 'Now you play') : v.phase === 'done' ? 'Line done' : `${color === 'white' ? 'White' : 'Black'} to move`}</span>
          <span className="tr-rating tr-opname" data-testid="opening-name-now" title={nameNow}>{nameNow}</span>
        </div>
        <div className="rv-board-row">
          {v.line ? (
            <ReviewBoard fen={v.fen} orientation={color} lastMove={lastMove} badge={null} arrowUci={v.arrow} tone={v.tone} interactive={interactive} onMove={onMove} />
          ) : (
            <div className="rv-board tr-board-empty" aria-hidden="true" />
          )}
        </div>
      </div>

      <div className="rv-side">
        <div className="rv-panel">
          {v.phase === 'watch' && (
            <section className="rv-card tr-card" data-testid="opening-card">
              <p className="rv-text">{tree?.idea}</p>
              <div className="rv-actions">
                <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={skipWatch} data-testid="opening-skip">Skip</button>
              </div>
            </section>
          )}
          {v.phase === 'play' && (
            <section className={`rv-card tr-card${v.tone === 'wrong' ? ' is-retry' : ''}`} data-testid="opening-card">
              <p className="rv-text">{v.note || (mode === 'learn' ? 'Play the moves you just saw.' : 'Play your move from the line.')}</p>
              <div className="rv-actions">
                <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={showMove} data-testid="opening-show">Show move</button>
              </div>
            </section>
          )}
          {v.phase === 'done' && (
            <section className="rv-card tr-card" data-testid="opening-result">
              {nameNow && <p className="rv-text rv-muted" data-testid="opening-line-name">{nameNow}</p>}
              <p className="rv-text">
                {mode === 'learn'
                  ? 'Well done. It will come back for practice.'
                  : v.wrong === 0
                    ? `All ${v.right} right.`
                    : mode === 'repeat'
                      ? `${v.right} right, ${v.wrong} wrong.`
                      : `${v.right} right, ${v.wrong} to repeat.`}
              </p>
              <div className="rv-actions">
                {canNext && (
                  <button type="button" className="kz-btn kz-btn-primary rv-action" onClick={next} data-testid="opening-next">
                    {mode === 'practise' ? 'Next' : 'Next line'}
                  </button>
                )}
                {onPlay && (
                  <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={() => onPlay(v.fen, color)} data-testid="opening-play-on">Play on</button>
                )}
                <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={onExit} data-testid="opening-done">Done</button>
              </div>
            </section>
          )}
          {v.phase === 'idle' && (
            <section className="rv-card tr-card" data-testid="opening-idle">
              <p className="rv-text">{idleText}</p>
              <div className="rv-actions">
                <button type="button" className="kz-btn kz-btn-primary rv-action" onClick={onExit} data-testid="opening-done">Done</button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
