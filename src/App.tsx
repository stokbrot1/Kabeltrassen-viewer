import { normaliseUsername } from './api/chesscom';
import { ApiCheck } from './stage1/ApiCheck';
import { DelayTest } from './stage1/DelayTest';
import { EngineBench } from './stage1/EngineBench';
import { useStoredState } from './stage1/useStoredState';

export function App() {
  const [raw, setRaw] = useStoredState('stage1.username', '');
  const username = normaliseUsername(raw);
  return (
    <div className="app">
      <header className="top">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={36} height={36} />
        <div>
          <h1>Kibitz</h1>
          <p className="muted small">Stage 1 · connection and engine check</p>
        </div>
      </header>
      <main>
        <section className="card">
          <label htmlFor="user" className="label">Your chess.com username</label>
          <input
            id="user"
            className="input"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            placeholder="e.g. stokbrot"
            data-testid="username"
          />
          {raw.trim() !== '' && !username && <p className="small warn-text">That is not a valid chess.com username.</p>}
        </section>
        <ApiCheck username={username} />
        <DelayTest username={username} />
        <EngineBench />
      </main>
      <footer className="small muted">
        Engine: <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a> (GPL-3.0, <a href={`${import.meta.env.BASE_URL}engine/Copying.txt`}>licence</a>) · build {__BUILD_TIME__}
      </footer>
    </div>
  );
}
