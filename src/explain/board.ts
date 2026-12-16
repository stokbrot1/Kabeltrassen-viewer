/**
 * Board facts for move explanations: material, playing engine lines, and tactical
 * geometry (forks, pins, skewers). Everything here is pure and checked on the board
 * with chess.js; nothing is guessed.
 */
import { Chess, type Move, type Square } from 'chess.js';
import { PIECE_VALUE } from '../scoring/see';
import type { Color } from '../shared/types';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Counts = Record<PieceType, number>;

const TYPES: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
const NAME: Record<PieceType, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const PLURAL: Record<PieceType, string> = { p: 'pawns', n: 'knights', b: 'bishops', r: 'rooks', q: 'queens', k: 'kings' };
const NUMBER_WORD = ['no', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

export function pieceName(t: string): string {
  return NAME[t as PieceType] ?? 'piece';
}

export function valueOf(t: string): number {
  return PIECE_VALUE[t] ?? 0;
}

const c1 = (c: Color) => (c === 'white' ? 'w' : 'b');

/* ------------------------------------------------------------------ */
/* Material                                                            */
/* ------------------------------------------------------------------ */

function emptyCounts(): Counts {
  return { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
}

/** Piece counts of both sides from the board part of a FEN. */
export function countPieces(fen: string): Record<Color, Counts> {
  const out = { white: emptyCounts(), black: emptyCounts() };
  const board = fen.split(' ')[0] ?? '';
  for (const ch of board) {
    const lower = ch.toLowerCase();
    if (!(lower in out.white)) continue;
    out[ch === lower ? 'black' : 'white'][lower as PieceType]++;
  }
  return out;
}

function value(c: Counts): number {
  return TYPES.reduce((s, t) => s + c[t] * valueOf(t), 0);
}

/** Material of `side` minus the opponent's, in pawn units. */
export function balance(fen: string, side: Color): number {
  const c = countPieces(fen);
  return side === 'white' ? value(c.white) - value(c.black) : value(c.black) - value(c.white);
}

export interface MaterialChange {
  /** Net change of `side`'s material balance in pawn units. */
  delta: number;
  /** Pieces `side` lost (after cancelling equal trades), or undefined when a promotion makes naming unsafe. */
  lost?: Counts;
  /** Enemy pieces `side` won (after cancelling equal trades). */
  won?: Counts;
}

/** Material change for `side` from position `from` to position `to`, with the pieces named. */
export function materialChange(from: string, to: string, side: Color): MaterialChange {
  const a = countPieces(from);
  const b = countPieces(to);
  const other: Color = side === 'white' ? 'black' : 'white';
  const delta = balance(to, side) - balance(from, side);
  // A side gaining a piece means a promotion: piece names would be confusing.
  for (const t of TYPES) if (b[side][t] > a[side][t] || b[other][t] > a[other][t]) return { delta };
  const lost = emptyCounts();
  const won = emptyCounts();
  for (const t of TYPES) {
    lost[t] = a[side][t] - b[side][t];
    won[t] = a[other][t] - b[other][t];
    const same = Math.min(lost[t], won[t]);
    lost[t] -= same;
    won[t] -= same;
  }
  // Knight for bishop is an even trade.
  const minors = Math.min(lost.n + lost.b, won.n + won.b);
  for (const side of [lost, won]) {
    let left = minors;
    for (const t of ['n', 'b'] as const) {
      const d = Math.min(left, side[t]);
      side[t] -= d;
      left -= d;
    }
  }
  return { delta, lost, won };
}

function listPieces(c: Counts): string {
  const parts: string[] = [];
  for (const t of TYPES) {
    const n = c[t];
    if (n <= 0) continue;
    if (n === 1) parts.push(t === 'q' ? 'the queen' : `a ${NAME[t]}`);
    else parts.push(`${NUMBER_WORD[n] ?? n} ${PLURAL[t]}`);
  }
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

const isEmpty = (c: Counts) => TYPES.every((t) => c[t] <= 0);

/**
 * "a knight", "the exchange", "a knight for a pawn", "two pawns".
 * `give` are the pieces that change hands against `get`. Undefined when nothing is given.
 */
export function describeTrade(give: Counts, get: Counts): string | undefined {
  if (isEmpty(give)) return undefined;
  const g = TYPES.filter((t) => give[t] > 0);
  const r = TYPES.filter((t) => get[t] > 0);
  const twoMinors = (c: Counts) => c.n + c.b === 2 && TYPES.every((t) => t === 'n' || t === 'b' || c[t] === 0);
  if (twoMinors(give)) return isEmpty(get) ? 'two pieces' : `two pieces for ${listPieces(get)}`;
  if (g.length === 1 && g[0] === 'r' && give.r === 1 && r.length === 1 && (r[0] === 'n' || r[0] === 'b') && get[r[0]] === 1) return 'the exchange';
  return isEmpty(get) ? listPieces(give) : `${listPieces(give)} for ${listPieces(get)}`;
}

/* ------------------------------------------------------------------ */
/* Lines                                                               */
/* ------------------------------------------------------------------ */

const HARD_MAX = 16;

export interface Step {
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: string;
  captured?: string;
  color: 'w' | 'b';
  /** Position after this move. */
  fen: string;
}

function toMoveInput(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 ? { promotion: uci[4] } : {}) };
}

/**
 * Plays UCI moves from `fen`, stopping at the first illegal one or after `max` moves. A line
 * that would stop in the middle of an exchange is played on until the captures end (at most
 * {@link HARD_MAX} moves), so its material is never counted half way.
 */
export function playLine(fen: string, ucis: readonly string[], max = 12): Step[] {
  const out: Step[] = [];
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return out;
  }
  for (const uci of ucis.slice(0, HARD_MAX)) {
    if (out.length >= max && !out[out.length - 1]!.captured) break;
    let mv: Move;
    try {
      mv = chess.move(toMoveInput(uci));
    } catch {
      break;
    }
    out.push({
      san: mv.san,
      uci,
      from: mv.from,
      to: mv.to,
      piece: mv.piece,
      ...(mv.captured && !mv.isEnPassant() ? { captured: mv.captured } : mv.isEnPassant() ? { captured: 'p' } : {}),
      color: mv.color,
      fen: mv.after,
    });
  }
  return out;
}

/**
 * Index of the step where a line is measured: the last quiet move (not a capture) among the
 * first four moves, so the opponent's reply and a follow-up threat are both played out; then
 * on through any captures that follow, so an exchange is never cut in half. -1 for an empty line.
 */
export function quietIndex(steps: readonly Step[], horizon = 3): number {
  const n = steps.length;
  if (n === 0) return -1;
  let k = -1;
  for (let i = Math.min(horizon, n - 1); i >= 1; i--) {
    if (!steps[i]!.captured) {
      k = i;
      break;
    }
  }
  if (k < 0) {
    k = n - 1;
    for (let i = horizon + 1; i < n; i++) {
      if (!steps[i]!.captured) {
        k = i;
        break;
      }
    }
  }
  while (k + 1 < n && steps[k + 1]!.captured) k++;
  return k;
}

/** SAN of up to `n` moves. */
export function sanLine(steps: readonly Step[], n = 6): string[] {
  return steps.slice(0, n).map((s) => s.san);
}

/** True when the side to move in `fen` has a move that mates at once. */
export function hasMateInOne(fen: string): boolean {
  const chess = new Chess(fen);
  for (const m of chess.moves({ verbose: true })) {
    if (m.san.endsWith('#')) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Tactics                                                             */
/* ------------------------------------------------------------------ */

export interface Fork {
  kind: 'fork';
  /** Square of the forking piece. */
  square: string;
  piece: string;
  targets: { square: string; type: string }[];
}

export interface LineTactic {
  kind: 'pin' | 'skewer';
  square: string;
  piece: string;
  /** The piece in front (pinned, or skewered first). */
  front: { square: string; type: string };
  /** The piece behind it. */
  back: { square: string; type: string };
}

export type Tactic = Fork | LineTactic;

const FILES = 'abcdefgh';
function sq(f: number, r: number): string {
  return `${FILES[f]}${r + 1}`;
}

/**
 * Does the piece that just moved to `to` (in `fen`, the position after the move) attack two or
 * more valuable enemy pieces? Valuable: the king, a piece worth more than the attacker, or an
 * undefended piece worth at least a minor piece.
 */
export function findFork(fen: string, to: string): Fork | undefined {
  const chess = new Chess(fen);
  const p = chess.get(to as Square);
  if (!p) return undefined;
  const enemy = p.color === 'w' ? 'b' : 'w';
  const targets: { square: string; type: string }[] = [];
  for (const row of chess.board()) {
    for (const e of row) {
      if (!e || e.color !== enemy) continue;
      if (e.type === 'p') continue;
      if (!chess.attackers(e.square, p.color).includes(to as Square)) continue;
      const valuable = e.type === 'k' || valueOf(e.type) > valueOf(p.type) || (valueOf(e.type) >= 3 && chess.attackers(e.square, enemy).length === 0);
      if (valuable) targets.push({ square: e.square, type: e.type });
    }
  }
  if (targets.length < 2) return undefined;
  targets.sort((a, b) => valueOf(b.type) - valueOf(a.type));
  return { kind: 'fork', square: to, piece: p.type, targets };
}

const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Pins and skewers by the sliding piece on `to` (in `fen`, the position after it moved there). */
export function findLineTactics(fen: string, to: string): LineTactic[] {
  const chess = new Chess(fen);
  const p = chess.get(to as Square);
  if (!p || (p.type !== 'b' && p.type !== 'r' && p.type !== 'q')) return [];
  const dirs = p.type === 'b' ? DIAG : p.type === 'r' ? ORTHO : [...DIAG, ...ORTHO];
  const f0 = FILES.indexOf(to[0]!);
  const r0 = Number(to[1]) - 1;
  const out: LineTactic[] = [];
  for (const [df, dr] of dirs) {
    const found: { square: string; type: string; color: string }[] = [];
    for (let f = f0 + df, r = r0 + dr; f >= 0 && f < 8 && r >= 0 && r < 8 && found.length < 2; f += df, r += dr) {
      const s = sq(f, r);
      const e = chess.get(s as Square);
      if (e) found.push({ square: s, type: e.type, color: e.color });
    }
    const [x, y] = found;
    if (!x || !y || x.color === p.color || y.color === p.color) continue;
    if (x.type !== 'k' && valueOf(y.type) > valueOf(x.type) && x.type !== 'p') {
      out.push({ kind: 'pin', square: to, piece: p.type, front: { square: x.square, type: x.type }, back: { square: y.square, type: y.type } });
    } else if ((x.type === 'k' || valueOf(x.type) > valueOf(y.type)) && valueOf(y.type) >= 3) {
      out.push({ kind: 'skewer', square: to, piece: p.type, front: { square: x.square, type: x.type }, back: { square: y.square, type: y.type } });
    }
  }
  return out;
}

/** Squares a tactic aims at. */
export function tacticTargets(t: Tactic): string[] {
  return t.kind === 'fork' ? t.targets.map((x) => x.square) : [t.front.square, t.back.square];
}

/** Fork, pin or skewer created by the first move of `steps` that the rest of the line cashes in. */
export function tacticOf(steps: readonly Step[]): Tactic | undefined {
  const first = steps[0];
  if (!first) return undefined;
  const candidates: Tactic[] = [];
  const fork = findFork(first.fen, first.to);
  if (fork) candidates.push(fork);
  candidates.push(...findLineTactics(first.fen, first.to));
  // Proof: the tactic side later captures on one of the targeted squares.
  for (const t of candidates) {
    const targets = tacticTargets(t);
    const cashed = steps.slice(1).some((s) => s.color === first.color && s.captured && s.captured !== 'p' && targets.includes(s.to));
    if (cashed) return t;
  }
  return undefined;
}

export function describeTactic(t: Tactic): string {
  if (t.kind === 'fork') {
    const names = t.targets.slice(0, 2).map((x) => `the ${pieceName(x.type)}`);
    return `attacks ${names[0]} and ${names[1]} at once`;
  }
  if (t.kind === 'pin') return `pins the ${pieceName(t.front.type)} to the ${pieceName(t.back.type)}`;
  return `hits the ${pieceName(t.front.type)} and then the ${pieceName(t.back.type)} behind it`;
}

/** Mover colour letter. */
export function colorLetter(c: Color): 'w' | 'b' {
  return c1(c);
}
