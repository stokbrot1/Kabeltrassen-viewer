import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCalibrationCase } from './calibrationCase';

describe('calibration case format', () => {
  it('parses the reference case', () => {
    const c = parseCalibrationCase(readFileSync(new URL('../../calibration/games/001-reference.md', import.meta.url), 'utf8'));
    expect(c.pgn).toMatch(/^\[Event/);
    expect(c.chesscom.white).toMatchObject({ accuracy: 91.6, brilliant: 1, great: 2, best: 10, mistake: 1, miss: 0, blunder: 0, gameRating: 1450 });
    expect(c.chesscom.black).toMatchObject({ accuracy: 80.6, best: 8, mistake: 3, blunder: 1, gameRating: 1250 });
    expect(c.chesscom.white.excellent).toBeUndefined();
    expect(c.moveLabels).toBeUndefined();
  });
  it('accepts commas, percent signs, abbreviations and move numbers in labels', () => {
    const c = parseCalibrationCase('```\n1. e4 e5 *\n```\nAccuracy: 88,5% 70\nGame Rating: 900 -\nlabels: 1. bk book\n2. Best ? bl\n');
    expect(c.chesscom.white.accuracy).toBe(88.5);
    expect(c.chesscom.black.accuracy).toBe(70);
    expect(c.chesscom.white.gameRating).toBe(900);
    expect(c.chesscom.black.gameRating).toBeUndefined();
    expect(c.moveLabels).toEqual(['book', 'book', 'best', undefined, 'blunder']);
  });
  it('needs a PGN block', () => {
    expect(() => parseCalibrationCase('accuracy: 1 2')).toThrow(/PGN/);
  });
});
