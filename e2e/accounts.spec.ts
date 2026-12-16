import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { makeMonthly, REFERENCE_END_TIME } from '../src/shared/fixtures/apiMonthly';
import { REFERENCE_PGN } from '../src/shared/fixtures/referenceGame';

/** A short game the second account plays as Black (and wins), newer than the reference game. */
const SECOND_END_TIME = REFERENCE_END_TIME + 5 * 86400;
const SECOND_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.10"]
[White "quietpawn"]
[Black "SecondAcct"]
[Result "0-1"]
[WhiteElo "912"]
[BlackElo "954"]
[TimeControl "180+2"]
[Termination "SecondAcct won by checkmate"]

1. f3 e5 2. g4 Qh4# 0-1
`;

interface Player {
  username: string;
  avatar?: string;
  rating: number;
  games: ReturnType<typeof makeMonthly>['games'];
}

const PLAYERS: Record<string, Player> = {
  stokbrot: { username: 'stokbrot', rating: 707, games: makeMonthly().games },
  secondacct: {
    username: 'SecondAcct',
    rating: 954,
    games: [
      {
        url: 'https://www.chess.com/game/live/100000000002',
        pgn: SECOND_PGN,
        time_control: '180+2',
        end_time: SECOND_END_TIME,
        rated: true,
        uuid: '00000000-0000-0000-0000-000000000002',
        initial_setup: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        time_class: 'blitz',
        rules: 'chess',
        white: { username: 'quietpawn', rating: 912, result: 'checkmated' },
        black: { username: 'SecondAcct', rating: 954, result: 'win' },
      },
    ],
  },
};

const CORS = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, headers: CORS, body: JSON.stringify(body) });
}

/** Mocks the public chess.com API for the players above; `override` can answer first. */
async function mockApi(page: Page, override?: (route: Route, user: string, rest: string) => Promise<boolean> | boolean) {
  await page.route('https://api.chess.com/pub/player/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/pub\/player\//, '');
    const [user = '', ...restParts] = path.split('/');
    const rest = restParts.join('/');
    if (override && (await override(route, user.toLowerCase(), rest))) return;
    const p = PLAYERS[user.toLowerCase()];
    if (!p) return json(route, { code: 0, message: 'User not found.' }, 404);
    if (rest === '') return json(route, { username: p.username, player_id: 1, status: 'basic', joined: 1700000000, last_online: SECOND_END_TIME, ...(p.avatar ? { avatar: p.avatar } : {}) });
    if (rest === 'stats') return json(route, { chess_rapid: { last: { rating: p.rating, date: SECOND_END_TIME } } });
    if (rest === 'games/archives') {
      const now = new Date();
      const cur = `https://api.chess.com/pub/player/${user}/games/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const dec = `https://api.chess.com/pub/player/${user}/games/2026/12`;
      return json(route, { archives: cur === dec ? [dec] : [dec, cur] });
    }
    if (/^games\/\d{4}\/\d{2}$/.test(rest)) return json(route, { games: p.games });
    return json(route, { code: 0, message: 'Not found' }, 404);
  });
}

async function addFirstAccount(page: Page, username: string) {
  await page.getByTestId('first-open-username').fill(username);
  await page.getByTestId('first-open-submit').click();
}

async function noHorizontalScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

async function pasteFromClipboard(page: Page, context: BrowserContext, text: string) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.getByTestId('paste-button').click();
}

test('first open: username, profile, then the newest game is reviewed', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByTestId('first-open')).toHaveAttribute('data-state', 'idle');
  expect(await noHorizontalScroll(page)).toBe(true);
  await addFirstAccount(page, 'stokbrot');
  // The newest game's Summary opens by itself.
  await expect(page.getByTestId('summary')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('player-white')).toContainText('stokbrot');
  await expect(page.locator('[data-testid=summary][data-complete=true]')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('account-button')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('a finished review shows its accuracy in the games list', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await addFirstAccount(page, 'stokbrot');
  await expect(page.locator('[data-testid=summary][data-complete=true]')).toBeVisible({ timeout: 90_000 });
  await page.getByTestId('games-tab').click();
  await expect(page.getByTestId('game-row').first().getByTestId('game-accuracy')).toHaveText(/^\d{1,3}\.\d$/);
});

test('an unknown username gets one sentence', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await addFirstAccount(page, 'nobodyhere');
  await expect(page.getByTestId('first-open-error')).toHaveText(/No player “nobodyhere”/);
  await expect(page.getByTestId('first-open')).toBeVisible();
});

test('a busy chess.com gets one sentence and Paste stays available', async ({ page }) => {
  await mockApi(page, (route, _user, rest) => (rest === '' ? json(route, {}, 429).then(() => true) : false));
  await page.goto('/');
  await addFirstAccount(page, 'stokbrot');
  await expect(page.getByTestId('first-open-error')).toHaveText('chess.com is busy. Try again in a minute.', { timeout: 45_000 });
  await expect(page.getByTestId('paste-button')).toBeVisible();
});

test('an unreachable chess.com gets one sentence and Paste stays available', async ({ page }) => {
  await mockApi(page, (route) => route.abort('failed').then(() => true));
  await page.goto('/');
  await addFirstAccount(page, 'stokbrot');
  await expect(page.getByTestId('first-open-error')).toHaveText(/Can’t reach chess.com/);
  await expect(page.getByTestId('first-open-error')).not.toContainText(/Failed|TypeError|fetch/);
  await expect(page.getByTestId('paste-button')).toBeVisible();
});

test('a pasted game opens before any account exists', async ({ page, context }) => {
  await mockApi(page);
  await page.goto('/');
  await pasteFromClipboard(page, context, REFERENCE_PGN);
  await expect(page.getByTestId('summary')).toBeVisible();
  await expect(page.getByTestId('player-white')).toContainText('stokbrot');
});

test('two accounts: switching, games list, board side and removing', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await addFirstAccount(page, 'stokbrot');
  await expect(page.getByTestId('summary')).toBeVisible({ timeout: 10_000 });

  // Add the second account from the sheet; it becomes the selection.
  await page.getByTestId('account-button').click();
  await expect(page.getByTestId('account-sheet')).toBeVisible();
  await page.getByTestId('add-account').click();
  await page.getByTestId('add-account-username').fill('secondacct');
  await page.getByTestId('add-account-submit').click();
  await expect(page.getByTestId('account-sheet')).toHaveCount(0);
  await expect(page.getByTestId('account-button')).toHaveAttribute('data-selected', 'secondacct');

  // Games for the second account only: the short game, played as Black.
  await page.getByTestId('games-tab').click();
  await expect(page).toHaveURL(/#games$/);
  const rows = page.getByTestId('game-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().getByTestId('game-opponent')).toHaveText('quietpawn');
  await expect(rows.first().getByTestId('game-result')).toHaveText('Won');
  await expect(rows.first().getByTestId('game-tc')).toHaveText('3|2');
  await expect(rows.first().getByTestId('game-date')).not.toBeEmpty();
  expect(await noHorizontalScroll(page)).toBe(true);

  await rows.first().click();
  await expect(page).not.toHaveURL(/#games/);
  await expect(page.getByTestId('player-black')).toContainText('SecondAcct');
  await page.getByTestId('start-review').click();
  await expect(page.getByTestId('review')).toHaveAttribute('data-orientation', 'black');
  await page.goBack();
  await expect(page.getByTestId('summary')).toBeVisible();

  // All accounts: both games, newest first, each with the account that played it.
  await page.getByTestId('account-button').click();
  await page.getByTestId('account-all').click();
  await expect(page.getByTestId('account-button')).toHaveAttribute('data-selected', 'all');
  await page.getByTestId('games-tab').click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByTestId('game-opponent')).toHaveText('quietpawn');
  await expect(rows.nth(0).getByTestId('game-account')).toContainText('SecondAcct');
  await expect(rows.nth(1).getByTestId('game-opponent')).toHaveText('fahadkhan1059');
  await expect(rows.nth(1).getByTestId('game-account')).toContainText('stokbrot');
  await expect(rows.nth(1).getByTestId('game-result')).toHaveText('Won');
  await expect(rows.nth(1).getByTestId('game-tc')).toHaveText('10 min');

  // The first account's game shows the board from White.
  await page.getByTestId('account-button').click();
  await page.getByTestId('account-stokbrot').click();
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await page.getByTestId('start-review').click();
  await expect(page.getByTestId('review')).toHaveAttribute('data-orientation', 'white');
  await page.goBack();

  // Remove the second account (with a confirmation).
  await page.getByTestId('account-button').click();
  await page.getByTestId('remove-secondacct').click();
  await expect(page.getByTestId('remove-confirm-secondacct')).toBeVisible();
  await page.getByTestId('remove-yes-secondacct').click();
  await expect(page.getByTestId('account-secondacct')).toHaveCount(0);
  await expect(page.getByTestId('account-stokbrot')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
});
