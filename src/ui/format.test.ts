import { describe, expect, it } from 'vitest';
import { formatGameDate, formatTimeControl, outcomeFor } from './format';

describe('formatTimeControl', () => {
  it('formats live, increment and daily controls', () => {
    expect(formatTimeControl('600')).toBe('10 min');
    expect(formatTimeControl('180+2')).toBe('3|2');
    expect(formatTimeControl('60')).toBe('1 min');
    expect(formatTimeControl('30')).toBe('30 s');
    expect(formatTimeControl('90')).toBe('1.5 min');
    expect(formatTimeControl('1/86400')).toBe('1 day');
    expect(formatTimeControl('1/259200')).toBe('3 days');
    expect(formatTimeControl(undefined)).toBe('');
    expect(formatTimeControl('-')).toBe('');
  });
});

describe('formatGameDate', () => {
  const now = new Date(2026, 11, 16, 15, 0);
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).getTime() / 1000;
  it('says today and yesterday by calendar day', () => {
    expect(formatGameDate(at(2026, 11, 16, 0), now)).toBe('Today');
    expect(formatGameDate(at(2026, 11, 15, 23), now)).toBe('Yesterday');
  });
  it('shows a short date otherwise, with the year only for other years', () => {
    expect(formatGameDate(at(2026, 11, 5), now, 'en-US')).toBe('Dec 5');
    expect(formatGameDate(at(2025, 11, 5), now, 'en-US')).toBe('Dec 5, 2025');
    expect(formatGameDate(undefined, now)).toBe('');
  });
});

describe('outcomeFor', () => {
  it('reads the result from one side', () => {
    expect(outcomeFor('1-0', 'white')).toBe('won');
    expect(outcomeFor('1-0', 'black')).toBe('lost');
    expect(outcomeFor('0-1', 'black')).toBe('won');
    expect(outcomeFor('1/2-1/2', 'white')).toBe('draw');
    expect(outcomeFor('*', 'white')).toBe('unknown');
  });
});
