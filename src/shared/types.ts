/**
 * Shared types for the whole app. Every stage and every subagent builds
 * against these. Change them only in the lead session, never inside a
 * subagent's scope.
 */

export type Color = 'white' | 'black';

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

/**
 * An engine score. `cp` is centipawns, `mate` is moves to mate
 * (positive: the perspective side mates; negative: it gets mated).
 * Raw UCI scores are from the side to move. Everything stored in the app
 * uses {@link WhiteScore}, which is always from White's perspective.
 */
export type Score = { kind: 'cp'; value: number } | { kind: 'mate'; value: number };

/** A score from White's perspective. Same shape, different meaning. */
export type WhiteScore = Score & { readonly __perspective?: 'white' };

/** One principal variation from a MultiPV search, already converted to White's perspective. */
export interface EngineLine {
  /** 1-based MultiPV index. 1 is the engine's first choice. */
  rank: number;
  score: WhiteScore;
  /** Moves in UCI notation, e.g. ["e2e4", "e7e5"]. */
  pv: string[];
  depth: number;
}

/** Result of evaluating one position. */
export interface PositionEval {
  fen: string;
  /** Lines sorted by rank. Empty for terminal positions (mate, stalemate). */
  lines: EngineLine[];
  /** Evaluation of the position itself, White's perspective. */
  score: WhiteScore;
  /** Set when the position is over: no engine call needed. */
  terminal?: 'checkmate' | 'stalemate' | 'draw';
  nodes: number;
  depth: number;
  /** 1 = fast pass, 2 = deep pass, 3 = "Go deeper" on demand. */
  pass: 1 | 2 | 3;
}

/* ------------------------------------------------------------------ */
/* Labels and scoring                                                  */
/* ------------------------------------------------------------------ */

/** Move labels, named as chess.com names them. Order = display order on the Summary screen. */
export const LABELS = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
  'forced',
] as const;
export type Label = (typeof LABELS)[number];

/** Rows visible while the Summary is collapsed, in display order. */
export const PRIMARY_LABELS: readonly Label[] = ['brilliant', 'great', 'best', 'mistake', 'miss', 'blunder'];
/** Rows revealed by the expand arrow, in display order. */
export const SECONDARY_LABELS: readonly Label[] = ['excellent', 'good', 'inaccuracy', 'book', 'forced'];

export type LabelCounts = Record<Label, number>;

/** Analysis of one played move (one ply). */
export interface MoveAnalysis {
  /** 0-based ply index. Ply 0 is White's first move. */
  ply: number;
  color: Color;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  /** Expected points (0..1) for the mover before and after the move. */
  expectedBefore: number;
  expectedAfter: number;
  /** expectedBefore - expectedAfter, never negative. */
  expectedLoss: number;
  /** Lichess-style move accuracy 0..100. */
  accuracy: number;
  label: Label;
  /** Engine's best move in the position before, UCI. */
  bestUci: string;
  bestSan: string;
  /** Opening name, only for Book moves. */
  openingName?: string;
  /** Remaining clock after the move in seconds, when the PGN has it. */
  clockSeconds?: number;
  /** One or two plain sentences (stage 3). */
  explanation?: string;
}

export interface PlayerInfo {
  username: string;
  rating?: number;
  avatarUrl?: string;
}

export interface PlayerSummary {
  accuracy: number;
  counts: LabelCounts;
  /** Estimated playing strength in this game, rounded to 50. */
  gameRating: number;
  /** Number of moves this player made. Sum of counts must equal this. */
  moveCount: number;
}

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

/** A game as the app knows it, from any source. */
export interface GameRecord {
  /** Stable id: the chess.com game URL when known, otherwise `pgn:<hash>`. */
  id: string;
  /** chess.com game URL, when known (API games, or shared PGN merged with API data later). */
  url?: string;
  pgn: string;
  white: PlayerInfo;
  black: PlayerInfo;
  result: GameResult;
  /** Unix seconds, when known. */
  endTime?: number;
  /** e.g. "600" or "180+2". */
  timeControl?: string;
  /** Which of my saved accounts played this game (lowercased usernames). */
  myAccounts: string[];
  source: 'api' | 'share' | 'paste' | 'link';
  /** chess.com's own accuracy, when the API provides it (used for calibration). */
  chesscomAccuracy?: { white: number; black: number };
}

/** A finished (or in-progress) review, stored in IndexedDB once finished. */
export interface GameReport {
  gameId: string;
  moves: MoveAnalysis[];
  /** positions[i] is the position before ply i; positions[moves.length] is the final position. */
  positions: PositionEval[];
  white: PlayerSummary;
  black: PlayerSummary;
  /** 0..1 */
  progress: number;
  complete: boolean;
  /** Bump when scoring changes so stale stored reports are recomputed. */
  scoringVersion: number;
}

/* ------------------------------------------------------------------ */
/* Accounts and chess.com API                                          */
/* ------------------------------------------------------------------ */

export interface Account {
  /** Lowercased username, used as the key. */
  id: string;
  /** Username as chess.com spells it. */
  username: string;
  avatarUrl?: string;
  /** A representative rating to show in the account menu. */
  rating?: number;
  addedAt: number;
}

/** The selected account in the account menu: one account id, or all of them. */
export type AccountSelection = { kind: 'all' } | { kind: 'one'; accountId: string };

/** Player object inside a chess.com monthly-games entry. */
export interface ChessComApiPlayer {
  username: string;
  rating: number;
  /** e.g. "win", "checkmated", "timeout", "resigned", "agreed", "stalemate" ... */
  result: string;
  '@id'?: string;
  uuid?: string;
}

/** One entry of https://api.chess.com/pub/player/{u}/games/{YYYY}/{MM}. */
export interface ChessComApiGame {
  url: string;
  pgn?: string;
  time_control: string;
  end_time: number;
  rated?: boolean;
  accuracies?: { white: number; black: number };
  tcn?: string;
  uuid?: string;
  initial_setup?: string;
  fen?: string;
  time_class?: string;
  /** "chess" for standard chess; anything else is a variant. */
  rules: string;
  white: ChessComApiPlayer;
  black: ChessComApiPlayer;
  eco?: string;
}

export interface ChessComMonthlyGames {
  games: ChessComApiGame[];
}

/** https://api.chess.com/pub/player/{u} (only the fields we use). */
export interface ChessComProfile {
  username: string;
  name?: string;
  avatar?: string;
  url?: string;
  player_id?: number;
  status?: string;
}

/** https://api.chess.com/pub/player/{u}/stats (only the fields we use). */
export type ChessComStats = Partial<
  Record<
    'chess_rapid' | 'chess_blitz' | 'chess_bullet' | 'chess_daily',
    { last?: { rating: number; date: number }; best?: { rating: number } }
  >
>;

/** Why an API call failed, in a form the UI can turn into one plain sentence. */
export type ApiErrorKind =
  | 'not-found' // wrong username
  | 'rate-limited' // 429
  | 'blocked' // network error or CORS: the browser got no readable response
  | 'offline'
  | 'server' // 5xx or another unexpected status
  | 'bad-data'; // response was not the JSON we expected

export type ApiResult<T> = { ok: true; data: T; ms: number } | { ok: false; error: ApiErrorKind; status?: number; ms: number };

/* ------------------------------------------------------------------ */
/* Parsed games (stage 2)                                              */
/* ------------------------------------------------------------------ */

/** One move of a parsed game. */
export interface ParsedMove {
  ply: number;
  color: Color;
  san: string;
  /** UCI, e.g. "e2e4", "e7e8q". Castling is king-to-target, e.g. "e1g1". */
  uci: string;
  fenBefore: string;
  fenAfter: string;
  /** Remaining clock after the move in seconds, from `[%clk h:mm:ss]` comments. */
  clockSeconds?: number;
  /** Number of legal moves in fenBefore (1 = forced). */
  legalMoves: number;
}

export interface ParsedGame {
  headers: Record<string, string>;
  white: PlayerInfo;
  black: PlayerInfo;
  result: GameResult;
  startFen: string;
  moves: ParsedMove[];
  /** fens[i] = position before ply i; fens[moves.length] = final position. */
  fens: string[];
  /** How the final position ended, if it is terminal on the board. */
  finalState?: 'checkmate' | 'stalemate' | 'insufficient' | 'threefold' | 'fifty-move';
}

export type ParsePgnResult =
  | { ok: true; game: ParsedGame }
  | { ok: false; reason: 'empty' | 'not-pgn' | 'illegal-move' | 'variant' | 'no-moves'; detail?: string };

/* ------------------------------------------------------------------ */
/* Engine abstraction (stage 2)                                        */
/* ------------------------------------------------------------------ */

export interface SearchRequest {
  fen: string;
  nodes: number;
  multipv: number;
}

/** Anything that can search one position: a browser worker, a Node child, or a test fake. */
export interface AnalysisEngine {
  /** Lines in White's perspective, sorted by rank. Rejects with an AbortError when aborted. */
  search(req: SearchRequest, signal?: AbortSignal): Promise<{ lines: EngineLine[]; depth: number; nodes: number }>;
  dispose(): void;
}
