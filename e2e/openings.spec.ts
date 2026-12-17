import { expect, test, type Page } from '@playwright/test';

const run = (page: Page) => page.getByTestId('opening-run');

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

/** Plays my side of the line until the run reports `done`. */
async function playOut(page: Page) {
  for (let i = 0; i < 40; i++) {
    const phase = await run(page).getAttribute('data-phase');
    if (phase === 'done') return;
    const exp = await run(page).getAttribute('data-expected');
    if (phase === 'play' && exp) await tapMove(page, exp);
    await page.waitForTimeout(250);
  }
}

async function startItalian(page: Page) {
  await page.goto('/#train/openings');
  await expect(page.getByTestId('opening-row-italian')).toBeVisible();
  await page.getByTestId('opening-row-italian').click();
  await page.getByTestId('opening-learn').click();
  await expect(run(page)).toBeVisible();
}

test.describe('openings', () => {
  test('the list shows White and Black openings and the tile starts at "Learn one"', async ({ page }) => {
    await page.goto('/#train');
    await expect(page.getByTestId('opening-summary')).toHaveText('Learn one');
    await page.getByTestId('tile-openings').click();
    await expect(page.getByTestId('openings')).toBeVisible();
    await expect(page.getByTestId('opening-row-italian')).toBeVisible();
    await expect(page.getByTestId('opening-row-caro-kann')).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  });

  test('learn a line: watch it, play it, and it is remembered after a reload', async ({ page }) => {
    await startItalian(page);
    await expect(run(page)).toHaveAttribute('data-phase', 'watch');
    await page.getByTestId('opening-skip').click();
    await expect(run(page)).toHaveAttribute('data-phase', 'play');
    await expect(run(page)).toHaveAttribute('data-orientation', 'white');
    // A wrong move is taken back and the right one is shown.
    const exp = (await run(page).getAttribute('data-expected'))!;
    expect(exp).toBe('e2e4');
    await tapMove(page, 'a2a3');
    await expect(page.getByTestId('opening-card')).toContainText('Not this line');
    await expect(run(page)).toHaveAttribute('data-fen', /^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w/, { timeout: 5000 });
    await playOut(page);
    await expect(page.getByTestId('opening-result')).toBeVisible();
    await page.reload();
    await page.goto('/#train');
    await expect(page.getByTestId('opening-summary')).toContainText('Italian Game · 0/');
  });

  test('practise: right answers move positions up, a wrong one sends it back', async ({ page }) => {
    await startItalian(page);
    await page.getByTestId('opening-skip').click();
    await playOut(page);
    await page.getByTestId('opening-done').click();
    await expect(page.getByTestId('opening-detail')).toBeVisible();
    await expect(page.getByTestId('opening-practise')).toBeEnabled();
    await page.getByTestId('opening-practise').click();
    await expect(run(page)).toHaveAttribute('data-mode', 'practise');
    // First move wrong → graded wrong; then play the line out.
    await expect(run(page)).toHaveAttribute('data-phase', 'play');
    await tapMove(page, 'a2a3');
    await page.waitForTimeout(900);
    await playOut(page);
    await expect(page.getByTestId('opening-result')).toContainText('to repeat');
    // The first position is back in box 0, so it is due again; the others moved up and are not.
    await page.getByTestId('opening-done').click();
    await expect(page.getByTestId('opening-practise')).toContainText('1 due');
  });

  test('repeat: with nothing due a learned line can still be played again', async ({ page }) => {
    await startItalian(page);
    await page.getByTestId('opening-skip').click();
    await playOut(page);
    await page.getByTestId('opening-done').click();
    await page.getByTestId('opening-practise').click();
    await playOut(page);
    await expect(page.getByTestId('opening-result')).toContainText('All');
    await page.getByTestId('opening-done').click();
    // Nothing is due now: the button turns into Repeat instead of going grey.
    await expect(page.getByTestId('opening-practise')).toHaveCount(0);
    await page.getByTestId('opening-repeat').click();
    await expect(run(page)).toHaveAttribute('data-mode', 'repeat');
    await playOut(page);
    await expect(page.getByTestId('opening-result')).toContainText('All');
    await page.getByTestId('opening-next').click();
    await expect(run(page)).toHaveAttribute('data-phase', 'play');
  });

  test('traps have their own group and play like an opening, ending in mate', async ({ page }) => {
    await page.goto('/#train/openings');
    await expect(page.getByRole('heading', { name: 'Traps' })).toBeVisible();
    await page.getByTestId('opening-row-trap-caro-nd6').click();
    await page.getByTestId('opening-learn').click();
    await page.getByTestId('opening-skip').click();
    await playOut(page);
    await expect(page.getByTestId('opening-result')).toBeVisible();
    // The last move of the line was Nd6#.
    await expect(run(page)).toHaveAttribute('data-fen', /\/2pN1n2\//);
    // "Play on" opens the free board at the same position, from White's side.
    const fen = (await run(page).getAttribute('data-fen'))!;
    await page.getByTestId('opening-play-on').click();
    await expect(page.getByTestId('free-board')).toHaveAttribute('data-fen', fen);
    await expect(page.getByTestId('free-board')).toHaveAttribute('data-orientation', 'white');
    await page.getByTestId('board-back').click();
    await expect(page.getByTestId('openings')).toBeVisible();
  });

  test('a tap that wobbles into a tiny drag does not lock the board', async ({ page }, info) => {
    test.skip(!info.project.use.hasTouch, 'touch only');
    await startItalian(page);
    await page.getByTestId('opening-skip').click();
    await expect(run(page)).toHaveAttribute('data-expected', 'e2e4');
    // Start, move 6 px and lift in one task, before React can re-render (as a fast finger does).
    await page.evaluate(() => {
      const piece = document.querySelector('[data-square="e2"] [data-piece]')!;
      const r = piece.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      const t = (dx: number) => new Touch({ identifier: 1, target: piece, clientX: x + dx, clientY: y + dx });
      piece.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t(0)], targetTouches: [t(0)], changedTouches: [t(0)] }));
      piece.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [t(6)], targetTouches: [t(6)], changedTouches: [t(6)] }));
      piece.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t(6)] }));
    });
    await expect(page.locator('[data-square="e2"] [data-piece]')).toHaveCSS('opacity', '1');
    await tapMove(page, 'e2e4');
    await expect(run(page)).toHaveAttribute('data-fen', /4P3/);
  });

  test('a Black opening is shown from Black\'s side and the opponent moves first', async ({ page }) => {
    await page.goto('/#train/openings');
    await page.getByTestId('opening-row-caro-kann').click();
    await page.getByTestId('opening-learn').click();
    await page.getByTestId('opening-skip').click();
    await expect(run(page)).toHaveAttribute('data-orientation', 'black');
    await expect(run(page)).toHaveAttribute('data-expected', 'c7c6', { timeout: 5000 });
  });

  test('at most three new lines a day', async ({ page }) => {
    await page.goto('/#train/openings');
    for (const id of ['italian', 'ruy-lopez', 'scotch']) {
      await page.getByTestId(`opening-row-${id}`).click();
      await page.getByTestId('opening-learn').click();
      await page.getByTestId('opening-skip').click();
      await playOut(page);
      await page.getByTestId('opening-done').click();
      await page.getByTestId('opening-detail-back').click();
    }
    await page.getByTestId('opening-row-vienna').click();
    await expect(page.getByTestId('opening-limit')).toBeVisible();
    await expect(page.getByTestId('opening-learn')).toBeDisabled();
  });
});
