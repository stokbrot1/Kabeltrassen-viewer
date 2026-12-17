import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BUDGET } from '../../app/engineService';
import { getRepo } from '../../data/repo';
import { bookLoaded, bookName, loadBook } from '../../scoring/book';
import { loadPuzzleState } from '../../train/puzzleState';
import type { Color, Label } from '../../shared/types';
import { LabelIcon } from '../icons/LabelIcon';
import { isMuted, playSound, setMuted, soundForSan } from '../sound';
import { EvalBar } from '../review/EvalBar';
import { BackIcon, NextIcon, PrevIcon, SoundIcon } from '../review/icons';
import { labelLine } from '../review/lineLabels';
import { applyUci, EvalChip, moveNumber, PHRASE, Spinner, type LineMove } from '../review/parts';
import { ReviewBoard, type BoardMove } from '../review/ReviewBoard';
import { formatEval, GOOD_AS_BEST, numberedLine, pvToSan, whiteWinPercent } from '../review/reviewModel';
import { cachedEval, useEngineEval, type EvalCache } from '../review/useEngineEval';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** The given position if it is legal, else the start. */
function validFen(fen: string | undefined): string {
  if (!fen) return START_FEN;
  try {
    return new Chess(fen).fen();
  } catch {
    return START_FEN;
  }
}

/** Ply number of a position (0 = White's first move). */
function plyOf(fen: string): number {
  const p = fen.split(' ');
  return (Math.max(1, Number(p[5]) || 1) - 1) * 2 + (p[1] === 'b' ? 1 : 0);
}

/**
 * A board to play both sides on, from the start or any position. Every move gets the same label
 * as a move in a reviewed game, with the engine's evaluation and its better move.
 */
export function FreeBoard({ onBack, startFen: given, orientation: initialSide = 'white' }: { onBack(): void; startFen?: string; orientation?: Color }) {
  const startFen = useMemo(() => validFen(given), [given]);
  const [line, setLine] = useState<LineMove[]>([]);
  const [cursor, setCursor] = useState(-1);
  const [side, setSide] = useState<Color>(initialSide);
  const [muted, setMutedState] = useState(isMuted());
  const [rating, setRating] = useState<number | null>(null);
  const [bookReady, setBookReady] = useState(bookLoaded);
  const cache = useMemo<EvalCache>(() => new Map(), []);

  useEffect(() => {
    let live = true;
    // Labels use the puzzle rating as the player's strength.
    void loadPuzzleState(getRepo()).then((s) => live && setRating(Math.round(s.me.rating)), () => live && setRating(1500));
    if (!bookLoaded()) loadBook().then(() => live && setBookReady(true), () => {});
    return () => {
      live = false;
    };
  }, []);

  const fen = cursor >= 0 ? line[cursor]!.fen : startFen;
  const fenBefore = cursor > 0 ? line[cursor - 1]!.fen : cursor === 0 ? startFen : null;
  const ev = useEngineEval(fen, BUDGET.explore, cache);
  const evBefore = useEngineEval(fenBefore, BUDGET.explore, cache);
  const r = rating ?? 1500;
  const labels = useMemo(
    () =>
      labelLine(
        line.slice(0, cursor + 1),
        { startFen, firstPly: plyOf(startFen), rating: { white: r, black: r }, allBookSoFar: bookReady && (startFen === START_FEN || !!bookName(startFen)) },
        (f) => cachedEval(cache, f, BUDGET.explore),
      ),
    // The cache fills as the evaluations arrive, which `ev`/`evBefore` report.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [line, cursor, startFen, r, bookReady, cache, ev.status, evBefore.status],
  );
  const shown = cursor >= 0 ? line[cursor] : undefined;
  const label: Label | undefined = cursor >= 0 ? labels[cursor] : undefined;
  const beforePos = fenBefore ? cachedEval(cache, fenBefore, BUDGET.explore) : undefined;
  const bestBefore = beforePos?.lines[0]?.pv[0];
  const missed = !!shown && !!label && !GOOD_AS_BEST.has(label) && !!bestBefore && bestBefore !== shown.uci;
  const pos = ev.status === 'done' ? ev.eval : undefined;

  const lastBar = useRef<{ pct: number | null; text: string }>({ pct: 50, text: '0.0' });
  if (pos) lastBar.current = { pct: whiteWinPercent(pos, r), text: formatEval(pos) };

  const opening = useMemo(() => {
    if (!bookReady) return '';
    for (let k = cursor; k >= -1; k--) {
      const n = bookName(k >= 0 ? line[k]!.fen : startFen);
      if (n) return n;
    }
    return '';
  }, [bookReady, cursor, line, startFen]);

  const play = (mv: LineMove) => {
    playSound(soundForSan(mv.san));
    setLine((l) => [...l.slice(0, cursor + 1), mv]);
    setCursor((c) => c + 1);
  };
  const onMove = (m: BoardMove) => {
    const mv = applyUci(fen, m);
    if (mv) play(mv);
  };
  const playBest = () => {
    const u = pos?.lines[0]?.pv[0];
    const mv = u ? applyUci(fen, { from: u.slice(0, 2), to: u.slice(2, 4), ...(u.length > 4 ? { promotion: u[4]! } : {}) }) : null;
    if (mv) play(mv);
  };
  const undo = () => {
    if (cursor < 0) return;
    setLine((l) => l.slice(0, cursor));
    setCursor((c) => c - 1);
  };
  const reset = () => {
    setLine([]);
    setCursor(-1);
  };
  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  const lastMove = useMemo(() => (shown ? { from: shown.from, to: shown.to } : null), [shown]);
  const badge = useMemo(() => (shown && label ? { square: shown.to, label } : null), [shown, label]);
  const lineText = numberedLine(startFen, line.slice(0, cursor + 1).map((m) => m.san));
  const busy = ev.status === 'loading' || (!!shown && !label && evBefore.status === 'loading');

  return (
    <div className="rv" data-testid="free-board" data-fen={fen} data-label={label ?? ''} data-orientation={side}>
      <header className="rv-header">
        <div className="rv-header-row">
          <button type="button" className="kz-icon-btn rv-back" onClick={onBack} aria-label="Back" data-testid="board-back">
            <BackIcon />
          </button>
          <h1 className="rv-heading">Board</h1>
          <button type="button" className="kz-icon-btn" onClick={toggleMute} aria-label={muted ? 'Turn sounds on' : 'Turn sounds off'} aria-pressed={muted} data-testid="mute">
            <SoundIcon muted={muted} />
          </button>
        </div>
      </header>

      <div className="rv-stage">
        <div className="rv-board-row">
          <EvalBar whitePct={lastBar.current.pct} text={lastBar.current.text} orientation={side} />
          <ReviewBoard fen={fen} orientation={side} lastMove={lastMove} badge={badge} arrowUci={missed ? bestBefore! : null} interactive={rating !== null} onMove={onMove} />
        </div>
      </div>

      <div className="rv-side">
        <div className="rv-panel">
          <section className="rv-card is-explore" data-testid="board-card">
            <div className="rv-card-head">
              {shown ? (
                <>
                  <span className="rv-card-icon">{label ? <LabelIcon label={label} size={28} /> : <span className="rv-icon-ph" />}</span>
                  <h2 className="rv-title" data-testid="board-label">
                    <span className="rv-title-move">
                      {moveNumber(fenBefore!)} {shown.san}
                    </span>{' '}
                    {label ? (
                      <span className="rv-title-label" style={{ color: `var(--l-${label})` }}>
                        {PHRASE[label]}
                      </span>
                    ) : null}
                  </h2>
                </>
              ) : (
                <h2 className="rv-title">Play any move</h2>
              )}
              {busy ? <Spinner /> : null}
              <EvalChip pos={pos} testId="board-eval" />
            </div>
            {missed && beforePos ? (
              <p className="rv-line" data-testid="board-best">
                Better: {numberedLine(fenBefore!, pvToSan(fenBefore!, beforePos.lines[0]!.pv, 3))}
              </p>
            ) : null}
            <p className="rv-text">
              {opening ? <span className="rv-muted">{opening}. </span> : null}
              {lineText || 'Both sides are yours. Every move gets a label.'}
            </p>
            <div className="rv-actions">
              <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={undo} disabled={cursor < 0} data-testid="board-undo">
                Undo
              </button>
              <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={reset} disabled={!line.length} data-testid="board-reset">
                Reset
              </button>
              <button type="button" className="kz-btn kz-btn-primary rv-action" onClick={playBest} disabled={!pos?.lines[0]?.pv[0]} data-testid="board-best-move">
                Play best
              </button>
            </div>
          </section>
        </div>
        <nav className="rv-nav" aria-label="Move navigation">
          <button type="button" className="rv-nav-btn" onClick={() => setCursor((c) => Math.max(-1, c - 1))} disabled={cursor < 0} aria-label="Previous move" data-testid="prev">
            <PrevIcon />
          </button>
          <button type="button" className="rv-nav-btn rv-nav-key" onClick={() => setSide((s) => (s === 'white' ? 'black' : 'white'))} data-testid="board-flip" aria-label="Flip the board">
            <span>Flip</span>
          </button>
          <button type="button" className="rv-nav-btn" onClick={() => setCursor((c) => Math.min(line.length - 1, c + 1))} disabled={cursor >= line.length - 1} aria-label="Next move" data-testid="next">
            <NextIcon />
          </button>
        </nav>
      </div>
    </div>
  );
}
