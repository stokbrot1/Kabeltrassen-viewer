/**
 * Turns whatever arrived (pasted text, an Android share, a `#pgn=` / `#game=` fragment) into a
 * game record, a game link, or a reason why it is unusable.
 */
import { parsePgn } from '../game/pgn';
import type { SharePayload } from '../data/share';
import type { GameRecord, ParsedGame } from '../shared/types';
import { normaliseDate, pgnHeader } from './convert';
import { parseGameLink, parsePlayers, type GameLink } from './links';

export type UnusableReason = 'image' | 'not-a-game' | 'variant' | 'unfinished' | 'illegal' | 'empty' | 'not-found';

export type Interpreted =
  | { kind: 'pgn'; record: GameRecord; game: ParsedGame }
  | { kind: 'link'; link: GameLink }
  | { kind: 'unusable'; reason: UnusableReason };

/** Stable id for a game without a chess.com URL: hash of its players, date and moves. */
export function localGameId(game: ParsedGame): string {
  const date = normaliseDate(game.headers['Date']) ?? '';
  const s = `${game.white.username.toLowerCase()}|${game.black.username.toLowerCase()}|${date}|${game.moves.map((m) => m.uci).join(' ')}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `pgn:${h.toString(36)}`;
}

/** A PGN that may carry its chess.com link (API PGNs have `[Link "…"]`). */
function linkOf(pgn: string): string | undefined {
  const l = pgnHeader(pgn, 'Link');
  return l && parseGameLink(l) ? l : undefined;
}

export function interpretPgn(text: string, source: GameRecord['source']): Interpreted {
  const p = parsePgn(text);
  if (!p.ok) {
    switch (p.reason) {
      case 'empty': return { kind: 'unusable', reason: 'empty' };
      case 'variant': return { kind: 'unusable', reason: 'variant' };
      case 'illegal-move': return { kind: 'unusable', reason: 'illegal' };
      default: return { kind: 'unusable', reason: 'not-a-game' };
    }
  }
  const g = p.game;
  if (g.result === '*') return { kind: 'unusable', reason: 'unfinished' };
  const url = linkOf(text);
  const record: GameRecord = {
    id: url ?? localGameId(g),
    ...(url ? { url } : {}),
    pgn: text.trim(),
    white: g.white,
    black: g.black,
    result: g.result,
    ...(g.headers['TimeControl'] ? { timeControl: g.headers['TimeControl'] } : {}),
    myAccounts: [],
    source,
  };
  return { kind: 'pgn', record, game: g };
}

function withPlayers(link: GameLink, text: string): GameLink {
  if (link.players) return link;
  const players = parsePlayers(text);
  return players ? { ...link, players } : link;
}

/** Pasted or shared text: a PGN wins over a link inside it; otherwise a chess.com game link; otherwise unusable. */
export function interpretText(text: string, source: GameRecord['source'] = 'paste'): Interpreted {
  const t = text.trim();
  if (!t) return { kind: 'unusable', reason: 'empty' };
  const asPgn = interpretPgn(t, source);
  if (asPgn.kind === 'pgn' || (asPgn.kind === 'unusable' && asPgn.reason !== 'not-a-game')) return asPgn;
  const link = parseGameLink(t);
  if (link) return { kind: 'link', link: withPlayers(link, t) };
  return asPgn;
}

/** An Android share (stored by the service worker). Files first, then text, url and title. */
export function interpretShare(p: SharePayload): Interpreted {
  for (const f of p.files) {
    if (f.kind === 'text' && f.text.trim()) {
      const r = interpretText(f.text, 'share');
      if (r.kind !== 'unusable' || r.reason !== 'not-a-game') return r;
    }
  }
  const parts = [p.text, p.url, p.title].filter((s): s is string => !!s && !!s.trim());
  for (const s of parts) {
    const r = interpretText(s, 'share');
    // The names may be in the text while the link comes as a separate url.
    if (r.kind === 'link') return { kind: 'link', link: withPlayers(r.link, parts.join(' ')) };
    if (r.kind !== 'unusable' || (r.reason !== 'not-a-game' && r.reason !== 'empty')) return r;
  }
  if (p.files.some((f) => f.kind === 'image')) return { kind: 'unusable', reason: 'image' };
  if (parts.length === 0 && p.files.every((f) => f.kind !== 'text' || !f.text.trim())) return { kind: 'unusable', reason: 'empty' };
  return { kind: 'unusable', reason: 'not-a-game' };
}

/** `#pgn=<urlencoded PGN>` or `#game=<urlencoded link>` (used by the desktop extension). */
export function parseFragment(hash: string): { kind: 'pgn' | 'game'; text: string } | null {
  const m = /^#?(pgn|game)=([\s\S]*)$/.exec(hash);
  if (!m) return null;
  let text: string;
  try {
    text = decodeURIComponent(m[2]!);
  } catch {
    text = m[2]!;
  }
  return { kind: m[1] as 'pgn' | 'game', text };
}
