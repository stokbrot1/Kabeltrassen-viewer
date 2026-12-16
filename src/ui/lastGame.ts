/** The last pasted game, kept in localStorage until real storage arrives (stage 4). */
const KEY = 'kibitz.lastPgn';

export function loadLastPgn(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveLastPgn(pgn: string): void {
  try {
    localStorage.setItem(KEY, pgn);
  } catch {
    /* storage blocked or full: keep it in memory only */
  }
}
