import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getRepo } from '../../data/repo';
import { applyUci, expectedMove, newRun, startPuzzle, step, type PuzzleRun, type PuzzleStart } from '../../train/puzzleRules';
import { createPuzzleSource, browserGetJson, type PuzzleSource } from '../../train/puzzleSource';
import { freshPuzzleState, loadPuzzleState, PUZZLE_KEY, rateAttempt } from '../../train/puzzleState';
import { themeName } from '../../train/themes';
import type { PuzzleRow, PuzzleState } from '../../train/types';
import { LabelIcon } from '../icons/LabelIcon';
import { BackIcon, RetryIcon, SoundIcon } from '../review/icons';
import { ReviewBoard, type BoardMove } from '../review/ReviewBoard';
import { isMuted, playSound, setMuted, soundForSan } from '../sound';

type Phase = 'loading' | 'intro' | 'solving' | 'solved' | 'failed' | 'retry' | 'retried' | 'error' | 'empty';

interface View {
  puzzle: PuzzleRow | null;
  start: PuzzleStart | null;
  run: PuzzleRun | null;
  fen: string;
  lastMove: { from: string; to: string } | null;
  arrow: string | null;
  tone: 'normal' | 'wrong' | 'right';
  phase: Phase;
  note: string;
  /** Rating before/after the first attempt, once it is decided. */
  delta: { before: number; after: number } | null;
}

const EMPTY: View = { puzzle: null, start: null, run: null, fen: '8/8/8/8/8/8/8/8 w - - 0 1', lastMove: null, arrow: null, tone: 'normal', phase: 'loading', note: '', delta: null };

const INTRO_MS = 450;
const REPLY_MS = 380;
const WRONG_MS = 650;

const sq = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) });

export function PuzzleScreen({ onBack, source: injected }: { onBack(): void; source?: PuzzleSource }) {
  const source = useMemo(() => injected ?? createPuzzleSource({ getJson: browserGetJson() }), [injected]);
  const repo = useMemo(() => getRepo(), []);
  const [v, setV] = useState<View>(EMPTY);
  const [rating, setRating] = useState<number | null>(null);
  const [muted, setMutedState] = useState(isMuted());
  const stateRef = useRef<PuzzleState | null>(null);
  /** The first attempt decides the rating; this is true until it is decided. */
  const firstRef = useRef(true);
  const token = useRef(0);
  const timers = useRef<number[]>([]);
  const busy = useRef(false);
  const alive = useRef(true);
  const vRef = useRef(v);
  vRef.current = v;

  const later = useCallback((ms: number, fn: () => void) => {
    const t = token.current;
    const id = window.setTimeout(() => {
      if (t === token.current && alive.current) fn();
    }, ms);
    timers.current.push(id);
  }, []);

  const clearTimers = useCallback(() => {
    token.current++;
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
    busy.current = false;
  }, []);

  const save = useCallback(
    (s: PuzzleState) => {
      stateRef.current = s;
      void repo.setTrain(PUZZLE_KEY, s).catch(() => undefined);
    },
    [repo],
  );

  const begin = useCallback(
    (p: PuzzleRow, start: PuzzleStart) => {
      if (!alive.current) return;
      firstRef.current = true;
      setV({ ...EMPTY, puzzle: p, start, run: newRun(p, start), fen: p.fen, phase: 'intro' });
      later(INTRO_MS, () => {
        playSound(soundForSan(start.first.san));
        setV((c) => ({ ...c, fen: start.first.fen, lastMove: sq(start.first.uci), phase: 'solving' }));
      });
    },
    [later],
  );

  const load = useCallback(async () => {
    clearTimers();
    setV({ ...EMPTY });
    try {
      const st = stateRef.current ?? (await loadPuzzleState(repo));
      stateRef.current = st;
      setRating(Math.round(st.me.rating));
      let seen = new Set(st.seen);
      // A puzzle with unreadable moves is skipped (and counted as seen) instead of blocking.
      for (let tries = 0; tries < 5; tries++) {
        const p = await source.next(st.me.rating, seen);
        if (!p) {
          setV({ ...EMPTY, phase: 'empty' });
          return;
        }
        const start = startPuzzle(p);
        if (start) {
          begin(p, start);
          return;
        }
        seen = new Set(seen).add(p.id);
        st.seen = [...st.seen, p.id];
      }
      setV({ ...EMPTY, phase: 'error' });
    } catch {
      setV({ ...EMPTY, phase: 'error' });
    }
  }, [begin, clearTimers, repo, source]);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      clearTimers();
    };
  }, [load, clearTimers]);

  /** The first attempt is over: the rating moves, once. */
  const decide = useCallback(
    (p: PuzzleRow, solved: boolean): { before: number; after: number } | null => {
      if (!firstRef.current) return null;
      firstRef.current = false;
      const r = rateAttempt(stateRef.current ?? freshPuzzleState(), p.id, p.rating, solved);
      save(r.state);
      setRating(r.after);
      return { before: r.before, after: r.after };
    },
    [save],
  );

  const onMove = useCallback(
    (m: BoardMove) => {
      const cur = vRef.current;
      if (busy.current || !cur.run || !cur.puzzle || !cur.start) return;
      if (cur.phase !== 'solving' && cur.phase !== 'retry') return;
      const uci = m.from + m.to + (m.promotion ?? '');
      const res = step(cur.run, uci);
      const retrying = cur.phase === 'retry';
      if (res.kind === 'wrong') {
        const wrong = applyUci(cur.run.fen, uci);
        if (!wrong) return;
        busy.current = true;
        playSound(soundForSan(wrong.san));
        const delta = retrying ? null : decide(cur.puzzle, false);
        const back = cur.run.fen;
        const solution = expectedMove(cur.run);
        setV((c) => ({ ...c, fen: wrong.fen, lastMove: sq(wrong.uci), tone: 'wrong', phase: retrying ? 'retry' : 'failed', delta: delta ?? c.delta, note: retrying ? 'Not that one. Try again.' : '' }));
        later(WRONG_MS, () => {
          busy.current = false;
          setV((c) => ({ ...c, fen: back, lastMove: c.run ? lastOf(c.run) : null, tone: 'normal', arrow: retrying ? null : solution }));
        });
        return;
      }
      busy.current = true;
      playSound(soundForSan(res.mine.san));
      setV((c) => ({ ...c, run: res.run, fen: res.mine.fen, lastMove: sq(res.mine.uci), tone: 'right', note: '' }));
      const finish = () => {
        busy.current = false;
        const delta = retrying ? null : decide(cur.puzzle!, true);
        setV((c) => ({ ...c, phase: retrying ? 'retried' : 'solved', delta: delta ?? c.delta, tone: 'right' }));
      };
      if (!res.reply) {
        finish();
        return;
      }
      const reply = res.reply;
      later(REPLY_MS, () => {
        playSound(soundForSan(reply.san));
        setV((c) => ({ ...c, fen: reply.fen, lastMove: sq(reply.uci), tone: 'normal' }));
        if (res.done) finish();
        else busy.current = false;
      });
    },
    [decide, later],
  );

  const showSolution = useCallback(() => {
    const cur = vRef.current;
    if (!cur.puzzle || !cur.run || cur.phase !== 'solving' || busy.current) return;
    const delta = decide(cur.puzzle, false);
    setV((c) => ({ ...c, phase: 'failed', delta: delta ?? c.delta, arrow: expectedMove(cur.run!) }));
  }, [decide]);

  const retry = useCallback(() => {
    clearTimers();
    const cur = vRef.current;
    if (!cur.puzzle || !cur.start) return;
    setV((c) => ({ ...c, run: newRun(cur.puzzle!, cur.start!), fen: cur.start!.first.fen, lastMove: sq(cur.start!.first.uci), arrow: null, tone: 'normal', phase: 'retry', note: '' }));
  }, [clearTimers]);

  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  const p = v.puzzle;
  const color = v.start?.color ?? 'white';
  const interactive = v.phase === 'solving' || v.phase === 'retry';
  const lastMoveMemo = useMemo(() => (v.lastMove ? { from: v.lastMove.from, to: v.lastMove.to } : null), [v.lastMove]);
  const theme = p ? themeName(p.themes) : undefined;
  const finished = v.phase === 'solved' || v.phase === 'failed' || v.phase === 'retried';

  const heading = (() => {
    switch (v.phase) {
      case 'solved':
      case 'retried':
        return 'Solved';
      case 'failed':
        return 'Not quite';
      case 'retry':
        return 'Try again';
      default:
        return `${color === 'white' ? 'White' : 'Black'} to move`;
    }
  })();

  const ratingText = rating === null ? '' : String(rating);
  let deltaText = '';
  let deltaClass = '';
  if (v.delta) {
    const d = v.delta.after - v.delta.before;
    deltaText = d >= 0 ? `+${d}` : `−${Math.abs(d)}`;
    deltaClass = d >= 0 ? ' is-up' : ' is-down';
  }

  return (
    <div
      className="rv tr tr-play"
      data-testid="puzzle"
      data-phase={v.phase}
      data-fen={v.fen}
      data-puzzle-id={p?.id ?? ''}
      data-orientation={color}
      data-solution={v.run ? (expectedMove(v.run) ?? '') : ''}
      data-rating={ratingText}
    >
      <header className="rv-header">
        <div className="rv-header-row">
          <button type="button" className="kz-icon-btn rv-back" onClick={onBack} aria-label="Back" data-testid="puzzle-back">
            <BackIcon />
          </button>
          <h1 className="rv-heading">Puzzles</h1>
          <button type="button" className="kz-icon-btn" onClick={toggleMute} aria-label={muted ? 'Turn sounds on' : 'Turn sounds off'} aria-pressed={muted} data-testid="mute">
            <SoundIcon muted={muted} />
          </button>
        </div>
      </header>

      <div className="rv-stage">
        <div className="tr-bar">
          <span className="tr-side" data-testid="puzzle-heading">{heading}</span>
          <span className="tr-rating" data-testid="puzzle-rating-now">
            {ratingText}
            {deltaText ? <b className={`tr-delta${deltaClass}`} data-testid="puzzle-delta">{deltaText}</b> : null}
          </span>
        </div>
        <div className="rv-board-row">
          {p ? (
            <ReviewBoard fen={v.fen} orientation={color} lastMove={lastMoveMemo} badge={null} arrowUci={v.arrow} tone={v.tone} interactive={interactive} onMove={onMove} />
          ) : (
            <div className="rv-board tr-board-empty" aria-hidden="true" />
          )}
        </div>
      </div>

      <div className="rv-side">
        <div className="rv-panel">
          {v.phase === 'loading' && (
            <section className="rv-card tr-card" data-testid="puzzle-loading">
              <p className="rv-text rv-muted">Loading a puzzle…</p>
            </section>
          )}
          {v.phase === 'error' && (
            <section className="rv-card tr-card" data-testid="puzzle-error">
              <p className="rv-text">Couldn’t load puzzles. Check your connection.</p>
              <div className="rv-actions">
                <button type="button" className="kz-btn kz-btn-primary rv-action" onClick={() => void load()} data-testid="puzzle-reload">Try again</button>
              </div>
            </section>
          )}
          {v.phase === 'empty' && (
            <section className="rv-card tr-card" data-testid="puzzle-empty">
              <p className="rv-text">You have solved every puzzle near your rating. Check back after the next update.</p>
            </section>
          )}
          {(v.phase === 'intro' || v.phase === 'solving' || v.phase === 'retry') && (
            <section className={`rv-card tr-card${v.phase === 'retry' ? ' is-retry' : ''}`} data-testid="puzzle-card">
              <p className="rv-text">
                {v.phase === 'retry'
                  ? v.note || 'Play it out, this one is not rated.'
                  : `Find the best move for ${color === 'white' ? 'White' : 'Black'}.`}
              </p>
              <div className="rv-actions">
                {v.phase === 'solving' && (
                  <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={showSolution} data-testid="show-solution">
                    Show solution
                  </button>
                )}
              </div>
            </section>
          )}
          {finished && p && (
            <section className="rv-card tr-card" data-testid="puzzle-result" data-result={v.phase === 'failed' ? 'failed' : 'solved'}>
              <div className="rv-card-head">
                <span className="rv-card-icon"><LabelIcon label={v.phase === 'failed' ? 'miss' : 'best'} size={28} /></span>
                <h2 className="rv-title">{v.phase === 'failed' ? 'Not quite' : v.phase === 'retried' ? 'Solved (not rated)' : 'Solved'}</h2>
                {v.delta ? <span className={`tr-delta-chip${deltaClass}`}>{v.delta.after}</span> : null}
              </div>
              <p className="rv-text">
                {v.phase === 'failed' ? 'The arrow shows the best move.' : 'Well found.'}
                {theme ? <> <span className="rv-muted">Theme: {theme}.</span></> : null}
              </p>
              <div className="rv-actions">
                {v.phase === 'failed' && (
                  <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={retry} data-testid="puzzle-retry">
                    <RetryIcon />
                    Retry
                  </button>
                )}
                <button type="button" className="kz-btn kz-btn-primary rv-action" onClick={() => void load()} data-testid="puzzle-next">
                  Next
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/** The last move played in a run's position, for the highlight after a wrong try is undone. */
function lastOf(run: PuzzleRun): { from: string; to: string } | null {
  const i = run.next - 1;
  const m = run.puzzle.moves[i];
  return m ? sq(m) : null;
}
