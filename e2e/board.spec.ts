import { expect, test, type Page } from '@playwright/test';

const board = (page: Page) => page.getByTestId('free-board');
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

test.describe('free board', () => {
  test('both sides can move, every move gets a label, undo and play best work', async ({ page }) => {
    await page.goto('/#train');
    await page.getByTestId('tile-board').click();
    await expect(board(page)).toHaveAttribute('data-fen', START);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);

    await tapMove(page, 'e2e4');
    await expect(board(page)).toHaveAttribute('data-label', 'book', { timeout: 30_000 });
    await expect(page.getByTestId('board-eval')).toHaveText(/^([+−]?\d+\.\d|0\.0)$/, { timeout: 30_000 });

    // A queen left hanging: labelled, with the better move shown.
    await tapMove(page, 'e7e5');
    await tapMove(page, 'g1f3');
    await tapMove(page, 'd8h4');
    await expect(board(page)).toHaveAttribute('data-label', /^(inaccuracy|mistake|blunder|miss)$/, { timeout: 30_000 });
    await expect(page.getByTestId('board-best')).toContainText('Better:');

    await page.getByTestId('board-undo').click();
    await expect(board(page)).toHaveAttribute('data-fen', /^rnbqkbnr\/pppp1ppp\/8\/4p3\/4P3\/5N2\/PPPP1PPP\/RNBQKB1R b/);
    await expect(page.getByTestId('board-best-move')).toBeEnabled({ timeout: 30_000 });
    await page.getByTestId('board-best-move').click();
    await expect(board(page)).toHaveAttribute('data-fen', / w KQkq/);
    await expect(board(page)).toHaveAttribute('data-label', /.+/, { timeout: 30_000 });

    await page.getByTestId('board-flip').click();
    await expect(board(page)).toHaveAttribute('data-orientation', 'black');
    await page.getByTestId('board-reset').click();
    await expect(board(page)).toHaveAttribute('data-fen', START);
  });

  test('a broken position in the address falls back to the start', async ({ page }) => {
    await page.goto('/#train/board/b/not-a-fen');
    await expect(board(page)).toHaveAttribute('data-fen', START);
    await expect(board(page)).toHaveAttribute('data-orientation', 'black');
  });
});
