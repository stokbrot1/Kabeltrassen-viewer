/**
 * chess.com game links, in all the shapes the site and its app produce:
 * `/game/live/<id>`, `/game/daily/<id>`, `/game/<id>`, `/live/game/<id>`, `/daily/game/<id>`,
 * `/live#g=<id>`, `/analysis/game/live/<id>`, `/game/live/<id>/review`, with or without
 * `www.`/`m.`, query or fragment, and inside surrounding text ("Check out my game! https://…").
 */
export interface GameLink {
  /** The link as found (trimmed). */
  url: string;
  gameId: string;
  kind?: 'live' | 'daily';
}

const HOST = /(?:https?:\/\/)?(?:(?:www|m)\.)?chess\.com/i;

export function parseGameLink(text: string): GameLink | null {
  // Every "chess.com" in the text is tried: share texts often say "on Chess.com!" before the link.
  for (const found of text.matchAll(new RegExp(`${HOST.source}[^\\s"'<>]*`, 'gi'))) {
    const link = parseOne(found[0]);
    if (link) return link;
  }
  return null;
}

function parseOne(raw: string): GameLink | null {
  const url = raw.replace(/[).,;!]+$/, '');
  const rest = url.replace(HOST, '');
  const path = rest.split(/[?#]/)[0] ?? '';
  const frag = /#g=(\d+)/.exec(rest);
  const patterns: Array<[RegExp, GameLink['kind']]> = [
    [/^\/(?:analysis\/)?game\/(live|daily)\/(\d+)/i, undefined],
    [/^\/(live|daily)\/game\/(\d+)/i, undefined],
    [/^\/(?:analysis\/)?game\/(\d+)/i, undefined],
  ];
  for (const [re] of patterns) {
    const m = re.exec(path);
    if (!m) continue;
    if (m.length === 3) return { url, gameId: m[2]!, kind: m[1]!.toLowerCase() as 'live' | 'daily' };
    return { url, gameId: m[1]! };
  }
  if (frag && /^\/(live|daily)/i.test(path)) return { url, gameId: frag[1]!, kind: /^\/daily/i.test(path) ? 'daily' : 'live' };
  return null;
}

/** True when `apiUrl` (a monthly-games `url`) is the game the link points to. */
export function linkMatchesUrl(link: GameLink, apiUrl: string | undefined): boolean {
  if (!apiUrl) return false;
  const other = parseGameLink(apiUrl);
  if (!other || other.gameId !== link.gameId) return false;
  return !link.kind || !other.kind || link.kind === other.kind;
}
