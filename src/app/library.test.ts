import { describe, expect, it } from 'vitest';
import type { Account } from '../shared/types';
import { boardSide, myAccountIn } from './library';

const acc = (id: string): Account => ({ id, username: id, addedAt: 0 });
const g = (w: string, b: string) => ({ white: { username: w }, black: { username: b } });

describe('boardSide', () => {
  const accounts = [acc('stokbrot'), acc('second')];
  it('uses the side my account played, case-insensitively', () => {
    expect(boardSide(g('StokBrot', 'x'), accounts, { kind: 'all' })).toBe('white');
    expect(boardSide(g('x', 'STOKBROT'), accounts, { kind: 'all' })).toBe('black');
  });
  it('uses the selected account when both played, White under All', () => {
    expect(boardSide(g('stokbrot', 'second'), accounts, { kind: 'all' })).toBe('white');
    expect(boardSide(g('stokbrot', 'second'), accounts, { kind: 'one', accountId: 'second' })).toBe('black');
    expect(boardSide(g('stokbrot', 'second'), accounts, { kind: 'one', accountId: 'stokbrot' })).toBe('white');
  });
  it('uses White when neither played', () => {
    expect(boardSide(g('a', 'b'), accounts, { kind: 'all' })).toBe('white');
  });
  it('finds my account in a game', () => {
    expect(myAccountIn(g('a', 'Second'), accounts)?.id).toBe('second');
  });
});
