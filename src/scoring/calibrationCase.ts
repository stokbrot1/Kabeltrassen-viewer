/**
 * Parser for calibration cases (calibration/games/*.md, format in
 * calibration/README.md). Used by scripts/calibrate.ts; not part of the app.
 */
import { LABELS, type Color, type Label } from '../shared/types';

export type SideNumbers = Partial<Record<Label | 'accuracy' | 'gameRating', number>>;

export interface CalibrationCase {
  pgn: string;
  chesscom: Record<Color, SideNumbers>;
  /** chess.com's label per ply, when given (undefined entries = unknown). */
  moveLabels?: (Label | undefined)[];
}

const ABBREV: Record<string, Label> = {
  br: 'brilliant', gr: 'great', be: 'best', ex: 'excellent', go: 'good', gd: 'good', bk: 'book',
  in: 'inaccuracy', mi: 'mistake', ms: 'miss', bl: 'blunder', fo: 'forced',
};

function toLabel(token: string): Label | undefined | null {
  const t = token.toLowerCase().replace(/[.,;]$/, '');
  if (t === '-' || t === '?') return undefined;
  if ((LABELS as readonly string[]).includes(t)) return t as Label;
  if (ABBREV[t]) return ABBREV[t];
  return null; // not a label token (move numbers, SAN, ...): ignored
}

function num(s: string | undefined): number | undefined {
  if (s === undefined) return undefined;
  const v = Number(s.replace(',', '.').replace('%', ''));
  return Number.isFinite(v) && s.trim() !== '-' ? v : undefined;
}

export function parseCalibrationCase(text: string): CalibrationCase {
  const src = text.replace(/\r\n?/g, '\n');
  const fence = /```[^\n]*\n([\s\S]*?)```/.exec(src);
  if (!fence?.[1]) throw new Error('no PGN block (put the PGN between two ``` lines)');
  const pgn = fence[1].trim();
  const rest = src.slice((fence.index ?? 0) + fence[0].length);
  const chesscom: Record<Color, SideNumbers> = { white: {}, black: {} };
  let moveLabels: (Label | undefined)[] | undefined;
  let inLabels = false;
  for (const raw of rest.split('\n')) {
    const line = raw.trim();
    if (inLabels) {
      for (const tok of line.split(/\s+/).filter(Boolean)) {
        const l = toLabel(tok);
        if (l !== null) (moveLabels ??= []).push(l);
      }
      continue;
    }
    const m = /^([a-z ]+):\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1]!.trim().toLowerCase();
    if (key === 'labels') {
      inLabels = true;
      const tail = m[2] ?? '';
      for (const tok of tail.split(/\s+/).filter(Boolean)) {
        const l = toLabel(tok);
        if (l !== null) (moveLabels ??= []).push(l);
      }
      continue;
    }
    const field = key === 'game rating' || key === 'rating' ? 'gameRating' : key;
    if (field !== 'accuracy' && field !== 'gameRating' && !(LABELS as readonly string[]).includes(field)) continue;
    const [w, b] = (m[2] ?? '').split(/\s+/);
    const wv = num(w);
    const bv = num(b);
    const f = field as keyof SideNumbers;
    if (wv !== undefined) chesscom.white[f] = wv;
    if (bv !== undefined) chesscom.black[f] = bv;
  }
  return moveLabels && moveLabels.some((l) => l !== undefined) ? { pgn, chesscom, moveLabels } : { pgn, chesscom };
}
