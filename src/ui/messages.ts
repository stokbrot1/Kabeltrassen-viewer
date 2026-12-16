/** Every plain sentence the account, games and sharing screens can show. No technical terms. */
import type { AddAccountResult, Incoming } from '../app/library';
import type { ApiErrorKind } from '../shared/types';
import { PASTE_MESSAGES } from './pasteText';

type AddError = Extract<AddAccountResult, { ok: false }>['error'];

/** Why adding an account failed. Keep them to one sentence each. */
export function addAccountSentence(error: AddError, username: string): string {
  switch (error) {
    case 'not-found':
      return `chess.com has no player called “${username.trim()}”. Check the spelling and try again.`;
    case 'invalid':
      return 'A chess.com username has 3 to 25 letters, numbers, dashes or underscores.';
    case 'duplicate':
      return 'That account is already added.';
    case 'rate-limited':
      return 'chess.com is busy right now. Please try again in a minute.';
    case 'offline':
      return 'You are offline. Connect to the internet to add your account.';
    case 'blocked':
    case 'server':
    case 'bad-data':
      return 'chess.com can’t be reached right now. Please try again in a moment.';
  }
}

/** Why an account's games did not load (account menu and Games screen). */
export function syncSentence(error: ApiErrorKind | undefined, username: string): string {
  switch (error) {
    case 'not-found':
      return `chess.com no longer finds “${username}”.`;
    case 'rate-limited':
      return `chess.com is busy, so ${username}’s games will load in a moment.`;
    case 'offline':
      return `You are offline, so ${username}’s newest games can’t load.`;
    default:
      return `${username}’s games couldn’t load just now.`;
  }
}

export const UNUSABLE_SENTENCES: Record<Extract<Incoming, { kind: 'unusable' }>['reason'], string> = {
  image: 'That is a picture, not a game: on chess.com tap Share and send the game or its link instead.',
  'not-a-game': PASTE_MESSAGES['not-pgn'],
  variant: PASTE_MESSAGES.variant,
  unfinished: 'This game isn’t finished yet. Once it is over, it can be reviewed.',
  illegal: PASTE_MESSAGES['illegal-move'],
  empty: PASTE_MESSAGES.empty,
  'not-found': 'That game link doesn’t lead to a game that can be found on chess.com.',
};
