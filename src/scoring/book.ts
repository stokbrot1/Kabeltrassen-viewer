/**
 * Opening book lookup. Data: lichess-org/chess-openings (CC0), compiled by
 * scripts/build-openings.ts into openings.json.
 *
 * Keys are a 53-bit hash (cyrb53, base 36) of the EPD (first four FEN fields
 * as chess.js writes them). With about 8,000 positions the chance that any
 * game position falsely matches is about 1 in 10^12 per lookup, and Book also
 * needs every earlier move to be book, so this is safe and keeps the file small.
 */
interface OpeningsData {
  names: string[];
  book: Record<string, number>;
}

/**
 * The data (about 300 KB) is its own chunk, so it is not part of the app's first download.
 * Everything that labels moves (buildReport, selectPass2) runs only after `loadBook()`.
 */
let DATA: OpeningsData | null = null;
let loading: Promise<void> | null = null;

export function loadBook(): Promise<void> {
  loading ??= import('./openings.json').then(
    (m) => {
      DATA = m.default as OpeningsData;
    },
    (e: unknown) => {
      loading = null;
      throw e;
    },
  );
  return loading;
}

/** True once `loadBook()` has finished. */
export function bookLoaded(): boolean {
  return DATA !== null;
}

/** cyrb53 string hash (public domain), 53 bits. */
export function hash53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function epdOf(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function bookKey(fen: string): string {
  return hash53(epdOf(fen)).toString(36);
}

/** Opening name if the position is in the book, else undefined. */
export function bookName(fen: string): string | undefined {
  if (!DATA) throw new Error('opening book not loaded: await loadBook() first');
  const i = DATA.book[bookKey(fen)];
  return i === undefined ? undefined : DATA.names[i];
}
