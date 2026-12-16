/** Turns pasted text into a game, or into one plain sentence saying why not. */
import { cleanPgnText, parsePgn } from '../game/pgn';
import type { ParsedGame, ParsePgnResult } from '../shared/types';

export type PasteOutcome =
  | { kind: 'game'; game: ParsedGame; pgn: string }
  | { kind: 'link'; message: string }
  | { kind: 'problem'; message: string };

type Reason = Extract<ParsePgnResult, { ok: false }>['reason'];

export const PASTE_MESSAGES: Record<Reason | 'link', string> = {
  empty: 'Copy a PGN first.',
  'not-pgn': 'That isn’t a PGN game.',
  'illegal-move': 'This game has an illegal move.',
  variant: 'Standard chess only.',
  'no-moves': 'This game has no moves.',
  link: 'Links don’t work yet, paste the PGN.',
};

/** A chess.com game page, e.g. https://www.chess.com/game/live/123456 or /analysis/game/daily/… */
const CHESSCOM_GAME_LINK = /^(?:https?:\/\/)?(?:www\.|m\.)?chess\.com\/(?:[a-z]{2}\/)?(?:game|live|daily|analysis\/game)\/\S*\d{5,}\S*$/i;

export function isChessComGameLink(text: string): boolean {
  return CHESSCOM_GAME_LINK.test(text.trim());
}

export function interpretPaste(raw: string): PasteOutcome {
  const text = cleanPgnText(raw);
  if (!text) return { kind: 'problem', message: PASTE_MESSAGES.empty };
  // A share text can be "Check out this game … https://www.chess.com/game/live/123": find the link inside.
  if (!/\b1\.\s*[a-hNBRQKO]/.test(text) && text.split(/\s+/).some(isChessComGameLink)) return { kind: 'link', message: PASTE_MESSAGES.link };
  const r = parsePgn(text);
  if (r.ok) return { kind: 'game', game: r.game, pgn: text };
  return { kind: 'problem', message: PASTE_MESSAGES[r.reason] };
}
