import { expect, test } from '@playwright/test';

test('desktop sharing page offers the extension zip, and the zip is served', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop steps only');
  await page.goto('/#sharing');
  await expect(page.getByTestId('sharing')).toHaveAttribute('data-device', 'desktop');
  const link = page.getByTestId('extension-download');
  await expect(link).toHaveAttribute('href', '/kibitz-extension.zip');

  const res = await request.get('/kibitz-extension.zip');
  expect(res.status()).toBe(200);
  const body = await res.body();
  // A ZIP starts with "PK\x03\x04", not with index.html.
  expect(body.subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004');
  expect(body.includes(Buffer.from('manifest.json'))).toBe(true);
});
