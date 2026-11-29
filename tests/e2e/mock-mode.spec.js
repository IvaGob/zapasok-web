import { expect, test } from '@playwright/test';

test(
  'the development worker intercepts a shared client request',
  { tag: '@dev-only' },
  async ({ page }, testInfo) => {
    const [response] = await Promise.all([
      page.waitForResponse('**/__fixtures__/browser-interception'),
      page.goto('/tests/fixtures/browser-mock.html'),
    ]);

    expect(response.fromServiceWorker()).toBe(true);
    expect(response.ok()).toBe(true);
    await expect(page.getByRole('status')).toHaveText('Запит перехоплено');
    await testInfo.attach('browser-interception', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  },
);

test(
  'the application starts with an active mock worker',
  { tag: '@dev-only' },
  async ({ page, baseURL }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    const controller = await page.evaluate(
      () => globalThis.navigator.serviceWorker.controller?.scriptURL,
    );
    expect(controller).toBe(`${baseURL}/mockServiceWorker.js`);
  },
);
