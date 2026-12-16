/**
 * Reference game with chess.com's real review result.
 * First calibration case and the shared fixture for all stages.
 * Never hardcode anything in app code for this game.
 */
import type { Color } from '../types';

export const REFERENCE_PGN = `[Event "stokbrot vs. fahadkhan1059"]
[Site "Chess.com"]
[Date "2026-12-05"]
[White "stokbrot"]
[Black "fahadkhan1059"]
[Result "1-0"]
[WhiteElo "707"]
[BlackElo "668"]
[TimeControl "600"]
[Termination "stokbrot won by checkmate"]

1. d4 d5 2. Bf4 Nc6 3. Nf3 Nf6 4. Nc3 Bg4 5. e3 e6 6. Be2 Bb4 7. O-O O-O 8. Nb5
Rc8 9. c3 Bd6 10. c4 Bxf4 11. exf4 Ne4 12. h3 Bxf3 13. Bxf3 dxc4 14. Bxe4 a6 15.
Nc3 Nxd4 16. Bxb7 Rb8 17. Bxa6 Rxb2 18. Bxc4 Qa8 19. Qxd4 Rd8 20. Nd5 exd5 21.
Qxb2 dxc4 22. Rad1 Re8 23. Rd7 c5 24. Qb5 c3 25. Ra7 Qxa7 26. Qxe8# 1-0
`;

/** Rows chess.com showed. Rows not listed (Excellent, Good, Inaccuracy, Book, Forced) were not expanded. */
export interface ChessComSideResult {
  accuracy: number;
  brilliant: number;
  great: number;
  best: number;
  mistake: number;
  miss: number;
  blunder: number;
  gameRating: number;
  /** Moves in rows that were not expanded. */
  unexpandedMoves: number;
  rating: number;
}

export const REFERENCE_CHESSCOM: Record<Color, ChessComSideResult> = {
  white: { accuracy: 91.6, brilliant: 1, great: 2, best: 10, mistake: 1, miss: 0, blunder: 0, gameRating: 1450, unexpandedMoves: 12, rating: 707 },
  black: { accuracy: 80.6, brilliant: 0, great: 0, best: 8, mistake: 3, miss: 0, blunder: 1, gameRating: 1250, unexpandedMoves: 13, rating: 668 },
};

/** Basic facts about the reference game, for tests. */
export const REFERENCE_FACTS = {
  plies: 51,
  whiteMoves: 26,
  blackMoves: 25,
  result: '1-0',
  finalSan: 'Qxe8#',
} as const;
