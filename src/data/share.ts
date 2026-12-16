/**
 * What the service worker stores (meta key {@link PENDING_SHARE_KEY}) when Android shares
 * something to the installed app. The library reads and deletes it on startup.
 */
export const PENDING_SHARE_KEY = 'pendingShare';

export type SharedFile =
  | { kind: 'text'; name: string; type: string; text: string }
  | { kind: 'image'; name: string; type: string }
  | { kind: 'other'; name: string; type: string };

export interface SharePayload {
  title?: string;
  text?: string;
  url?: string;
  files: SharedFile[];
  /** Unix ms when the service worker received it. */
  receivedAt: number;
}

/** Largest shared text file read (a PGN is a few KB). */
export const MAX_SHARED_TEXT = 1_000_000;

/** True when a shared file should be read as text (PGN or plain text). */
export function isTextFile(name: string, type: string): boolean {
  return /\.(pgn|txt)$/i.test(name) || /^text\//i.test(type) || /chess-pgn/i.test(type);
}

export function isImageFile(name: string, type: string): boolean {
  return /^image\//i.test(type) || /\.(png|jpe?g|gif|webp|heic|bmp)$/i.test(name);
}
