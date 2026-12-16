import { expect, test, type Page } from '@playwright/test';
import { makeMonthly } from '../src/shared/fixtures/apiMonthly';

const API = 'https://api.chess.com/pub/player/**';

async function mockApi(page: Page, opts: { status?: number; recentGame?: boolean } = {}) {
  await page.route(API, async (route) => {
    const url = route.request().url();
    const cors = { 'access-control-allow-origin': '*' };
    if (opts.status && opts.status !== 200) return route.fulfill({ status: opts.status, headers: cors, body: '{}' });
    if (url.includes('/games/')) {
      const m = makeMonthly();
      if (opts.recentGame) m.games[0]!.end_time = Math.floor(Date.now() / 1000) - 40;
      return route.fulfill({ json: m, headers: cors });
    }
    if (url.endsWith('/stats')) return route.fulfill({ json: { chess_rapid: { last: { rating: 707, date: 0 } } }, headers: cors });
    return route.fulfill({ json: { username: 'stokbrot', avatar: undefined }, headers: cors });
  });
}

test('API check reports direct access and shows the profile', async ({ page }) => {
  await mockApi(page);
  await page.goto('/#check');
  await page.getByTestId('username').fill('StokBrot');
  await page.getByTestId('api-run').click();
  await expect(page.getByTestId('api-verdict')).toContainText('No proxy is needed');
  await expect(page.getByTestId('api-profile')).toContainText('707');
  await expect(page.getByTestId('api-rows')).toContainText('1 game');
});

test('wrong username shows one plain sentence', async ({ page }) => {
  await mockApi(page, { status: 404 });
  await page.goto('/#check');
  await page.getByTestId('username').fill('nobody_here');
  await page.getByTestId('api-run').click();
  await expect(page.getByTestId('api-rows')).toContainText('Not found (404)');
  await expect(page.getByTestId('api-error-sentence')).toHaveText('chess.com has no player called “nobody_here”.');
});

test('blocked requests are reported as blocked', async ({ page }) => {
  await page.route(API, (r) => r.abort('failed'));
  await page.goto('/#check');
  await page.getByTestId('username').fill('stokbrot');
  await page.getByTestId('api-run').click();
  await expect(page.getByTestId('api-verdict')).toContainText('A proxy would be needed');
});

test('delay test finds a just-finished game', async ({ page }) => {
  await mockApi(page, { recentGame: true });
  await page.goto('/#check');
  await page.getByTestId('username').fill('stokbrot');
  await page.getByTestId('delay-start').click();
  await expect(page.getByTestId('delay-result')).toContainText('already published');
  await expect(page.getByTestId('delay-result')).toContainText('fahadkhan1059');
  // survives a reload
  await page.reload();
  await expect(page.getByTestId('delay-result')).toBeVisible();
});

test('engine analyses one position in a worker', async ({ page }) => {
  await page.goto('/#check');
  await page.getByTestId('eng-single').click();
  await expect(page.getByTestId('eng-single-ms')).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId('eng-estimate')).toContainText('s');
});

test('no horizontal scrolling', async ({ page }) => {
  await page.goto('/#check');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
