/** Plain names for the puzzle themes the app shows. Order = priority when a puzzle has several. */
const NAMES: Array<[string, string]> = [
  ['mateIn1', 'Mate in 1'],
  ['mateIn2', 'Mate in 2'],
  ['mateIn3', 'Mate in 3'],
  ['mateIn4', 'Mate in 4'],
  ['mateIn5', 'Mate in 5'],
  ['smotheredMate', 'Smothered mate'],
  ['backRankMate', 'Back-rank mate'],
  ['doubleCheck', 'Double check'],
  ['fork', 'Fork'],
  ['pin', 'Pin'],
  ['skewer', 'Skewer'],
  ['discoveredAttack', 'Discovered attack'],
  ['hangingPiece', 'Hanging piece'],
  ['trappedPiece', 'Trapped piece'],
  ['deflection', 'Deflection'],
  ['attraction', 'Attraction'],
  ['sacrifice', 'Sacrifice'],
  ['intermezzo', 'In-between move'],
  ['clearance', 'Clearance'],
  ['interference', 'Interference'],
  ['xRayAttack', 'X-ray attack'],
  ['capturingDefender', 'Remove the defender'],
  ['zugzwang', 'Zugzwang'],
  ['promotion', 'Promotion'],
  ['advancedPawn', 'Advanced pawn'],
  ['exposedKing', 'Exposed king'],
  ['quietMove', 'Quiet move'],
  ['defensiveMove', 'Defence'],
  ['mate', 'Checkmate'],
  ['endgame', 'Endgame'],
  ['middlegame', 'Middlegame'],
  ['opening', 'Opening'],
];

/** Themes kept in the puzzle files. */
export const KEPT_THEMES: readonly string[] = NAMES.map(([k]) => k);

const MAP = new Map(NAMES);

/** The one theme name to show, or undefined when none of the puzzle's themes has a name. */
export function themeName(themes: readonly string[]): string | undefined {
  for (const [key, name] of NAMES) if (themes.includes(key)) return name;
  return undefined;
}

export function hasThemeName(theme: string): boolean {
  return MAP.has(theme);
}
