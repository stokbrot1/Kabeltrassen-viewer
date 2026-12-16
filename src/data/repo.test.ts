import { describe, expect, it } from 'vitest';
import type { GameReport, PlayerSummary } from '../shared/types';
import { memoryAdapter } from './memory';
import { createRepo } from './repo';

const side = (accuracy: number): PlayerSummary => ({ accuracy, counts: {} as PlayerSummary['counts'], gameRating: 0, moveCount: 0 });
const report = (gameId: string, complete = true): GameReport => ({ gameId, moves: [], positions: [], white: side(90), black: side(80), progress: complete ? 1 : 0.5, complete, scoringVersion: 1 });

describe('repo', () => {
  it('stores reports and keeps a small reviewed index of finished ones', async () => {
    const repo = createRepo(memoryAdapter());
    let calls = 0;
    repo.onReportsChanged(() => calls++);
    await repo.putReport(report('a', false), false);
    expect(await repo.reviewedIndex()).toEqual({});
    await repo.putReport(report('a'), true);
    expect(await repo.reviewedIndex()).toEqual({ a: { white: 90, black: 80, scoringVersion: 1 } });
    expect((await repo.getReport('a'))?.deep).toBe(true);
    expect(calls).toBe(2);
  });

  it('re-keys a report and follows the alias for later reads and writes', async () => {
    const repo = createRepo(memoryAdapter());
    await repo.putReport(report('pgn:1'), false);
    await repo.rekeyReport('pgn:1', 'https://www.chess.com/game/live/1');
    expect(await repo.reviewedIndex()).toEqual({ 'https://www.chess.com/game/live/1': { white: 90, black: 80, scoringVersion: 1 } });
    expect((await repo.getReport('pgn:1'))?.gameId).toBe('https://www.chess.com/game/live/1');
    // An analysis still running under the old id saves to the new one.
    await repo.putReport(report('pgn:1'), true);
    const r = await repo.getReport('https://www.chess.com/game/live/1');
    expect(r?.deep).toBe(true);
    expect(Object.keys(await repo.reviewedIndex())).toEqual(['https://www.chess.com/game/live/1']);
  });

  it('reads the pending share once', async () => {
    const kv = memoryAdapter();
    const repo = createRepo(kv);
    await kv.put('meta', 'pendingShare', { text: 'x', files: [], receivedAt: 1 });
    expect((await repo.takePendingShare())?.text).toBe('x');
    expect(await repo.takePendingShare()).toBeUndefined();
  });

  it('saves and deletes games in one batch, persists selection and accounts', async () => {
    const repo = createRepo(memoryAdapter());
    const g = { id: 'g1', pgn: '', white: { username: 'a' }, black: { username: 'b' }, result: '1-0' as const, myAccounts: [], source: 'paste' as const };
    await repo.saveGames([g, { ...g, id: 'g2' }]);
    await repo.saveGames([], ['g1']);
    expect((await repo.listGames()).map((x) => x.id)).toEqual(['g2']);
    await repo.setSelection({ kind: 'one', accountId: 'a' });
    expect(await repo.getSelection()).toEqual({ kind: 'one', accountId: 'a' });
    await repo.putAccount({ id: 'b', username: 'B', addedAt: 2 });
    await repo.putAccount({ id: 'a', username: 'A', addedAt: 1 });
    expect((await repo.listAccounts()).map((a) => a.id)).toEqual(['a', 'b']);
  });
});
