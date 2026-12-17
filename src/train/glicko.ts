/**
 * Glicko-2 (Glickman, 2013), one game per rating period, no rating-period decay.
 * Used for the puzzle rating: a puzzle is an opponent with its own rating.
 */
import type { Glicko } from './types';

const SCALE = 173.7178;
const TAU = 0.5;
const EPS = 1e-6;

export const START_RATING: Glicko = { rating: 1000, rd: 250, vol: 0.06 };
/** The rating deviation never falls below this, so the rating stays able to move. */
export const MIN_RD = 60;
/** Lichess puzzles carry a small rating deviation; this stands in for it. */
export const PUZZLE_RD = 75;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const E = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));

/** New volatility (Glickman's step 5, Illinois algorithm). */
function newVolatility(phi: number, sigma: number, delta: number, v: number): number {
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d = phi * phi + v + ex;
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * d * d) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  while (Math.abs(B - A) > EPS) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else fA /= 2;
    B = C;
    fB = fC;
  }
  return Math.exp(A / 2);
}

export interface Opponent {
  rating: number;
  rd: number;
}

/** One rating period with several games (the general form; tests use Glickman's own example). */
export function updateMany(me: Glicko, games: Array<{ opp: Opponent; score: number }>): Glicko {
  const mu = (me.rating - 1500) / SCALE;
  const phi = me.rd / SCALE;
  if (games.length === 0) return me;
  let vInv = 0;
  let sum = 0;
  for (const { opp, score } of games) {
    const muJ = (opp.rating - 1500) / SCALE;
    const phiJ = opp.rd / SCALE;
    const e = E(mu, muJ, phiJ);
    vInv += g(phiJ) ** 2 * e * (1 - e);
    sum += g(phiJ) * (score - e);
  }
  const v = 1 / vInv;
  const delta = v * sum;
  const sigma = newVolatility(phi, me.vol, delta, v);
  const phiStar = Math.sqrt(phi * phi + sigma * sigma);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * sum;
  return { rating: muNew * SCALE + 1500, rd: phiNew * SCALE, vol: sigma };
}

/** After one puzzle: solved on the first try (1) or not (0). RD is floored at {@link MIN_RD}. */
export function updateAfterPuzzle(me: Glicko, puzzleRating: number, solved: boolean): Glicko {
  const r = updateMany(me, [{ opp: { rating: puzzleRating, rd: PUZZLE_RD }, score: solved ? 1 : 0 }]);
  return { rating: r.rating, rd: Math.max(MIN_RD, r.rd), vol: r.vol };
}
