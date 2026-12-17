import { useEffect, useState } from 'react';
import { analysePosition } from '../../app/engineService';
import { isAbortError } from '../../engine/pool';
import type { PositionEval } from '../../shared/types';

export type EvalState = { status: 'idle' } | { status: 'loading'; fen: string } | { status: 'done'; fen: string; eval: PositionEval } | { status: 'failed'; fen: string };

/** Results kept for this visit, so stepping back and forth in a line does not search again. */
export type EvalCache = Map<string, PositionEval>;

/** A finished result from the cache, if there is one. */
export function cachedEval(cache: EvalCache, fen: string, nodes: number): PositionEval | undefined {
  return cache.get(`${nodes}|${fen}`);
}

/**
 * Evaluates `fen` with `nodes` whenever it changes (null = nothing to evaluate).
 * The previous search is aborted when the position changes or the component unmounts.
 */
export function useEngineEval(fen: string | null, nodes: number, cache: EvalCache): EvalState {
  const [state, setState] = useState<EvalState>({ status: 'idle' });
  const key = fen ? `${nodes}|${fen}` : null;
  const cached = key ? cache.get(key) : undefined;

  useEffect(() => {
    if (!fen || !key || cache.has(key)) return;
    const ac = new AbortController();
    setState({ status: 'loading', fen });
    analysePosition(fen, nodes, ac.signal)
      .then((e) => {
        cache.set(key, e);
        if (!ac.signal.aborted) setState({ status: 'done', fen, eval: e });
      })
      .catch((err: unknown) => {
        if (ac.signal.aborted || isAbortError(err)) return;
        setState({ status: 'failed', fen });
      });
    return () => ac.abort();
  }, [fen, key, nodes, cache]);

  if (!fen) return { status: 'idle' };
  if (cached) return { status: 'done', fen, eval: cached };
  if (state.status !== 'idle' && state.fen === fen) return state;
  return { status: 'loading', fen };
}
