import { Chess, type Square } from 'chess.js';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard, type Arrow, type ChessboardOptions, type PieceDropHandlerArgs, type PieceHandlerArgs, type SquareHandlerArgs } from 'react-chessboard';
import type { Color, Label } from '../../shared/types';
import { LabelIcon } from '../icons/LabelIcon';
import { PIECES } from './pieces';

export interface BoardMove {
  from: string;
  to: string;
  promotion?: string;
}

export interface ReviewBoardProps {
  fen: string;
  orientation: Color;
  lastMove: { from: string; to: string } | null;
  badge: { square: string; label: Label } | null;
  /** Best-move arrow, as UCI (e.g. "g1f3"); null for none. */
  arrowUci: string | null;
  /** Tint of the last-move squares: normal, or a "wrong try" tint. */
  tone?: 'normal' | 'wrong' | 'right';
  /** Whether the side to move may move pieces (drag or tap-tap). */
  interactive: boolean;
  /** Called with a legal move; the parent changes `fen`. */
  onMove(move: BoardMove): void;
}

const LIGHT: React.CSSProperties = { backgroundColor: 'var(--sq-light)' };
const DARK: React.CSSProperties = { backgroundColor: 'var(--sq-dark)' };
const BOARD_STYLE: React.CSSProperties = { borderRadius: 4, overflow: 'hidden', width: '100%', height: '100%', display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', position: 'relative' };
const NOTATION_LIGHT: React.CSSProperties = { color: 'var(--sq-dark-ink)', fontWeight: 700 };
const NOTATION_DARK: React.CSSProperties = { color: 'var(--sq-light-ink)', fontWeight: 700 };
const ALPHA: React.CSSProperties = { position: 'absolute', zIndex: 3, pointerEvents: 'none', bottom: 1, right: 3, fontSize: 'clamp(8px, 2.4vw, 12px)', userSelect: 'none' };
const NUMERIC: React.CSSProperties = { position: 'absolute', zIndex: 3, pointerEvents: 'none', top: 2, left: 3, fontSize: 'clamp(8px, 2.4vw, 12px)', userSelect: 'none' };
const DROP: React.CSSProperties = { boxShadow: 'inset 0 0 0 3px var(--sq-drop)' };
const GHOST: React.CSSProperties = { opacity: 0.35 };
const ARROW_OPTIONS = {
  colors: { default: '#f7a23b', shift: '#f7a23b', ctrl: '#f7a23b', alt: '#f7a23b', meta: '#f7a23b' },
  color: '#f7a23b',
  secondaryColor: '#f7a23b',
  tertiaryColor: '#f7a23b',
  arrowLengthReducerDenominator: 6,
  sameTargetArrowLengthReducerDenominator: 4,
  arrowWidthDenominator: 6,
  activeArrowWidthMultiplier: 0.9,
  opacity: 0.85,
  activeOpacity: 0.6,
  arrowStartOffset: 0.15,
};
const ARROW_COLOR = '#f7a23b';

function legalMoves(fen: string, from: string): { to: string; capture: boolean }[] {
  try {
    return new Chess(fen).moves({ square: from as Square, verbose: true }).map((m) => ({ to: m.to, capture: !!m.captured }));
  } catch {
    return [];
  }
}

function legalTargets(fen: string, from: string): string[] {
  return legalMoves(fen, from).map((m) => m.to);
}

function toMove(fen: string): 'w' | 'b' {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

function isPromotion(fen: string, from: string, to: string): boolean {
  try {
    const p = new Chess(fen).get(from as Square);
    return !!p && p.type === 'p' && (to[1] === '8' || to[1] === '1');
  } catch {
    return false;
  }
}

/** The board. Memoised: it re-renders only when what it shows changes, never on report updates. */
/** The badge sits over the square's top-right corner, but stays on the board at its top and right edges. */
function badgeClass(square: string, orientation: 'white' | 'black'): string {
  const right = orientation === 'white' ? square[0] === 'h' : square[0] === 'a';
  const top = orientation === 'white' ? square[1] === '8' : square[1] === '1';
  return `rv-badge${right ? ' at-right' : ''}${top ? ' at-top' : ''}`;
}

export const ReviewBoard = memo(function ReviewBoard({ fen, orientation, lastMove, badge, arrowUci, tone = 'normal', interactive, onMove }: ReviewBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);
  // A new position clears any selection.
  const [prevFen, setPrevFen] = useState(fen);
  if (prevFen !== fen) {
    setPrevFen(fen);
    setSelected(null);
  }

  // react-chessboard loses a drag whose start and end come before it re-renders (a finger that
  // moves a few pixels while tapping): its piece stays half transparent and every later tap is
  // ignored. A drag that ended without a drop or a cancel is cleared by mounting the board again.
  const dragging = useRef(false);
  const [boardKey, setBoardKey] = useState(0);
  useEffect(() => {
    let timer = 0;
    const end = () => {
      if (!dragging.current) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!dragging.current) return;
        dragging.current = false;
        setBoardKey((k) => k + 1);
      }, 30);
    };
    const names = ['touchend', 'touchcancel', 'mouseup', 'pointerup', 'pointercancel'] as const;
    for (const n of names) window.addEventListener(n, end);
    return () => {
      window.clearTimeout(timer);
      for (const n of names) window.removeEventListener(n, end);
    };
  }, []);
  // Targets are not shown while dragging: a re-render at drag start brings back the lost drag above.
  const onPieceDrag = useCallback(() => {
    dragging.current = true;
  }, []);
  const onPieceDragCancel = useCallback(() => {
    dragging.current = false;
  }, []);

  const moves = useMemo(() => (selected ? legalMoves(fen, selected) : []), [fen, selected]);
  const targets = useMemo(() => moves.map((m) => m.to), [moves]);

  const tryMove = useCallback(
    (from: string, to: string): boolean => {
      if (!legalTargets(fen, from).includes(to)) return false;
      onMoveRef.current({ from, to, ...(isPromotion(fen, from, to) ? { promotion: 'q' } : {}) });
      return true;
    },
    [fen],
  );

  const canDragPiece = useCallback(({ piece }: PieceHandlerArgs) => interactive && piece.pieceType[0] === toMove(fen), [interactive, fen]);

  const onPieceDrop = useCallback(
    ({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean => {
      dragging.current = false;
      setSelected(null);
      if (!interactive || !targetSquare || sourceSquare === targetSquare) return false;
      return tryMove(sourceSquare, targetSquare);
    },
    [interactive, tryMove],
  );

  const onSquareClick = useCallback(
    ({ piece, square }: SquareHandlerArgs) => {
      if (!interactive) return;
      if (selected && selected !== square && targets.includes(square)) {
        setSelected(null);
        tryMove(selected, square);
        return;
      }
      if (piece && piece.pieceType[0] === toMove(fen) && square !== selected) setSelected(square);
      else setSelected(null);
    },
    [interactive, selected, targets, tryMove, fen],
  );

  const squareRenderer = useCallback(
    ({ square, children }: SquareHandlerArgs & { children?: React.ReactNode }) => {
      const isLast = !!lastMove && (lastMove.from === square || lastMove.to === square);
      const cls = ['rv-sq'];
      if (isLast) cls.push(`is-last tone-${tone}`);
      // Like a review board: the move's squares take the colour of its label.
      if (isLast && tone === 'normal' && badge && badge.square === lastMove.to) cls.push(`lab-${badge.label}`);
      if (square === selected) cls.push('is-selected');
      const target = moves.find((m) => m.to === square);
      return (
        <div className={cls.join(' ')} data-sq={square}>
          {children}
          {target && <span className={target.capture ? 'rv-ring' : 'rv-dot'} aria-hidden="true" />}
          {badge && badge.square === square && (
            <span className={badgeClass(square, orientation)} data-testid="board-badge" data-label={badge.label}>
              <LabelIcon label={badge.label} size={24} />
            </span>
          )}
        </div>
      );
    },
    [lastMove, tone, selected, moves, badge, orientation],
  );

  const arrows = useMemo<Arrow[]>(() => (arrowUci ? [{ startSquare: arrowUci.slice(0, 2), endSquare: arrowUci.slice(2, 4), color: ARROW_COLOR }] : []), [arrowUci]);

  const options = useMemo<ChessboardOptions>(
    () => ({
      id: 'review',
      position: fen,
      boardOrientation: orientation,
      pieces: PIECES,
      boardStyle: BOARD_STYLE,
      lightSquareStyle: LIGHT,
      darkSquareStyle: DARK,
      lightSquareNotationStyle: NOTATION_LIGHT,
      darkSquareNotationStyle: NOTATION_DARK,
      alphaNotationStyle: ALPHA,
      numericNotationStyle: NUMERIC,
      dropSquareStyle: DROP,
      draggingPieceGhostStyle: GHOST,
      animationDurationInMs: 170,
      allowDragging: interactive,
      allowDragOffBoard: false,
      dragActivationDistance: 4,
      allowDrawingArrows: false,
      arrows,
      arrowOptions: ARROW_OPTIONS,
      clearArrowsOnPositionChange: false,
      canDragPiece,
      onPieceDrag,
      onPieceDragCancel,
      onPieceDrop,
      onSquareClick,
      squareRenderer,
    }),
    [fen, orientation, interactive, arrows, canDragPiece, onPieceDrag, onPieceDragCancel, onPieceDrop, onSquareClick, squareRenderer],
  );

  // The drag library makes every piece a Tab stop. Moves are stepped with the move list and the
  // arrow keys, so the board's pieces are taken out of the Tab order.
  const boardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const untab = () => el.querySelectorAll('[tabindex="0"]').forEach((n) => n.setAttribute('tabindex', '-1'));
    untab();
    const obs = new MutationObserver(untab);
    obs.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['tabindex'] });
    return () => obs.disconnect();
  }, []);

  return (
    <div className="rv-board" data-testid="board" data-fen={fen} ref={boardRef}>
      <Chessboard key={boardKey} options={options} />
    </div>
  );
});
