import type { PieceRenderObject } from 'react-chessboard';

/** The cburnett set (Colin M.L. Burnett, GPLv2+ / CC BY-SA 3.0), see licenses/pieces-cburnett.md. */
const CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const;

export const PIECES: PieceRenderObject = Object.fromEntries(
  CODES.map((code) => [
    code,
    (props?: { svgStyle?: React.CSSProperties }) => (
      <img
        src={`/pieces/cburnett/${code}.svg`}
        alt=""
        draggable={false}
        className="rv-piece"
        style={{ width: '100%', height: '100%', display: 'block', ...props?.svgStyle }}
      />
    ),
  ]),
);
