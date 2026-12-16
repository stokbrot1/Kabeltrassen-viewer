/**
 * PGN parsing for pasted, shared and API games. Standard chess only.
 */
import { Chess } from 'chess.js';
import type { GameResult, ParsedGame, ParsedMove, ParsePgnResult } from '../shared/types';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function parseClock(comment: string | undefined): number | undefined {
  if (!comment) return undefined;
  const m = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/.exec(comment);
  if (!m) return undefined;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** Tidies text pasted from apps: odd line endings, non-breaking spaces, chess.com's "1.d4" etc. */
export function cleanPgnText(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').replace(/ /g, ' ').replace(/^﻿/, '').trim();
}

/** Quick check whether text looks like a PGN (headers or move numbers). */
export function looksLikePgn(text: string): boolean {
  const t = cleanPgnText(text);
  return /^\s*\[\w+\s+"/m.test(t) || /\b1\.\s*[a-hNBRQKO]/.test(t);
}

/** Drops a dangling move number at the end ("… 2." or "… 2...", optionally before a result), as copied from apps mid-game. */
function dropDanglingMoveNumber(text: string): string {
  return text.replace(/\s\d+\.(?:\.\.)?\s*(1-0|0-1|1\/2-1\/2|\*)?\s*$/, (_m, result?: string) => (result ? ` ${result}` : ''));
}

function toResult(r: string | undefined): GameResult {
  return r === '1-0' || r === '0-1' || r === '1/2-1/2' ? r : '*';
}

export function parsePgn(raw: string): ParsePgnResult {
  const text = cleanPgnText(raw);
  if (!text) return { ok: false, reason: 'empty' };
  if (!looksLikePgn(text)) return { ok: false, reason: 'not-pgn' };

  // Checked before parsing too: Chess960 castling ("O-O" into an odd rook) would otherwise read as an illegal move.
  const earlyVariant = /\[Variant\s+"([^"]*)"\]/i.exec(text)?.[1];
  if (earlyVariant && !/^(standard|chess)$/i.test(earlyVariant)) return { ok: false, reason: 'variant', detail: earlyVariant };

  const chess = new Chess();
  try {
    chess.loadPgn(dropDanglingMoveNumber(text));
  } catch (e) {
    return { ok: false, reason: 'illegal-move', detail: e instanceof Error ? e.message : String(e) };
  }
  const headers = Object.fromEntries(Object.entries(chess.getHeaders()).filter(([, v]) => v != null)) as Record<string, string>;
  const variant = headers['Variant'];
  if (variant && !/^(standard|chess)$/i.test(variant)) return { ok: false, reason: 'variant', detail: variant };

  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]));
  const history = chess.history({ verbose: true });
  if (history.length === 0) return { ok: false, reason: 'no-moves' };

  const startFen = headers['FEN'] ?? START_FEN;
  const board = new Chess(startFen);
  const moves: ParsedMove[] = [];
  const fens = [board.fen()];
  history.forEach((h, ply) => {
    const fenBefore = board.fen();
    const legalMoves = board.moves().length;
    board.move(h.san);
    const fenAfter = board.fen();
    const m: ParsedMove = {
      ply,
      color: h.color === 'w' ? 'white' : 'black',
      san: h.san,
      uci: h.from + h.to + (h.promotion ?? ''),
      fenBefore,
      fenAfter,
      legalMoves,
    };
    const clk = parseClock(comments.get(fenAfter));
    if (clk !== undefined) m.clockSeconds = clk;
    moves.push(m);
    fens.push(fenAfter);
  });

  const game: ParsedGame = {
    headers,
    white: { username: playerName(headers['White'], 'White'), ...(Number(headers['WhiteElo']) > 0 ? { rating: Number(headers['WhiteElo']) } : {}) },
    black: { username: playerName(headers['Black'], 'Black'), ...(Number(headers['BlackElo']) > 0 ? { rating: Number(headers['BlackElo']) } : {}) },
    result: toResult(headers['Result']),
    startFen,
    moves,
    fens,
  };
  if (board.isCheckmate()) game.finalState = 'checkmate';
  else if (board.isStalemate()) game.finalState = 'stalemate';
  else if (board.isInsufficientMaterial()) game.finalState = 'insufficient';
  else if (board.isThreefoldRepetition()) game.finalState = 'threefold';
  else if (board.isDrawByFiftyMoves()) game.finalState = 'fifty-move';
  // A finished position with no result token (copied without "1-0") still has a result.
  if (game.result === '*' && game.finalState) {
    game.result = game.finalState === 'checkmate' ? (board.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2';
  }
  return { ok: true, game };
}

/** PGN uses "?" for an unknown name. */
function playerName(raw: string | undefined, fallback: string): string {
  const t = raw?.trim();
  return t && t !== '?' ? t : fallback;
}
