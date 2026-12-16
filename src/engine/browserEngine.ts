/**
 * Stockfish lite-single in a classic Web Worker, behind {@link UciSession}.
 * The engine file is served as a static file (see scripts/copy-engine.mjs).
 */
import { ENGINE_URL } from './engine';
import { ENGINE_OPTIONS } from './settings';
import { UciSession } from './uciSession';

export function createBrowserEngine(url: string = ENGINE_URL): UciSession {
  const worker = new Worker(url);
  let handler: (l: string) => void = () => undefined;
  let onError: (e: Error) => void = () => undefined;
  worker.onmessage = (ev: MessageEvent) => handler(typeof ev.data === 'string' ? ev.data : String(ev.data));
  worker.onerror = (ev: ErrorEvent) => {
    ev.preventDefault();
    onError(new Error(ev.message || 'engine failed to load'));
  };
  return new UciSession({
    send: (cmd) => worker.postMessage(cmd),
    onLine: (fn) => {
      handler = fn;
    },
    onError: (fn) => {
      onError = fn;
    },
    close: () => worker.terminate(),
  }, ENGINE_OPTIONS);
}
