import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getRepo } from '../../data/repo';
import { loadIndex, loadTree, type OpeningIndexEntry } from '../../train/openingSource';
import { dueKeys, freshOpeningState, loadOpeningState, newLeft, OPENING_KEY, progress } from '../../train/openingState';
import { enumerateLines, myKeys, type Line } from '../../train/openingTree';
import type { Color } from '../../shared/types';
import type { OpeningState, OpeningTree } from '../../train/types';
import { BackIcon } from '../review/icons';
import { OpeningRun, type RunEntry, type RunMode } from './OpeningRun';

type View = { kind: 'list' } | { kind: 'detail'; id: string } | { kind: 'run'; mode: RunMode; ids: string[]; key: number };

/** Opening list → one opening → learn a new line or practise what is due. */
export function OpeningScreen({ onBack, onPlay, now = Date.now }: { onBack(): void; onPlay?(fen: string, side: Color): void; now?: () => number }) {
  const repo = useMemo(() => getRepo(), []);
  const [index, setIndex] = useState<OpeningIndexEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [st, setSt] = useState<OpeningState>(freshOpeningState());
  const [loaded, setLoaded] = useState(false);
  const [trees, setTrees] = useState<Record<string, { tree: OpeningTree; lines: Line[] }>>({});
  const [view, setView] = useState<View>({ kind: 'list' });
  const stRef = useRef(st);
  const runKey = useRef(0);

  const ensure = useCallback(async (id: string) => {
    const t = await loadTree(id);
    if (!t) throw new Error(id);
    const lines = enumerateLines(t);
    setTrees((c) => (c[id] ? c : { ...c, [id]: { tree: t, lines } }));
    return { tree: t, lines };
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [idx, s] = await Promise.all([loadIndex(), loadOpeningState(repo)]);
        if (!live) return;
        stRef.current = s;
        setSt(s);
        setIndex(idx);
        setLoaded(true);
        // Started openings show their progress in the list.
        await Promise.all(Object.keys(s.learned).filter((id) => (s.learned[id] ?? []).length).map((id) => ensure(id).catch(() => null)));
      } catch {
        if (live) setError(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [ensure, repo]);

  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const onSave = useCallback(
    (s: OpeningState) => {
      stRef.current = s;
      setSt(s);
      // One write after the other, so an older state can never land last.
      chain.current = chain.current.then(() => repo.setTrain(OPENING_KEY, s)).catch(() => undefined);
    },
    [repo],
  );

  const open = async (id: string) => {
    try {
      await ensure(id);
      setError(false);
      setView({ kind: 'detail', id });
    } catch {
      setError(true);
    }
  };

  const run = async (mode: RunMode, ids: string[]) => {
    try {
      const ok = (await Promise.allSettled(ids.map((i) => ensure(i)))).flatMap((r, k) => (r.status === 'fulfilled' ? [ids[k]!] : []));
      if (!ok.length) throw new Error('none');
      ids = ok;
      setError(false);
      setView({ kind: 'run', mode, ids, key: ++runKey.current });
    } catch {
      setError(true);
    }
  };

  const t0 = now();
  const startedIds = Object.keys(st.learned).filter((id) => (st.learned[id] ?? []).length > 0 && !!trees[id]);
  const dueOf = (id: string): number => {
    const e = trees[id];
    return e ? dueKeys(st, myKeys(e.lines), t0).length : 0;
  };
  const dueAll = startedIds.reduce((a, id) => a + dueOf(id), 0);

  if (view.kind === 'run') {
    const entries: RunEntry[] = view.ids.flatMap((id) => (trees[id] ? [trees[id]!] : []));
    return (
      <OpeningRun
        key={view.key}
        mode={view.mode}
        entries={entries}
        initial={stRef.current}
        onSave={onSave}
        onPlay={onPlay}
        now={now}
        onExit={() => setView(view.ids.length === 1 ? { kind: 'detail', id: view.ids[0]! } : { kind: 'list' })}
      />
    );
  }

  if (view.kind === 'detail') {
    const id = view.id;
    const e = trees[id];
    const meta = index?.find((x) => x.id === id);
    if (!e || !meta) return null;
    const p = progress(st, e.lines);
    const learnedIds = st.learned[id] ?? [];
    const learnedLines = e.lines.filter((l) => learnedIds.includes(l.id)).length;
    const allLearned = learnedLines >= e.lines.length;
    const left = newLeft(st, t0);
    const due = dueOf(id);
    return (
      <div className="tr tr-home" data-testid="opening-detail" data-opening={id}>
        <header className="tr-header">
          <button type="button" className="kz-icon-btn" onClick={() => setView({ kind: 'list' })} aria-label="Back" data-testid="opening-detail-back">
            <BackIcon />
          </button>
          <h1 className="rv-heading">{meta.name}</h1>
          <span />
        </header>
        <section className="rv-card tr-card tr-open-card">
          <p className="rv-text">{e.tree.idea}</p>
          <ul className="tr-ideas">
            {e.tree.keyIdeas.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
          <p className="rv-text rv-muted" data-testid="opening-progress">
            {p.learned}/{p.total} positions learned · {learnedLines}/{e.lines.length} lines
          </p>
          <div className="rv-actions tr-open-actions">
            <button type="button" className="kz-btn kz-btn-primary rv-action" disabled={allLearned || left <= 0} onClick={() => void run('learn', [id])} data-testid="opening-learn">
              {learnedLines === 0 ? 'Learn this opening' : 'Learn a new line'}
            </button>
            {due > 0 || learnedLines === 0 ? (
              <button type="button" className="kz-btn kz-btn-quiet rv-action" disabled={due === 0} onClick={() => void run('practise', [id])} data-testid="opening-practise">
                {due ? `Practise · ${due} due` : 'Practise'}
              </button>
            ) : (
              <button type="button" className="kz-btn kz-btn-quiet rv-action" onClick={() => void run('repeat', [id])} data-testid="opening-repeat">
                Repeat
              </button>
            )}
          </div>
          {!allLearned && left <= 0 && <p className="rv-text rv-muted" data-testid="opening-limit">That is enough new lines for today.</p>}
        </section>
      </div>
    );
  }

  const group = (color: 'white' | 'black') => (index ?? []).filter((o) => o.color === color && !o.trap);
  const traps = (index ?? []).filter((o) => o.trap);
  const row = (o: OpeningIndexEntry) => {
    const e = trees[o.id];
    const learned = !!e && e.lines.some((l) => (st.learned[o.id] ?? []).includes(l.id));
    const p = e && learned ? progress(st, e.lines) : null;
    return (
      <button key={o.id} type="button" className="tr-row" onClick={() => void open(o.id)} data-testid={`opening-row-${o.id}`}>
        <span className="tr-row-main">
          <span className="tr-row-name">{o.name}</span>
          <span className="tr-row-start">{o.trap ? `${o.color === 'white' ? 'White' : 'Black'} · ${o.start}` : o.start}</span>
        </span>
        <span className="tr-row-prog">{p ? `${p.learned}/${p.total}` : 'New'}</span>
      </button>
    );
  };

  return (
    <div className="tr tr-home" data-testid="openings">
      <header className="tr-header">
        <button type="button" className="kz-icon-btn" onClick={onBack} aria-label="Back" data-testid="openings-back">
          <BackIcon />
        </button>
        <h1 className="rv-heading">Openings</h1>
        <span />
      </header>
      {error && <p className="rv-text" data-testid="openings-error">Couldn’t load the openings. Check your connection.</p>}
      {!error && !loaded && <p className="rv-text rv-muted">Loading…</p>}
      {loaded && (
        <>
          {dueAll > 0 && (
            <button type="button" className="kz-btn kz-btn-primary tr-practise-all" onClick={() => void run('practise', startedIds)} data-testid="openings-practise">
              Practise · {dueAll} due
            </button>
          )}
          <h2 className="tr-group">Play White</h2>
          <div className="tr-rows">{group('white').map(row)}</div>
          <h2 className="tr-group">Play Black</h2>
          <div className="tr-rows">{group('black').map(row)}</div>
          {traps.length > 0 && (
            <>
              <h2 className="tr-group">Traps</h2>
              <div className="tr-rows">{traps.map(row)}</div>
            </>
          )}
        </>
      )}
    </div>
  );
}
