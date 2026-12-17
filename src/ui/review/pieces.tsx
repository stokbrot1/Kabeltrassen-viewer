import type { PieceRenderObject } from 'react-chessboard';

/** The "california" set (Jerry S., CC BY-NC-SA 4.0), see licenses/pieces-california.md. */
const CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const;

export const PIECES: PieceRenderObject = Object.fromEntries(
  CODES.map((code) => [
    code,
    (props?: { svgStyle?: React.CSSProperties }) => (
      <img
        src={`/pieces/california/${code}.svg`}
        alt=""
        draggable={false}
        className="rv-piece"
        style={{ width: '100%', height: '100%', display: 'block', ...props?.svgStyle }}
      />
    ),
  ]),
);
