/**
 * One or two plain sentences per move, generated only from engine facts (no AI service).
 *
 * CONTRACT (used by the Review screen):
 *   explainMove(game, report, ply) → { text, line? }
 * - `text`: one or two short sentences: what went wrong, what was better and why.
 *   It states only what the engine line proves; if no reason is certain, a neutral sentence
 *   such as "Nf3 keeps the advantage." is used and `line` carries the engine line.
 * - `line`: optional engine line in SAN (best line from the position before the move, or the
 *   refutation after it), at most ~6 plies.
 * - Pure and fast (< 2 ms per call). Returns a neutral text when data for the ply is missing.
 *
 * TEMPORARY STUB: the Explanations work replaces the body, keeping this signature.
 */
import type { GameReport, ParsedGame } from '../shared/types';

export interface Explanation {
  text: string;
  line?: string[];
}

export function explainMove(game: ParsedGame, report: GameReport, ply: number): Explanation {
  const m = report.moves.find((x) => x.ply === ply);
  const played = game.moves[ply];
  if (!m || !played) return { text: 'Still analysing this move.' };
  if (m.label === 'best' || m.label === 'brilliant' || m.label === 'great') return { text: `${played.san} is the best move.` };
  if (m.label === 'book') return { text: `${played.san} is a known opening move.` };
  if (m.label === 'forced') return { text: `${played.san} was the only legal move.` };
  return { text: `${m.bestSan} was better.` };
}
