import { useCallback, useEffect, useRef, useState } from 'react';
import { errorSentence, fetchMonthly, monthsToFetch } from '../api/chesscom';
import type { ChessComApiGame } from '../shared/types';
import { applyCheck, CHECK_INTERVAL_MS, delayRange, formatDuration, rejectFound, startDelay, type DelayState } from './delay';
import { useStoredState } from './useStoredState';

function time(ms: number) {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function DelayTest({ username }: { username: string | null }) {
  const [state, setState] = useStoredState<DelayState | null>('stage1.delay', null);
  const [checking, setChecking] = useState(false);
  const [, tick] = useState(0);
  const busy = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const check = useCallback(async () => {
    const s = stateRef.current;
    if (!s || s.status !== 'waiting' || busy.current) return;
    busy.current = true;
    setChecking(true);
    const games: ChessComApiGame[] = [];
    let error: string | undefined;
    for (const { year, month } of monthsToFetch(new Date())) {
      const r = await fetchMonthly(s.username, year, month);
      if (r.ok) games.push(...r.data.games);
      else { error = errorSentence(r.error, s.username); break; }
    }
    const now = Date.now();
    const cur = stateRef.current;
    if (cur && cur.startedAt === s.startedAt) {
      setState(error ? { ...cur, lastError: error } : applyCheck(cur, games, now));
    }
    busy.current = false;
    setChecking(false);
  }, [setState]);

  const waiting = state?.status === 'waiting';

  // Check once a minute, immediately on start, and whenever the page becomes visible.
  useEffect(() => {
    if (!waiting) return;
    void check();
    const id = setInterval(() => void check(), CHECK_INTERVAL_MS);
    const clock = setInterval(() => tick((n) => n + 1), 1000);
    const onVis = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); clearInterval(clock); document.removeEventListener('visibilitychange', onVis); };
  }, [waiting, check]);

  // Keep the screen on while waiting, where the browser allows it.
  useEffect(() => {
    if (!waiting || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    const get = () => navigator.wakeLock.request('screen').then((l) => { lock = l; }).catch(() => undefined);
    void get();
    const onVis = () => { if (document.visibilityState === 'visible') void get(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); void lock?.release().catch(() => undefined); };
  }, [waiting]);

  const range = state?.found ? delayRange(state.found) : null;
  const nextIn = state?.lastCheckAt ? Math.max(0, Math.ceil((state.lastCheckAt + CHECK_INTERVAL_MS - Date.now()) / 1000)) : null;

  return (
    <section className="card" aria-labelledby="delay-h">
      <h2 id="delay-h"><span className="step">2</span> Publish delay</h2>
      <p className="muted">How long after a game ends does chess.com publish it? Finish a game, then tap Start straight away. Leave this page open; it checks once a minute.</p>

      {!state && (
        <button className="btn primary" disabled={!username} onClick={() => username && setState(startDelay(username, Date.now()))} data-testid="delay-start">
          Start
        </button>
      )}

      {state && (
        <div data-testid="delay-status">
          {state.status === 'waiting' && (
            <div className="waiting">
              <div className="pulse" aria-hidden />
              <div>
                <strong>Waiting for the game to appear…</strong>
                <div className="small muted">
                  Started {time(state.startedAt)} · {state.checks} check{state.checks === 1 ? '' : 's'}
                  {checking ? ' · checking now' : nextIn !== null ? ` · next in ${nextIn} s` : ''}
                </div>
                {state.lastError && <div className="small warn-text">{state.lastError} Will retry.</div>}
              </div>
            </div>
          )}

          {state.status === 'found' && state.found && range && (
            <div className="result" data-testid="delay-result">
              <div className="big">
                {range.min === undefined ? `≤ ${formatDuration(range.max)}` : `${formatDuration(range.min)} – ${formatDuration(range.max)}`}
              </div>
              <div className="muted">
                {range.min === undefined
                  ? 'The game was already published when you tapped Start.'
                  : 'The game appeared somewhere in this window after it ended.'}
              </div>
              <div className="small muted">
                vs {state.found.opponent} · ended {time(state.found.endTime * 1000)} · seen {time(state.found.seenAt)}
              </div>
            </div>
          )}

          {state.status === 'gave-up' && <p className="verdict warn">No new game appeared within 90 minutes.</p>}

          <div className="btn-row">
            {state.status === 'found' && <button className="btn" onClick={() => setState(rejectFound(state))}>Not this game</button>}
            <button className="btn" onClick={() => setState(null)} data-testid="delay-reset">
              {state.status === 'waiting' ? 'Stop' : 'Start over'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
