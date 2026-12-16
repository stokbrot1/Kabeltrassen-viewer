import { useState } from 'react';
import { errorSentence, fetchMonthly, fetchProfile, fetchStats, profileUrl } from '../api/chesscom';
import type { ApiErrorKind, ApiResult, ChessComProfile, ChessComStats } from '../shared/types';

const SHORT: Record<ApiErrorKind, string> = {
  'not-found': 'Not found',
  'rate-limited': 'Rate limited',
  blocked: 'Blocked',
  offline: 'Offline',
  server: 'Server error',
  'bad-data': 'Unexpected data',
};

type Row = { name: string; result?: ApiResult<unknown>; detail?: string };

function bestRating(s: ChessComStats): number | undefined {
  return s.chess_rapid?.last?.rating ?? s.chess_blitz?.last?.rating ?? s.chess_bullet?.last?.rating ?? s.chess_daily?.last?.rating;
}

export function ApiCheck({ username }: { username: string | null }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [profile, setProfile] = useState<{ avatar?: string; name: string; rating?: number } | null>(null);

  async function run() {
    if (!username) return;
    setRunning(true);
    setProfile(null);
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth() + 1;
    const out: Row[] = [{ name: 'Profile' }, { name: 'Ratings' }, { name: 'Games this month' }];
    setRows([...out]);

    const p = await fetchProfile(username);
    out[0] = { name: 'Profile', result: p };
    setRows([...out]);
    const s = await fetchStats(username);
    out[1] = { name: 'Ratings', result: s };
    setRows([...out]);
    const g = await fetchMonthly(username, y, m);
    out[2] = { name: 'Games this month', result: g, ...(g.ok ? { detail: `${g.data.games.length} game${g.data.games.length === 1 ? '' : 's'}` } : {}) };
    setRows([...out]);

    if (p.ok) {
      const pr: ChessComProfile = p.data;
      const rating = s.ok ? bestRating(s.data) : undefined;
      setProfile({ name: pr.username ?? username, ...(pr.avatar ? { avatar: pr.avatar } : {}), ...(rating ? { rating } : {}) });
    }
    setRunning(false);
  }

  const done = rows.length === 3 && rows.every((r) => r.result);
  const anyOk = rows.some((r) => r.result?.ok);
  const failed = rows.map((r) => r.result).find((r) => r && !r.ok);
  const firstError = failed && !failed.ok ? failed.error : undefined;
  const allBlocked = done && rows.every((r) => r.result && !r.result.ok && r.result.error === 'blocked');
  const verdict = !done
    ? null
    : anyOk
      ? { cls: 'good', text: 'Direct access works from this page. No proxy is needed.' }
      : allBlocked
        ? { cls: 'bad', text: 'Blocked: this browser cannot read chess.com directly. A proxy would be needed.' }
        : { cls: 'warn', text: 'chess.com answered, but not with data. See the rows above.' };

  return (
    <section className="card" aria-labelledby="api-h">
      <h2 id="api-h"><span className="step">1</span> chess.com connection</h2>
      <p className="muted">Calls the three chess.com addresses the app needs, directly from this page.</p>
      <button className="btn primary" onClick={run} disabled={!username || running} data-testid="api-run">
        {running ? 'Checking…' : 'Check connection'}
      </button>
      {rows.length > 0 && (
        <ul className="rows" data-testid="api-rows">
          {rows.map((r) => (
            <li key={r.name}>
              <span className={`dot ${!r.result ? 'pending' : r.result.ok ? 'ok' : 'fail'}`} aria-hidden />
              <span className="row-name">{r.name}</span>
              <span className="row-val">
                {!r.result
                  ? '…'
                  : r.result.ok
                    ? `OK · ${r.result.ms} ms${r.detail ? ` · ${r.detail}` : ''}`
                    : `${SHORT[r.result.error]}${r.result.status ? ` (${r.result.status})` : ''}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {profile && (
        <div className="profile" data-testid="api-profile">
          {profile.avatar ? <img src={profile.avatar} alt="" width={44} height={44} /> : <div className="avatar-ph" aria-hidden>{profile.name[0]?.toUpperCase()}</div>}
          <div>
            <strong>{profile.name}</strong>
            {profile.rating !== undefined && <span className="muted"> · {profile.rating}</span>}
          </div>
        </div>
      )}
      {verdict && <p className={`verdict ${verdict.cls}`} data-testid="api-verdict">{verdict.text}</p>}
      {done && firstError && <p className="small" data-testid="api-error-sentence">{errorSentence(firstError, username ?? undefined)}</p>}
      {allBlocked && username && (
        <p className="small muted">
          To see why, open <a href={profileUrl(username)} target="_blank" rel="noreferrer">the chess.com address</a> in a new tab. If it shows a
          “Just a moment” check, chess.com’s bot protection is blocking it; if it shows data, the browser is blocking it.
        </p>
      )}
      <p className="small muted">Page address: {location.origin}</p>
    </section>
  );
}
