import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { makeMonthly } from '../src/shared/fixtures/apiMonthly';
import { REFERENCE_PGN } from '../src/shared/fixtures/referenceGame';

// The share target and offline reopen need the real service worker.
test.use({ serviceWorkers: 'allow' });

const ACCOUNT = 'stokbrot';
const CORS = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };

/** Mocks the public chess.com API: one account, the reference game in every month. */
async function mockApi(context: BrowserContext) {
  await context.route('https://api.chess.com/pub/player/**', async (route) => {
    const path = new URL(route.request().url()).pathname.toLowerCase();
    const body =
      /\/games\/\d{4}\/\d{2}$/.test(path) ? makeMonthly()
      : path.endsWith('/stats') ? { chess_rapid: { last: { rating: 707, date: 1796493600 } } }
      : path === `/pub/player/${ACCOUNT}` ? { username: ACCOUNT, url: `https://www.chess.com/member/${ACCOUNT}` }
      : null;
    await route.fulfill(body ? { status: 200, headers: CORS, body: JSON.stringify(body) } : { status: 404, headers: CORS, body: '{}' });
  });
}

const summary = (page: Page) => page.locator('[data-testid=summary][data-complete=true]');

async function serviceWorkerReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    }
  });
}

async function addFirstAccount(page: Page) {
  await page.getByTestId('first-open-username').fill(ACCOUNT);
  await page.getByTestId('first-open-submit').click();
}

test('the manifest offers an Android share target', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.share_target).toEqual({
    action: '/share-target',
    method: 'POST',
    enctype: 'multipart/form-data',
    params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'file', accept: ['.pgn', 'application/x-chess-pgn', 'application/vnd.chess-pgn', 'text/plain', 'text/*', 'image/*'] }] },
  });
});

test('the service worker stores a shared PGN and redirects to /?shared=1', async ({ page }) => {
  await page.goto('/');
  await serviceWorkerReady(page);
  const result = await page.evaluate(async (pgn) => {
    const form = new FormData();
    form.append('title', 'Shared game');
    form.append('file', new File([pgn], 'game.pgn', { type: 'application/x-chess-pgn' }));
    const res = await fetch('/share-target', { method: 'POST', body: form });
    const stored = await new Promise<unknown>((resolve, reject) => {
      const open = indexedDB.open('kibitz');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const req = open.result.transaction('meta').objectStore('meta').get('pendingShare');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      };
    });
    return { redirected: res.redirected, url: res.url, stored: stored as { title?: string; files: Array<{ kind: string; text?: string }> } | undefined };
  }, REFERENCE_PGN);
  expect(result.redirected).toBe(true);
  expect(new URL(result.url).pathname + new URL(result.url).search).toBe('/?shared=1');
  // The app may already have taken the share; if it is still there it must hold the PGN.
  if (result.stored) {
    expect(result.stored.title).toBe('Shared game');
    expect(result.stored.files[0]).toMatchObject({ kind: 'text', text: REFERENCE_PGN });
  }
});

test('a shared PGN posted to /share-target opens the game', async ({ page }) => {
  await page.goto('/');
  await serviceWorkerReady(page);
  // Submit the form as Android does: a real POST navigation.
  await page.evaluate((pgn) => {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = '/share-target';
    form.enctype = 'multipart/form-data';
    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'file';
    const files = new DataTransfer();
    files.items.add(new File([pgn], 'game.pgn', { type: 'application/x-chess-pgn' }));
    input.files = files.files;
    form.append(input);
    document.body.append(form);
    form.submit();
  }, REFERENCE_PGN);
  await page.waitForURL((u) => u.pathname === '/');
  await expect(summary(page)).toBeVisible({ timeout: 90_000 });
  // The startup query is cleared from the address bar.
  expect(new URL(page.url()).search).toBe('');
});

test('from the chess.com API to a finished report, then reopened from storage and offline', async ({ page, context }) => {
  await mockApi(context);
  await page.goto('/');
  await serviceWorkerReady(page);
  await addFirstAccount(page);
  await expect(summary(page)).toBeVisible({ timeout: 90_000 });

  // A stored report reopens without the engine in under a second.
  await page.reload();
  const start = Date.now();
  await expect(summary(page)).toBeVisible({ timeout: 5_000 });
  expect(Date.now() - start).toBeLessThan(1_000);

  // Offline: the service worker serves the app and the report comes from storage.
  await context.setOffline(true);
  await page.reload();
  await expect(summary(page)).toBeVisible({ timeout: 5_000 });
  await context.setOffline(false);
});
