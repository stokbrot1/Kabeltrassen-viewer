import { Chess } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analysePosition, BUDGET } from '../../app/engineService';
import { isAbortError } from '../../engine/pool';
import { explainMove } from '../../explain/explainMove';
import { bookLoaded, loadBook } from '../../scoring/book';
import { bookPrefix, ratingOf } from '../../scoring/buildReport';
import { expectedForMover } from '../../scoring/winChance';
import type { Color, GameReport, Label, MoveAnalysis, ParsedGame, PositionEval } from '../../shared/types';
import { LabelIcon } from '../icons/LabelIcon';
import { isMuted, playSound, setMuted, soundForSan } from '../sound';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { BackIcon, BulbIcon, DeeperIcon, KeyMomentIcon, NextIcon, PrevIcon, RetryIcon, SoundIcon } from './icons';
import { MoveList } from './MoveList';
import { PlayerStrip } from './PlayerStrip';
import { ReviewBoard, type BoardMove } from './ReviewBoard';
import {
  clockAt,
  displayRating,
  evalLeader,
  formatEval,
  GOOD_AS_BEST,
  GRAPH_MARK_LABELS,
  hasClocks,
  movesByPly,
  nextKeyMoment,
  numberedLine,
  pvToSan,
  RETRY_LABELS,
  whiteWinPercent,
  winSeries,
} from './reviewModel';
import { labelLine } from './lineLabels';
import { cachedEval, useEngineEval, type EvalCache } from './useEngineEval';

export interface ReviewScreenProps {
  game: ParsedGame;
  report: GameReport | null;
  /** 0..1 analysis progress; the thin line shows while `analysing`. */
  progress: number;
  analysing: boolean;
  /** Which side is at the bottom of the board. */
  orientation: Color;
  /** Ply to open at (−1 = start position). */
  initialPly: number;
  onBack(): void;
  /** Reports the current ply (for the address bar). */
  onPlyChange?(ply: number): void;
}

interface LineMove {
  uci: string;
  san: string;
  from: string;
  to: string;
  fen: string;
}

type RetryVerdict = 'checking' | 'correct' | 'wrong';

type Mode =
  | { kind: 'game' }
  | { kind: 'retry'; ply: number; attempt: LineMove | null; verdict: RetryVerdict | null; nearBest: boolean; showBest: boolean }
  | { kind: 'explore'; basePly: number; line: LineMove[]; cursor: number };

const PHRASE: Record<Label, string> = {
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

const PIECE_CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

function moveNumber(fenBefore: string): string {
  const parts = fenBefore.split(' ');
  const no = parts[5] ?? '1';
  return parts[1] === 'b' ? `${no}…` : `${no}.`;
}

function applyUci(fen: string, m: BoardMove): LineMove | null {
  try {
    const c = new Chess(fen);
    const r = c.move({ from: m.from, to: m.to, ...(m.promotion ? { promotion: m.promotion } : {}) });
    return { uci: `${r.from}${r.to}${r.promotion ?? ''}`, san: r.san, from: r.from, to: r.to, fen: c.fen() };
  } catch {
    return null;
  }
}

function isOver(fen: string): boolean {
  try {
    return new Chess(fen).isGameOver();
  } catch {
    return true;
  }
}

function Spinner() {
  return <span className="rv-spinner" aria-hidden="true" />;
}

function EvalChip({ pos, testId }: { pos: PositionEval | undefined; testId?: string }) {
  const text = formatEval(pos);
  const lead = evalLeader(pos);
  return (
    <span className={`rv-chip${lead ? ` lead-${lead}` : ''}${text ? '' : ' is-empty'}`} data-testid={testId}>
      {text || '·'}
    </span>
  );
}

export function ReviewScreen({ game, report, progress, analysing, orientation, initialPly, onBack, onPlyChange }: ReviewScreenProps) {
  const total = game.moves.length;
  const clampPly = useCallback((p: number) => Math.max(-1, Math.min(total - 1, p)), [total]);
  const [ply, setPly] = useState(() => clampPly(initialPly));
  const [mode, setMode] = useState<Mode>({ kind: 'game' });
  const [muted, setMutedState] = useState(isMuted);
  const [deeperFen, setDeeperFen] = useState<string | null>(null);
  const exploreCache = useRef<EvalCache>(new Map()).current;
  const deepCache = useRef<EvalCache>(new Map()).current;

  // Derived data that changes with the report (memoised; cheap per update).
  const moves = useMemo(() => movesByPly(report, total), [report, total]);
  const labels = useMemo(() => moves.map((m) => m?.label), [moves]);
  const sans = useMemo(() => game.moves.map((m) => m.san), [game]);
  const series = useMemo(() => winSeries(game, report), [game, report]);
  const marks = useMemo(() => moves.flatMap((m) => (m && GRAPH_MARK_LABELS.has(m.label) ? [{ ply: m.ply, label: m.label }] : [])), [moves]);
  const rating = useMemo(() => displayRating(game), [game]);
  const clocks = useMemo(() => hasClocks(game), [game]);

  useEffect(() => {
    for (const c of PIECE_CODES) new Image().src = `/pieces/california/${c}.svg`;
  }, []);

  useEffect(() => {
    onPlyChange?.(ply);
  }, [ply, onPlyChange]);

  const current: MoveAnalysis | undefined = ply >= 0 ? moves[ply] : undefined;
  const played = ply >= 0 ? game.moves[ply] : undefined;

  /* ---------------------------- navigation ---------------------------- */

  const goTo = useCallback(
    (target: number) => {
      const p = clampPly(target);
      setMode({ kind: 'game' });
      setDeeperFen(null);
      if (p === ply) return;
      if (p >= 0) playSound(p === ply + 1 ? soundForSan(game.moves[p]?.san ?? '') : 'move');
      setPly(p);
    },
    [clampPly, game, ply],
  );

  // On phones the panel scrolls: after a jump from the list or graph, bring the explanation back into view.
  const panelRef = useRef<HTMLDivElement>(null);
  const revealCard = useCallback(() => {
    const el = panelRef.current;
    if (el && el.scrollTop > 0) el.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  const jumpFromPanel = useCallback(
    (target: number) => {
      goTo(target);
      revealCard();
    },
    [goTo, revealCard],
  );
  useEffect(() => {
    if (mode.kind !== 'game') revealCard();
  }, [mode.kind, revealCard]);

  const keyTarget = useMemo(() => nextKeyMoment(moves, ply), [moves, ply]);

  const stepExplore = useCallback(
    (delta: number | 'start' | 'end') => {
      if (mode.kind !== 'explore') return;
      const target = delta === 'start' ? -1 : delta === 'end' ? mode.line.length - 1 : Math.max(-1, Math.min(mode.line.length - 1, mode.cursor + delta));
      if (target === mode.cursor) return;
      const mv = mode.line[target];
      playSound(target > mode.cursor && mv ? soundForSan(mv.san) : 'move');
      setDeeperFen(null);
      setMode({ ...mode, cursor: target });
    },
    [mode],
  );

  const backToGame = useCallback(() => {
    setDeeperFen(null);
    if (mode.kind === 'retry') setPly(mode.ply);
    if (mode.kind === 'explore') setPly(mode.basePly);
    setMode({ kind: 'game' });
  }, [mode]);

  const prev = useCallback(() => (mode.kind === 'explore' ? stepExplore(-1) : goTo(ply - 1)), [mode.kind, stepExplore, goTo, ply]);
  const next = useCallback(() => (mode.kind === 'explore' ? stepExplore(1) : goTo(ply + 1)), [mode.kind, stepExplore, goTo, ply]);

  // Keyboard: ←/→, Home/End, Escape.
  const keys = useRef({ prev, next, goTo, stepExplore, backToGame, mode, total });
  keys.current = { prev, next, goTo, stepExplore, backToGame, mode, total };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const k = keys.current;
      if (k.mode.kind === 'retry') {
        if (e.key === 'Escape') k.backToGame();
        return;
      }
      if (e.key === 'ArrowLeft') k.prev();
      else if (e.key === 'ArrowRight') k.next();
      else if (e.key === 'Home') k.mode.kind === 'explore' ? k.stepExplore('start') : k.goTo(-1);
      else if (e.key === 'End') k.mode.kind === 'explore' ? k.stepExplore('end') : k.goTo(k.total - 1);
      else if (e.key === 'Escape' && k.mode.kind === 'explore') k.backToGame();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ------------------------------ board -------------------------------- */

  const retryPly = mode.kind === 'retry' ? mode.ply : -1;
  const retryMove = retryPly >= 0 ? moves[retryPly] : undefined;

  let boardFen: string;
  let lastMove: { from: string; to: string } | null = null;
  let badge: { square: string; label: Label } | null = null;
  let arrowUci: string | null = null;
  let tone: 'normal' | 'wrong' | 'right' = 'normal';
  const gameLastMove = (p: number) => {
    const m = game.moves[p];
    return m ? { from: m.uci.slice(0, 2), to: m.uci.slice(2, 4) } : null;
  };

  const exploreFen = mode.kind === 'explore' ? (mode.cursor >= 0 ? mode.line[mode.cursor]!.fen : game.fens[mode.basePly + 1]!) : null;
  const exploreEval = useEngineEval(exploreFen, BUDGET.explore, exploreCache);
  // The position before the shown move, so the move can be labelled like a game move.
  const exploreBeforeFen =
    mode.kind === 'explore' && mode.cursor >= 0 ? (mode.cursor === 0 ? game.fens[mode.basePly + 1]! : mode.line[mode.cursor - 1]!.fen) : null;
  const exploreBeforeEval = useEngineEval(exploreBeforeFen, BUDGET.explore, exploreCache);
  const [bookReady, setBookReady] = useState(bookLoaded);
  useEffect(() => {
    if (mode.kind !== 'explore' || bookReady) return;
    let live = true;
    loadBook().then(() => live && setBookReady(true), () => {});
    return () => {
      live = false;
    };
  }, [mode.kind, bookReady]);
  const bookFlags = useMemo(() => (bookReady ? bookPrefix(game) : null), [game, bookReady]);
  const lineLabels =
    mode.kind === 'explore'
      ? labelLine(
          mode.line.slice(0, mode.cursor + 1),
          {
            startFen: game.fens[mode.basePly + 1]!,
            firstPly: mode.basePly + 1,
            rating: { white: ratingOf(game, 'white'), black: ratingOf(game, 'black') },
            ...(mode.basePly >= 0 ? { prevMove: game.moves[mode.basePly]! } : {}),
            ...(mode.basePly >= 0 && moves[mode.basePly] ? { prevLoss: moves[mode.basePly]!.expectedLoss } : {}),
            allBookSoFar: bookFlags?.[mode.basePly + 1] ?? false,
          },
          (fen) => cachedEval(exploreCache, fen, BUDGET.explore),
        )
      : [];
  const exploreLabel: Label | undefined = mode.kind === 'explore' && mode.cursor >= 0 ? lineLabels[mode.cursor] : undefined;

  if (mode.kind === 'retry') {
    boardFen = mode.attempt ? mode.attempt.fen : game.fens[mode.ply]!;
    lastMove = mode.attempt ? { from: mode.attempt.from, to: mode.attempt.to } : gameLastMove(mode.ply - 1);
    if (mode.attempt && mode.verdict === 'wrong') tone = 'wrong';
    if (mode.attempt && mode.verdict === 'correct') {
      tone = 'right';
      badge = { square: mode.attempt.to, label: mode.nearBest ? 'excellent' : 'best' };
    }
    if (mode.showBest && retryMove) arrowUci = retryMove.bestUci;
  } else if (mode.kind === 'explore') {
    boardFen = exploreFen!;
    const mv = mode.cursor >= 0 ? mode.line[mode.cursor] : undefined;
    lastMove = mv ? { from: mv.from, to: mv.to } : gameLastMove(mode.basePly);
    if (mv && exploreLabel) badge = { square: mv.to, label: exploreLabel };
    if (exploreEval.status === 'done') arrowUci = exploreEval.eval.lines[0]?.pv[0] ?? null;
  } else {
    boardFen = game.fens[ply + 1]!;
    lastMove = ply >= 0 ? gameLastMove(ply) : null;
    if (current) {
      badge = { square: current.uci.slice(2, 4), label: current.label };
      if (!GOOD_AS_BEST.has(current.label) && current.bestUci && current.bestUci !== current.uci) arrowUci = current.bestUci;
    }
  }
  const lastFrom = lastMove?.from ?? null;
  const lastTo = lastMove?.to ?? null;
  const lastMoveMemo = useMemo(() => (lastFrom && lastTo ? { from: lastFrom, to: lastTo } : null), [lastFrom, lastTo]);
  const badgeSquare = badge?.square ?? null;
  const badgeLabel = badge?.label ?? null;
  const badgeMemo = useMemo(() => (badgeSquare && badgeLabel ? { square: badgeSquare, label: badgeLabel } : null), [badgeSquare, badgeLabel]);
  const interactive = mode.kind === 'retry' ? !mode.attempt : !isOver(boardFen);

  const onBoardMove = useCallback(
    (m: BoardMove) => {
      if (mode.kind === 'retry') {
        if (mode.attempt) return;
        const mv = applyUci(game.fens[mode.ply]!, m);
        if (!mv) return;
        playSound(soundForSan(mv.san));
        const best = moves[mode.ply];
        const correct = !!best && mv.uci === best.bestUci;
        setMode({ ...mode, attempt: mv, verdict: correct ? 'correct' : 'checking', nearBest: false });
        return;
      }
      const baseFen = mode.kind === 'explore' ? boardFen : game.fens[ply + 1]!;
      const mv = applyUci(baseFen, m);
      if (!mv) return;
      setDeeperFen(null);
      if (mode.kind === 'game') {
        // Playing the game's own next move simply steps forward.
        const gm = game.moves[ply + 1];
        if (gm && gm.uci === mv.uci) {
          goTo(ply + 1);
          return;
        }
        playSound(soundForSan(mv.san));
        setMode({ kind: 'explore', basePly: ply, line: [mv], cursor: 0 });
        return;
      }
      playSound(soundForSan(mv.san));
      setMode({ ...mode, line: [...mode.line.slice(0, mode.cursor + 1), mv], cursor: mode.cursor + 1 });
    },
    [mode, game, moves, boardFen, ply, goTo],
  );

  // Retry: judge a move that is not the engine's first choice.
  useEffect(() => {
    if (mode.kind !== 'retry' || !mode.attempt || mode.verdict !== 'checking') return;
    const m = moves[mode.ply];
    if (!m) return;
    const attempt = mode.attempt;
    const ac = new AbortController();
    analysePosition(attempt.fen, BUDGET.explore, ac.signal)
      .then((after) => {
        if (ac.signal.aborted) return;
        const loss = m.expectedBefore - expectedForMover(after, m.color, ratingOf(game, m.color));
        const ok = loss <= 0.02;
        setMode((cur) => (cur.kind === 'retry' && cur.attempt === attempt ? { ...cur, verdict: ok ? 'correct' : 'wrong', nearBest: ok } : cur));
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted || isAbortError(e)) return;
        setMode((cur) => (cur.kind === 'retry' && cur.attempt === attempt ? { ...cur, verdict: 'wrong', nearBest: false } : cur));
      });
    return () => ac.abort();
  }, [mode, moves, game]);

  const startRetry = useCallback(() => {
    if (ply < 0) return;
    setDeeperFen(null);
    setMode({ kind: 'retry', ply, attempt: null, verdict: null, nearBest: false, showBest: false });
  }, [ply]);

  /* --------------------------- go deeper ------------------------------- */

  const deepKey = `${BUDGET.deep}|${boardFen}`;
  const deepEval = useEngineEval(deeperFen === boardFen ? boardFen : null, BUDGET.deep, deepCache);
  const deepDone = deepCache.get(deepKey) ?? (deepEval.status === 'done' ? deepEval.eval : undefined);
  const deepLoading = !deepDone && deeperFen === boardFen && deepEval.status === 'loading';
  const deepFailed = !deepDone && deeperFen === boardFen && deepEval.status === 'failed';

  /* ------------------------------ panel -------------------------------- */

  const evalPos: PositionEval | undefined = mode.kind === 'explore' ? (exploreEval.status === 'done' ? exploreEval.eval : undefined) : report?.positions[ply + 1];
  const barPos = mode.kind === 'retry' ? report?.positions[mode.ply] : (deepDone ?? evalPos);
  const lastBar = useRef<{ pct: number | null; text: string }>({ pct: 50, text: '0.0' });
  if (barPos) lastBar.current = { pct: whiteWinPercent(barPos, rating), text: formatEval(barPos) };
  const barPct = lastBar.current.pct;
  const barText = lastBar.current.text;

  const explanation = useMemo(() => (current && report ? explainMove(game, report, current.ply) : null), [game, report, current]);

  const toMoveColor: Color = boardFen.split(' ')[1] === 'b' ? 'black' : 'white';
  const clockPly = mode.kind === 'retry' ? mode.ply - 1 : mode.kind === 'explore' ? mode.basePly : ply;
  const winner: Color | null = game.result === '1-0' ? 'white' : game.result === '0-1' ? 'black' : null;
  const top: Color = orientation === 'white' ? 'black' : 'white';
  const bottom: Color = orientation;

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    setMutedState(m);
    if (!m) playSound('move');
  };

  const deeperBlock =
    mode.kind !== 'retry' && (deepDone || deepLoading || deepFailed) ? (
      <div className="rv-deeper" data-testid="deeper-result" data-state={deepDone ? 'done' : deepLoading ? 'loading' : 'failed'}>
        {deepDone ? (
          <>
            <span className="rv-deeper-title">Deeper look</span>
            <EvalChip pos={deepDone} testId="deeper-eval" />
            <span className="rv-line">{deepDone.lines[0] ? numberedLine(boardFen, pvToSan(boardFen, deepDone.lines[0].pv, 6)) : 'Game over.'}</span>
          </>
        ) : deepLoading ? (
          <>
            <Spinner />
            <span className="rv-deeper-title">Thinking…</span>
          </>
        ) : (
          <span className="rv-muted">Couldn’t check. Try again.</span>
        )}
      </div>
    ) : null;

  const canDeeper = mode.kind !== 'retry' && !isOver(boardFen) && !deepDone && !deepLoading;
  const deeperButton = mode.kind !== 'retry' && !isOver(boardFen) && !deepDone && (
    <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={() => setDeeperFen(boardFen)} disabled={!canDeeper} data-testid="go-deeper">
      {deepLoading ? <Spinner /> : <DeeperIcon />}
      Go deeper
    </button>
  );

  let card: React.ReactNode;
  if (mode.kind === 'retry') {
    const m = retryMove;
    const a = mode.attempt;
    card = (
      <section className="rv-card is-retry" data-testid="retry-card" data-verdict={mode.verdict ?? ''}>
        <div className="rv-card-head">
          <RetryIcon size={22} />
          <h2 className="rv-title">Find a better move</h2>
          {mode.verdict === 'checking' && <Spinner />}
        </div>
        <p className="rv-text" data-testid="retry-text">
          {!a
            ? `Instead of ${m?.san ?? 'this move'}?`
            : mode.verdict === 'correct'
              ? mode.nearBest
                ? `Correct! ${a.san} is nearly as good as ${m?.bestSan ?? 'the best'}.`
                : `Correct! ${a.san} is the best move.`
              : mode.verdict === 'wrong'
                ? mode.showBest && m
                  ? `Not quite. Best was ${m.bestSan}.`
                  : `Not quite. Try again.`
                : `Checking ${a.san}…`}
        </p>
        <div className="rv-actions">
          {a && mode.verdict === 'wrong' && (
            <button type="button" className="kz-btn kz-btn-quiet rv-action" data-testid="retry-again" onClick={() => setMode({ ...mode, attempt: null, verdict: null })}>
              <RetryIcon />
              Try again
            </button>
          )}
          {a && mode.verdict === 'wrong' && !mode.showBest && (
            <button type="button" className="kz-btn kz-btn-quiet rv-action" data-testid="show-best" onClick={() => setMode({ ...mode, attempt: null, verdict: null, showBest: true })}>
              <BulbIcon />
              Show best
            </button>
          )}
          <button type="button" className="kz-btn kz-btn-primary rv-action" data-testid="back-to-game" onClick={backToGame}>
            Back to game
          </button>
        </div>
      </section>
    );
  } else if (mode.kind === 'explore') {
    const base = mode.basePly;
    const baseFen = game.fens[base + 1]!;
    const lineText = numberedLine(baseFen, mode.line.slice(0, mode.cursor + 1).map((m) => m.san));
    const best = exploreEval.status === 'done' ? exploreEval.eval.lines[0] : undefined;
    const shown = mode.cursor >= 0 ? mode.line[mode.cursor] : undefined;
    const shownFenBefore = mode.cursor > 0 ? mode.line[mode.cursor - 1]!.fen : baseFen;
    card = (
      <section className="rv-card is-explore" data-testid="explore-card" data-label={exploreLabel ?? ''}>
        <div className="rv-card-head">
          {shown ? (
            <>
              <span className="rv-card-icon">{exploreLabel ? <LabelIcon label={exploreLabel} size={28} /> : <span className="rv-icon-ph" />}</span>
              <h2 className="rv-title" data-testid="explore-label">
                <span className="rv-title-move">
                  {moveNumber(shownFenBefore)} {shown.san}
                </span>{' '}
                {exploreLabel ? (
                  <span className="rv-title-label" style={{ color: `var(--l-${exploreLabel})` }}>
                    {PHRASE[exploreLabel]}
                  </span>
                ) : null}
              </h2>
            </>
          ) : (
            <h2 className="rv-title">Your line</h2>
          )}
          {exploreEval.status === 'loading' || (shown && !exploreLabel && exploreBeforeEval.status === 'loading') ? <Spinner /> : null}
          <EvalChip pos={exploreEval.status === 'done' ? exploreEval.eval : undefined} testId="explore-eval" />
        </div>
        <p className="rv-text">
          <span className="rv-muted">{base >= 0 ? `After ${moveNumber(game.moves[base]!.fenBefore)} ${game.moves[base]!.san}:` : 'From the start:'}</span> {lineText || '…'}
        </p>
        <p className="rv-line" data-testid="explore-line">
          {exploreEval.status === 'done'
            ? best
              ? `Best: ${numberedLine(boardFen, pvToSan(boardFen, best.pv, 6))}`
              : 'Game over.'
            : exploreEval.status === 'failed'
              ? 'Couldn’t check.'
              : 'Evaluating…'}
        </p>
        {deeperBlock}
        <div className="rv-actions">
          {deeperButton}
          <button type="button" className="kz-btn kz-btn-primary rv-action" data-testid="back-to-game" onClick={backToGame}>
            Back to game
          </button>
        </div>
      </section>
    );
  } else if (ply < 0) {
    card = (
      <section className="rv-card" data-testid="move-card">
        <div className="rv-card-head">
          <h2 className="rv-title">Starting position</h2>
          <EvalChip pos={report?.positions[0]} testId="move-eval" />
        </div>
        <p className="rv-text" data-testid="explanation">
          Use the arrows.
        </p>
        {deeperBlock}
        <div className="rv-actions">{deeperButton}</div>
      </section>
    );
  } else {
    const label = current?.label;
    card = (
      <section className="rv-card" data-testid="move-card" data-label={label ?? ''}>
        <div className="rv-card-head">
          <span className="rv-card-icon">{label ? <LabelIcon label={label} size={28} /> : <span className="rv-icon-ph" />}</span>
          <h2 className="rv-title">
            <span className="rv-title-move">
              {moveNumber(played!.fenBefore)} {played!.san}
            </span>{' '}
            {label ? (
              <span className="rv-title-label" style={{ color: `var(--l-${label})` }}>
                {PHRASE[label]}
              </span>
            ) : null}
          </h2>
          <EvalChip pos={report?.positions[ply + 1]} testId="move-eval" />
        </div>
        {explanation ? (
          <>
            <p className="rv-text" data-testid="explanation">
              {explanation.text}
            </p>
            {explanation.line && explanation.line.length > 0 && <p className="rv-line">{explanation.line.join(' ')}</p>}
          </>
        ) : (
          <p className="rv-text rv-muted" data-testid="explanation-pending">
            Analysing…
          </p>
        )}
        {current?.openingName && <p className="rv-line">{current.openingName}</p>}
        {deeperBlock}
        <div className="rv-actions">
          {current && RETRY_LABELS.has(current.label) && (
            <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={startRetry} data-testid="retry">
              <RetryIcon />
              Retry
            </button>
          )}
          {deeperButton}
        </div>
      </section>
    );
  }

  const navDisabled = mode.kind === 'retry';
  const atStart = mode.kind === 'explore' ? mode.cursor < 0 : ply <= -1;
  const atEnd = mode.kind === 'explore' ? mode.cursor >= mode.line.length - 1 : ply >= total - 1;

  return (
    <div
      className="rv"
      data-testid="review"
      data-ply={ply}
      data-orientation={orientation}
      data-mode={mode.kind}
      data-label={mode.kind === 'game' ? (current?.label ?? '') : ''}
      data-best-uci={mode.kind === 'retry' ? (retryMove?.bestUci ?? '') : (current?.bestUci ?? '')}
      data-complete={report?.complete ? 'true' : 'false'}
    >
      <header className="rv-header">
        <div className="rv-header-row">
          <button type="button" className="kz-icon-btn rv-back" onClick={onBack} aria-label="Back to the summary" data-testid="review-back">
            <BackIcon />
          </button>
          <h1 className="rv-heading">Review</h1>
          <button type="button" className="kz-icon-btn" onClick={toggleMute} aria-label={muted ? 'Turn sounds on' : 'Turn sounds off'} aria-pressed={muted} data-testid="mute">
            <SoundIcon muted={muted} />
          </button>
        </div>
        <div className={`kz-progress${analysing ? ' is-busy' : ''}`} aria-hidden={!analysing} data-testid="review-progress">
          <span style={{ transform: `scaleX(${analysing ? Math.max(0.02, progress) : 1})` }} />
        </div>
      </header>

      <div className="rv-stage">
        <PlayerStrip
          side={top}
          name={game[top].username}
          rating={game[top].rating}
          clock={clocks ? clockAt(game, top, clockPly) : undefined}
          toMove={toMoveColor === top}
          winner={winner === top}
        />
        <div className="rv-board-row">
          <EvalBar whitePct={barPct} text={barText} orientation={orientation} />
          <ReviewBoard fen={boardFen} orientation={orientation} lastMove={lastMoveMemo} badge={badgeMemo} arrowUci={arrowUci} tone={tone} interactive={interactive} onMove={onBoardMove} />
        </div>
        <PlayerStrip
          side={bottom}
          name={game[bottom].username}
          rating={game[bottom].rating}
          clock={clocks ? clockAt(game, bottom, clockPly) : undefined}
          toMove={toMoveColor === bottom}
          winner={winner === bottom}
        />
      </div>

      <div className="rv-side">
        <div className="rv-panel" ref={panelRef}>
          {card}
          <EvalGraph series={series} marks={marks} ply={mode.kind === 'game' ? ply : mode.kind === 'retry' ? mode.ply : mode.basePly} onJump={goTo} />
          <MoveList sans={sans} labels={labels} ply={mode.kind === 'game' ? ply : -2} onJump={jumpFromPanel} />
        </div>
        <nav className="rv-nav" aria-label="Move navigation">
          <button type="button" className="rv-nav-btn" onClick={prev} disabled={navDisabled || atStart} aria-label="Previous move" data-testid="prev">
            <PrevIcon />
          </button>
          <button
            type="button"
            className="rv-nav-btn rv-nav-key"
            onClick={() => keyTarget !== null && goTo(keyTarget)}
            disabled={keyTarget === null}
            data-testid="next-key"
            aria-label="Next key moment"
          >
            <KeyMomentIcon />
            <span>Key moment</span>
          </button>
          <button type="button" className="rv-nav-btn" onClick={next} disabled={navDisabled || atEnd} aria-label="Next move" data-testid="next">
            <NextIcon />
          </button>
        </nav>
      </div>
    </div>
  );
}
