/**
 * One or two plain sentences per move, generated only from engine facts (no AI service).
 *
 * CONTRACT (used by the Review screen):
 *   explainMove(game, report, ply) → { text, line? }
 * - `text`: one or two short sentences: what went wrong, what was better and why.
 *   It states only what the engine line proves; if no reason is certain, a neutral sentence
 *   such as "Nf3 keeps the advantage." is used and `line` carries the engine line.
 * - `line`: optional engine line in SAN (best line from the position before the move, or the
 *   refutation after it), at most 6 plies.
 * - Pure and fast (< 2 ms per call). Returns a neutral text when data for the ply is missing.
 *
 * Rules, first match wins (each reason only when the engine line, played out on the board, shows it):
 *   1. Checkmate delivered → "Checkmate."
 *   2. Forced → "The only legal move."
 *   3. Book → "A known opening move (<name>)."
 *   4. Brilliant → names the sacrificed piece, with a proven reason (taking it allows mate,
 *      or the line wins the material back) or "A strong sacrifice."
 *   5. Great → "<move> is the only move that keeps …", with the material it wins when proven.
 *   6. Best (the engine's first choice) → what the move achieves (mate, fork, pin, skewer,
 *      winning material) or a neutral sentence about keeping the advantage / balance.
 *   7. Miss → "Misses a chance to win: <best> <reason>."
 *   8. Excellent / Good that are not the first choice → neutral sentence + "<best> was slightly better."
 *   9. Inaccuracy / Mistake / Blunder, the problem first:
 *        slower mate → allowed mate → missed mate → hanging piece → allowed fork / pin / skewer →
 *        lost material → missed fork / pin / skewer / winning capture → evaluation swing,
 *      then what was better and why ("<best> wins a knight", "<best> was checkmate", or
 *      "<best> was better" with the line).
 *
 * Material is counted along a line once it is quiet (see `quietIndex` in board.ts), from the
 * position before the move; a first move that only takes back on the square the opponent just
 * captured on is never called winning material. Losses are claimed only when the played line
 * ends at least a pawn worse than the engine's best line.
 */
import { Chess, type Square } from 'chess.js';
import type { Color, EngineLine, GameReport, MoveAnalysis, ParsedGame, PositionEval, WhiteScore } from '../shared/types';
import { see, sacrificeInfo } from '../scoring/see';
import {
  balance,
  describeTactic,
  describeTrade,
  hasMateInOne,
  materialChange,
  pieceName,
  playLine,
  quietIndex,
  sanLine,
  tacticOf,
  valueOf,
  type Step,
  type Tactic,
} from './board';

export interface Explanation {
  text: string;
  line?: string[];
}

const LINE_PLIES = 6;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const opposite = (c: Color): Color => (c === 'white' ? 'black' : 'white');
const sideName = (c: Color) => (c === 'white' ? 'White' : 'Black');

/** Moves to mate for `side` (positive), or undefined when the score is not a mate for that side. */
function mateFor(score: WhiteScore | undefined, side: Color): number | undefined {
  if (!score || score.kind !== 'mate' || score.value === 0) return undefined;
  const n = side === 'white' ? score.value : -score.value;
  return n > 0 ? n : undefined;
}

/** Position category from White's expected points. */
function category(eWhite: number): { rank: number; text: string } {
  if (eWhite >= 0.9) return { rank: 3, text: 'winning for White' };
  if (eWhite >= 0.7) return { rank: 2, text: 'clearly better for White' };
  if (eWhite >= 0.57) return { rank: 1, text: 'slightly better for White' };
  if (eWhite > 0.43) return { rank: 0, text: 'equal' };
  if (eWhite > 0.3) return { rank: -1, text: 'slightly better for Black' };
  if (eWhite > 0.1) return { rank: -2, text: 'clearly better for Black' };
  return { rank: -3, text: 'winning for Black' };
}

const forWhite = (e: number, mover: Color) => (mover === 'white' ? e : 1 - e);

/** "keeps the advantage" style phrase for the mover's expected points after a good move. */
function keepsPhrase(e: number): string {
  if (e >= 0.9) return 'keeps a winning position';
  if (e >= 0.57) return 'keeps the advantage';
  if (e > 0.43) return 'keeps the balance';
  if (e > 0.3) return 'is the best move here';
  return 'is the best defence';
}

/** Ending of "the only move that …" for a Great move. */
function onlyPhrase(e: number): string {
  if (e >= 0.9) return 'keeps a winning position';
  if (e >= 0.57) return 'keeps the advantage';
  if (e > 0.43) return 'holds the balance';
  return 'keeps the game going';
}

function mateText(n: number): string {
  return `mate in ${n}`;
}

/* ------------------------------------------------------------------ */
/* Facts about one move                                                */
/* ------------------------------------------------------------------ */

interface Facts {
  m: MoveAnalysis;
  mover: Color;
  before?: PositionEval;
  after?: PositionEval;
  /** Destination square of the opponent's last move when it was a capture. */
  prevCaptureTo?: string;
  /** The played move followed by the engine's best reply line. */
  played: Step[];
  /** The engine's best line from the position before the move. */
  best: Step[];
  /** Refutation: the engine's line from the position after the move. */
  reply: Step[];
  /** Mover's material change along the played / best line once it is quiet, from the position before the move. */
  playedDelta?: number;
  bestDelta?: number;
  /** The same, but not counting a first move that only takes back on the square the opponent just captured on. */
  playedGain?: number;
  bestGain?: number;
}


function settledFen(steps: Step[]): string | undefined {
  const k = quietIndex(steps);
  return k >= 0 ? steps[k]!.fen : undefined;
}

/** Where "wins material" is measured from: after a recapture when the line starts with one. */
function winBase(f: Pick<Facts, 'm' | 'prevCaptureTo'>, steps: Step[]): string {
  const first = steps[0];
  return first?.captured && first.to === f.prevCaptureTo ? first.fen : f.m.fenBefore;
}

/** How much of a line is played out on the board: enough to show 6 plies (and to go quiet in nearly all lines). */
const PLAY_PLIES = LINE_PLIES;

function gatherFacts(game: ParsedGame, m: MoveAnalysis, before: PositionEval | undefined, after: PositionEval | undefined, need: { played: boolean; best: boolean }): Facts {
  const mover = m.color;
  const prev = m.ply > 0 ? game.moves[m.ply - 1] : undefined;
  const replyPv = after?.lines[0]?.pv ?? [];
  const played = need.played ? playLine(m.fenBefore, [m.uci, ...replyPv], PLAY_PLIES + 1) : [];
  const reply = played.slice(1);
  const best = need.best && before?.lines[0] ? playLine(m.fenBefore, before.lines[0].pv, PLAY_PLIES) : [];
  const f: Facts = {
    m,
    mover,
    played,
    best,
    reply,
    ...(prev && prev.san.includes('x') ? { prevCaptureTo: prev.uci.slice(2, 4) } : {}),
    ...(before ? { before } : {}),
    ...(after ? { after } : {}),
  };
  const start = balance(m.fenBefore, mover);
  // The played line is only meaningful with the engine's reply (or a finished game).
  if (need.played && after && (after.terminal || reply.length > 0)) {
    const s = after.terminal ? m.fenAfter : settledFen(played);
    if (s) {
      f.playedDelta = balance(s, mover) - start;
      f.playedGain = balance(s, mover) - balance(winBase(f, played), mover);
    }
  }
  const sb = settledFen(best);
  if (sb) {
    f.bestDelta = balance(sb, mover) - start;
    f.bestGain = balance(sb, mover) - balance(winBase(f, best), mover);
  }
  return f;
}

/** "a knight", "the exchange", ... that `side` wins (win=true) or loses along `steps`, measured from `from`. */
function tradeText(from: string, steps: Step[], side: Color, win: boolean): string | undefined {
  const to = settledFen(steps);
  if (!to) return undefined;
  const ch = materialChange(from, to, side);
  if (!ch.lost || !ch.won) return undefined;
  return win ? describeTrade(ch.won, ch.lost) : describeTrade(ch.lost, ch.won);
}

/** First opponent capture in the quiet part of `steps` that took a mover piece of the most valuable type the mover lost. */
function keyCapture(from: string, steps: Step[], mover: Color): Step | undefined {
  const to = settledFen(steps);
  if (!to) return undefined;
  const lost = materialChange(from, to, mover).lost;
  if (!lost) return undefined;
  const type = (['q', 'r', 'b', 'n', 'p'] as const).find((t) => lost[t] > 0);
  if (!type) return undefined;
  const k = quietIndex(steps);
  const letter = mover === 'white' ? 'w' : 'b';
  return steps.slice(0, k + 1).find((s) => s.color !== letter && s.captured === type);
}

/**
 * What the side to move in `fen` wins by capturing on `square` (static exchange). The full
 * exchange is only worked out when the piece there has a defender; otherwise it is simply lost.
 */
function exchangeGain(fen: string, square: string): number {
  const chess = new Chess(fen);
  const piece = chess.get(square as Square);
  if (!piece) return 0;
  const toMove = chess.turn();
  if (chess.attackers(square as Square, toMove).length === 0) return 0;
  if (chess.attackers(square as Square, piece.color).length === 0) return valueOf(piece.type);
  return see(fen, square);
}

/* ------------------------------------------------------------------ */
/* Reasons                                                             */
/* ------------------------------------------------------------------ */

interface Better {
  kind: 'mate' | 'tactic' | 'capture' | 'material' | 'none';
  text: string;
  tactic?: Tactic;
}

/** What the engine's best move achieves, when the best line proves it (used for "what was better"). */
function betterReason(f: Facts): Better {
  const { m, mover, before, best } = f;
  const bestSan = m.bestSan;
  const mate = mateFor(before?.lines[0]?.score, mover);
  if (mate !== undefined) return { kind: 'mate', text: mate === 1 ? `${bestSan} was checkmate` : `${bestSan} led to ${mateText(mate)}` };
  const gain = f.bestGain ?? 0;
  const beatsPlayed = f.playedDelta === undefined || (f.bestDelta ?? 0) > f.playedDelta;
  if (gain >= 1 && beatsPlayed) {
    const t = tacticOf(best);
    const what = tradeText(winBase(f, best), best, mover, true);
    if (t && (t.kind !== 'fork' || gain >= 2)) return { kind: 'tactic', text: `${bestSan} ${describeTactic(t)}`, tactic: t };
    const first = best[0];
    if (first?.captured && what) {
      const won = valueOf(first.captured) - exchangeGain(first.fen, first.to);
      if (won >= 1) return { kind: 'capture', text: `${bestSan} wins ${what}` };
    }
    if (what) return { kind: 'material', text: `${bestSan} wins ${what}` };
  }
  return { kind: 'none', text: `${bestSan} was better` };
}

/** What the played move itself achieves, when the line after it proves it (used for good moves). */
function achievement(f: Facts): string | undefined {
  const { m, mover, after, played } = f;
  const mate = mateFor(after?.score, mover);
  if (mate !== undefined) return `${m.san} leads to ${mateText(mate)}`;
  const gain = f.playedGain ?? 0;
  if (gain >= 1) {
    const t = tacticOf(played);
    if (t && (t.kind !== 'fork' || gain >= 2)) return `${m.san} ${describeTactic(t)}`;
    const what = tradeText(winBase(f, played), played, mover, true);
    if (what) return `${m.san} wins ${what}`;
  }
  // A plain recapture on the square where the opponent just took.
  const first = played[0];
  if (first?.captured && first.to === f.prevCaptureTo) return `${m.san} takes back the ${pieceName(first.captured)}`;
  return undefined;
}

/** What went wrong with a bad move, when the engine's refutation proves it. */
function problem(f: Facts): { text: string; line: Step[] } | undefined {
  const { m, mover, before, after, reply } = f;
  const opp = opposite(mover);
  // Allowed mate.
  const mate = mateFor(after?.score, opp);
  if (mate !== undefined && reply[0]) {
    const first = reply[0].san;
    return { text: mate === 1 ? `This allows ${mateText(1)}: ${first}` : `This allows ${mateText(mate)}, starting with ${first}`, line: reply };
  }
  // Missed mate.
  const had = mateFor(before?.lines[0]?.score, mover);
  if (had !== undefined && mateFor(after?.score, mover) === undefined) return { text: `This misses ${mateText(had)}`, line: f.best };

  const lossVsBest = f.playedDelta !== undefined && f.playedDelta < 0 && (f.bestDelta === undefined || f.playedDelta <= f.bestDelta - 1);
  if (!lossVsBest || !reply[0]) return undefined;

  // Hanging piece: the engine's reply takes a mover piece that the exchange on its square loses outright.
  const r0 = reply[0];
  const target = r0.captured;
  if (target && target !== 'p' && !(m.san.includes('x') && r0.to === m.uci.slice(2, 4))) {
    const won = exchangeGain(m.fenAfter, r0.to);
    if (won >= valueOf(target)) {
      const where = r0.to === m.uci.slice(2, 4) ? `This puts the ${pieceName(target)} on ${r0.to} where ${r0.san} takes it for free` : `This leaves the ${pieceName(target)} on ${r0.to} hanging: ${r0.san} takes it`;
      return { text: where, line: reply };
    }
  }
  // Fork, pin or skewer by the opponent's reply.
  const t = tacticOf(reply);
  if (t) {
    const name = t.kind === 'fork' ? 'a fork' : t.kind === 'pin' ? 'a pin' : 'a skewer';
    return { text: `This allows ${name}: ${r0.san} ${describeTactic(t)}`, line: reply };
  }
  // Lost material along the refutation.
  const what = (f.bestDelta ?? 0) >= 0 ? tradeText(m.fenBefore, f.played, mover, false) : undefined;
  const cap = keyCapture(m.fenBefore, f.played, mover);
  if (what) return { text: cap ? `This loses ${what} after ${cap.san}` : `This loses ${what}`, line: reply };
  return { text: cap ? `This loses material after ${cap.san}` : 'This loses material', line: reply };
}

/** Plain sentence about how the position changed. */
function swingSentence(f: Facts): string {
  const { m, mover } = f;
  const a = category(forWhite(m.expectedBefore, mover));
  const b = category(forWhite(m.expectedAfter, mover));
  const sign = mover === 'white' ? 1 : -1;
  const opp = sideName(opposite(mover));
  if (a.rank === b.rank) {
    if (a.rank === 0) return `This gives ${opp} easier play`;
    const moverAhead = a.rank * sign > 0;
    return moverAhead ? `${sideName(mover)} is still ${moverCat(a.rank * sign)}, but less clearly` : `This makes ${sideName(mover)}'s position harder`;
  }
  const lead = b.rank * sign < 0 && a.rank * sign >= 0 ? `This lets ${opp} take over: ` : a.rank * sign >= 3 && b.rank * sign < 3 ? 'This throws away the win: ' : '';
  const body = `the position goes from ${a.text} to ${b.text}`;
  return lead ? `${lead}${body}` : `The position goes from ${a.text} to ${b.text}`;
}

function moverCat(r: number): string {
  return r >= 3 ? 'winning' : r === 2 ? 'clearly better' : 'slightly better';
}

const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

function done(parts: (string | undefined)[], line?: Step[]): Explanation {
  const text = parts
    .filter((p): p is string => !!p)
    .map(sentence)
    .join(' ');
  const san = line ? sanLine(line, LINE_PLIES) : [];
  return san.length ? { text, line: san } : { text };
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

function lineKey(l: EngineLine | undefined): string {
  return l ? `${l.score.kind}${l.score.value}:${l.pv.join(' ')}` : '-';
}

const cache = new Map<string, Explanation>();

/** Empties the per-move cache (tests and timing). */
export function clearExplainCache(): void {
  cache.clear();
}

export function explainMove(game: ParsedGame, report: GameReport, ply: number): Explanation {
  const m = report.moves.find((x) => x.ply === ply);
  const played = game.moves[ply];
  if (!m || !played) return { text: 'Still analysing this move.' };
  const before = report.positions[ply];
  const after = report.positions[ply + 1];
  const key = [ply, m.fenBefore, m.uci, m.label, m.bestUci, m.openingName ?? '', game.fens[ply - 1] ?? '', lineKey(before?.lines[0]), lineKey(after?.lines[0]), after?.terminal ?? ''].join('|');
  const hit = cache.get(key);
  if (hit) return hit;
  const out = compute(game, m, before, after);
  if (cache.size > 2000) cache.clear();
  cache.set(key, out);
  return out;
}

function compute(game: ParsedGame, m: MoveAnalysis, before: PositionEval | undefined, after: PositionEval | undefined): Explanation {
  if (m.san.endsWith('#')) return { text: 'Checkmate.' };
  if (m.label === 'forced') return { text: 'The only legal move.' };
  if (m.label === 'book') return { text: m.openingName ? `A known opening move (${m.openingName}).` : 'A known opening move.' };

  const isFirstChoice = m.uci === m.bestUci;
  const positive = m.label === 'brilliant' || m.label === 'great' || m.label === 'best' || (isFirstChoice && (m.label === 'excellent' || m.label === 'good'));
  const quiet = !isFirstChoice && (m.label === 'excellent' || m.label === 'good');
  const f = gatherFacts(game, m, before, after, { played: !quiet, best: !positive });

  if (m.label === 'brilliant') return brilliant(f);

  if (m.label === 'great') {
    const why = achievement(f);
    const only = `the only move that ${onlyPhrase(m.expectedAfter)}`;
    if (why) return done([why, `It is ${only}`], f.played);
    return done([`${m.san} is ${only}`], f.played);
  }

  if (m.label === 'best' || (isFirstChoice && (m.label === 'excellent' || m.label === 'good'))) {
    const why = achievement(f);
    if (why) return done([why], f.played);
    return done([neutral(m)], f.played);
  }

  if (m.label === 'miss') {
    const p = problem(f);
    const b = betterReason(f);
    if (p && p.text.startsWith('This allows')) return done([p.text, b.text], p.line);
    const reason = b.kind === 'none' ? `${m.bestSan} was much stronger` : b.text;
    return done([`Misses a chance to win: ${reason}`], f.best);
  }

  if (m.label === 'excellent' || m.label === 'good') {
    const fine = m.expectedAfter > 0.43 ? neutral(m) : `${m.san} is a reasonable defence`;
    return done([fine, `${m.bestSan} was ${m.label === 'excellent' ? 'slightly' : 'a little'} better`], f.best);
  }

  // Inaccuracy, mistake, blunder.
  const slowMate = mateFor(after?.score, m.color);
  const fastMate = mateFor(before?.lines[0]?.score, m.color);
  if (slowMate !== undefined && fastMate !== undefined && !isFirstChoice) {
    return done(['This still mates, but more slowly', betterReason(f).text], f.best);
  }
  const p = problem(f);
  const b = betterReason(f);
  if (p) {
    // Mate that could not be stopped any more: say so instead of naming a "better" move.
    if (p.text.startsWith('This allows mate') && mateFor(before?.lines[0]?.score, opposite(m.color)) !== undefined) {
      return done([p.text, 'Mate could no longer be stopped'], p.line);
    }
    return done([p.text, b.text], p.line);
  }
  if (b.kind === 'tactic' && b.tactic) {
    const name = b.tactic.kind === 'fork' ? 'a fork' : b.tactic.kind === 'pin' ? 'a pin' : 'a skewer';
    return done([`This misses ${name}: ${b.text}`], f.best);
  }
  if (b.kind === 'capture') return done([`This misses a winning capture: ${b.text}`], f.best);
  return done([swingSentence(f), b.text], f.best);
}

function neutral(m: MoveAnalysis): string {
  return `${m.san} ${keepsPhrase(m.expectedAfter)}`;
}

function brilliant(f: Facts): Explanation {
  const { m, mover } = f;
  const sac = sacrificeInfo(m.fenBefore, m.uci);
  const sq = sac.square;
  const piece = sq ? pieceAt(m.fenAfter, sq) : undefined;
  if (!sq || !piece) return done(['A strong sacrifice'], f.played);
  const name = pieceName(piece);
  const what = sq === m.uci.slice(2, 4) ? `the ${name}` : `the ${name} on ${sq}`;
  // Every capture of the piece allows mate at once: provable on the board.
  const takes = capturesOf(m.fenAfter, sq);
  if (takes.length > 0 && takes.every((fen) => hasMateInOne(fen))) return done([`Sacrifices ${what}: taking it allows mate`], f.played);
  // The engine line takes the piece and the mover still comes out level or ahead.
  const taken = f.reply.some((s) => s.to === sq && s.captured);
  if (taken && f.playedDelta !== undefined && f.playedDelta >= 0) return done([`Sacrifices ${what}: the material comes back`], f.played);
  const mate = mateFor(f.after?.score, mover);
  if (mate !== undefined) return done([`Sacrifices ${what}: it leads to ${mateText(mate)}`], f.played);
  return done([`A strong sacrifice of ${what}`], f.played);
}

function pieceAt(fen: string, square: string): string | undefined {
  const rows = (fen.split(' ')[0] ?? '').split('/');
  const rank = Number(square[1]);
  const file = 'abcdefgh'.indexOf(square[0]!);
  const row = rows[8 - rank];
  if (!row || file < 0) return undefined;
  let f = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) f += Number(ch);
    else {
      if (f === file) return ch.toLowerCase();
      f++;
    }
  }
  return undefined;
}

/** Positions after each legal capture on `square` by the side to move in `fen`. */
function capturesOf(fen: string, square: string): string[] {
  return new Chess(fen)
    .moves({ verbose: true })
    .filter((x) => x.to === square && x.captured)
    .map((x) => x.after);
}
