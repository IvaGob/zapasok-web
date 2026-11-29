import { URL } from 'node:url';
import { expect, test } from '@playwright/test';

test(
  'Chromium executes the Vite fixture in development',
  { tag: '@dev-only' },
  async ({ page }, testInfo) => {
    const response = await page.goto('/tests/fixtures/browser-smoke.html');
    expect(response.ok()).toBe(true);
    await expect(page.locator('script[src="/@vite/client"]')).toBeAttached();
    await expect(
      page.getByRole('heading', { name: 'Перевірка браузера' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Перевірити' }).click();
    await expect(page.getByRole('status')).toHaveText('Браузер працює');
    await testInfo.attach('dev-fixture', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  },
);

test(
  'Chromium loads the built entry in preview',
  { tag: '@preview-only' },
  async ({ page }, testInfo) => {
    const [entry, response] = await Promise.all([
      page.waitForResponse(
        (asset) =>
          asset.request().resourceType() === 'script' &&
          /^\/assets\/[^/]+\.js$/.test(new URL(asset.url()).pathname),
      ),
      page.goto('/'),
    ]);

    expect(response.ok()).toBe(true);
    expect(entry.ok()).toBe(true);
    expect(entry.headers()['content-type']).toMatch(/javascript/);
    await expect(page).toHaveTitle('zapasOk');
    await expect(page.locator('#root')).toBeAttached();
    await testInfo.attach('built-preview', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  },
);
