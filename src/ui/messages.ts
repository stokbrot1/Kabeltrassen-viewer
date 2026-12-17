/** Every plain sentence the account, games and sharing screens can show. No technical terms. */
import type { AddAccountResult, Incoming } from '../app/library';
import type { ApiErrorKind } from '../shared/types';
import { PASTE_MESSAGES } from './pasteText';

type AddError = Extract<AddAccountResult, { ok: false }>['error'];

/** Why adding an account failed. Keep them to one sentence each. */
export function addAccountSentence(error: AddError, username: string): string {
  switch (error) {
    case 'not-found':
      return `No player “${username.trim()}” on chess.com.`;
    case 'invalid':
      return 'Use 3–25 letters, numbers, - or _.';
    case 'duplicate':
      return 'Already added.';
    case 'rate-limited':
      return 'chess.com is busy. Try again in a minute.';
    case 'offline':
      return 'You are offline.';
    case 'blocked':
    case 'server':
    case 'bad-data':
      return 'Can’t reach chess.com right now.';
  }
}

/** Why an account's games did not load (account menu and Games screen). */
export function syncSentence(error: ApiErrorKind | undefined, username: string): string {
  switch (error) {
    case 'not-found':
      return `No player “${username}” on chess.com.`;
    case 'rate-limited':
      return `chess.com is busy (${username}).`;
    case 'offline':
      return `Offline (${username}).`;
    default:
      return `${username}: games didn’t load.`;
  }
}

export const UNUSABLE_SENTENCES: Record<Extract<Incoming, { kind: 'unusable' }>['reason'], string> = {
  image: 'That is a picture, not a game.',
  'not-a-game': PASTE_MESSAGES['not-pgn'],
  variant: PASTE_MESSAGES.variant,
  unfinished: 'This game isn’t finished yet.',
  illegal: PASTE_MESSAGES['illegal-move'],
  empty: PASTE_MESSAGES.empty,
  'not-found': 'Couldn’t find that game.',
};
