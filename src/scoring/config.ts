/**
 * Every scoring threshold and tunable parameter lives here, and only here.
 * Expected points (0..1) are always for the player who made the move.
 * See calibration/README.md and calibration/RESULTS.md for how they were tuned.
 */
export const SCORING_CONFIG = {
  /** Rating used when the PGN has no rating for a player. */
  defaultRating: 1200,

  /**
   * Win chance curve: win% = 50 + 50 * (2 / (1 + exp(-k * cp)) - 1).
   * k grows linearly with the mover's rating between the two anchors and is
   * clamped outside them. A flatter curve (small k) at low ratings means a
   * pawn is worth fewer winning chances, as chess.com says it does.
   */
  winChance: {
    kLow: 0.0035, // tuned on the API train set (was 0.0025), see calibration/RESULTS.md
    ratingLow: 700,
    kHigh: 0.00368208, // Lichess constant
    ratingHigh: 2200,
    /**
     * The curve argument k·cp is clamped to ±maxCurveArg. 3.682 equals Lichess's
     * ±1000 cp clamp at k = 0.00368, so the plateau (97.5%) is the same at every rating.
     * Mate in n (not yet delivered) sits on the plateau. Only a delivered checkmate is exactly 1 / 0.
     */
    maxCurveArg: 3.682,
  },

  /**
   * Plain labels by expected points lost (mover's view), chess.com's published cutoffs:
   * Excellent ≤ excellentMax < Good ≤ goodMax < Inaccuracy < mistakeFrom ≤ Mistake < blunderFrom ≤ Blunder.
   */
  labels: {
    /**
     * Best also covers a move that is the engine's SECOND line when that line is at most this far
     * below the first (expected points; ties count). -1 switches it off. Fitted on the 9 calibration
     * games (18 sides): 0 (ties) took Best 210 → 245 (chess.com 248) and Excellent 167 → 140 (120);
     * sum |ours − chess.com| over all known cells 212 → 186; larger values overshoot Best (0.01: 288).
     */
    bestMax: 0,
    excellentMax: 0.02,
    goodMax: 0.05,
    mistakeFrom: 0.1,
    /** 0.3 instead of chess.com's published 0.2: fitted on the 9 calibration games, Blunders 35 → 21 (chess.com 21), Mistakes 47 → 49 of 70. */
    blunderFrom: 0.3,
  },

  brilliant: {
    /** Material (pawn units: P1 N3 B3 R5 Q9) the mover must give up, net, to count as a sacrifice. */
    minSacrifice: 2,
    /** Pieces worth at least this much can be "sacrificed" (3 = knight/bishop and up). */
    minPieceValue: 3,
    maxLoss: 0.02,
    minExpectedAfter: 0.5,
    /** Second-best line must be below this, so the sacrifice actually mattered. */
    maxSecondBest: 0.95,
    /** Below this rating the more generous values are used. */
    generousBelowRating: 1200,
    maxLossGenerous: 0.03,
    minExpectedAfterGenerous: 0.45,
    maxSecondBestGenerous: 0.97,
  },

  great: {
    /** Second-best line loses at least this much compared to the best line. */
    minGap: 0.1,
    /** "Changes the category" criterion: losing below this, winning above `winning`. */
    losing: 0.3,
    winning: 0.7,
    /** A category change only counts with at least this gap (filters pure noise at a boundary). */
    minGapForCategoryChange: 0.05,
    /** Exclude moves with fewer legal alternatives than this (forced-ish king moves etc.). */
    minLegalMoves: 3,
  },

  /**
   * Miss: fitted on the 9 calibration games. With the old rule (winning ≥ 0.7, left ≤ 0.6, not ≤ 0.3)
   * we gave 4 Misses against chess.com's 25; with the values below 20 (sum |diff| of that label
   * 21 → 11), at the cost of fewer Mistakes/Blunders being mislabelled. Leave-one-game-out total
   * |diff| over all cells: 212 → 191 (in-sample 164).
   */
  miss: {
    /** The opponent's previous move lost at least this much (= a Mistake or Blunder). */
    opponentMinLoss: 0.1,
    /** I could have been winning: expected points before my move (best line) at least this. */
    winningAvailable: 0.6,
    /** My move left me equal or worse: expected points after at most this. */
    leftEqualOrWorse: 0.8,
    /** If my move leaves me at or below this, it is a Blunder rather than a Miss (0 = never). */
    clearlyLosing: 0,
    /** My move itself lost at least this much. */
    minLoss: 0.05,
  },

  /** Lichess move accuracy curve: a * exp(-b * winPercentLoss) - c (+ bonus), clamped 0..100. */
  accuracy: {
    a: 103.1668,
    /**
     * b and bonus were tuned jointly on the API train set (Lichess: 0.04354 and 0): a steeper curve
     * plus a bonus spreads low-rated games out like chess.com does. Mean abs diff to chess.com:
     * train 5.84 → 5.05, test 6.47 → 5.11, 81 held-out games (never tuned on) 6.98 → 4.85,
     * correlation there 0.715 → 0.872. Costs the reference game's Black side about 3 points.
     */
    b: 0.075,
    c: 3.1669,
    bonus: 10,
  },

  /** Lichess game accuracy: volatility weights from a sliding window of win%. */
  gameAccuracy: {
    windowMin: 2,
    windowMax: 8,
    /** Window size = plies / windowDivisor, clamped to [windowMin, windowMax]. */
    windowDivisor: 10,
    weightMin: 0.5,
    weightMax: 6, // tuned on the API train set (was 12)
    /** Harmonic mean floor per move, so one 0% move does not make the mean 0. */
    harmonicFloor: 1,
  },

  /**
   * Game Rating = ratingWeight * rating + accuracySlope * (accuracy - accuracyPivot)
   *              + lossSlope * (averageLoss - lossPivot), rounded to 50, clamped.
   * Least-squares fit to 14 chess.com review screenshots (7 games, ratings 478–3452,
   * chess.com's own accuracy as input): mean abs error 86, max 200, leave-one-out 105.
   * Adding opponent rating or the result did not help (calibration/RESULTS.md).
   */
  gameRating: {
    ratingWeight: 0.694,
    accuracySlope: 38.84,
    accuracyPivot: 63.27,
    lossSlope: 0,
    lossPivot: 0.05,
    min: 100,
    max: 3500,
    roundTo: 50,
  },

  pass2: {
    /** Re-search moves that lost at least this much. */
    minLoss: 0.05,
    /** Re-search when the loss is within this fraction of a label boundary (0.2 → 0.10 ± 0.02). */
    boundaryMargin: 0.2,
    /** Candidate Great: played the best move and the second-best gap is at least this. */
    greatCandidateGap: 0.05,
    /** Candidate Brilliant: sacrifice and loss up to this. */
    brilliantCandidateMaxLoss: 0.06,
    /** Candidate Miss: opponent's previous move lost at least this. */
    missCandidateOpponentLoss: 0.07,
    /** Candidate Miss: expected points before my move at least this (kept at the old miss.winningAvailable − 0.1). */
    missCandidateMinExpected: 0.6,
  },
};

export type ScoringConfig = typeof SCORING_CONFIG;
