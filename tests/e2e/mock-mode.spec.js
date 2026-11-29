import { expect, test } from '@playwright/test';

const fixturePage = '/tests/fixtures/browser-mock.html';
const fixtureRequest = '/__fixtures__/browser-interception';

test(
  'the development worker intercepts a shared client request',
  { tag: '@dev-only' },
  async ({ page }, testInfo) => {
    const [response] = await Promise.all([
      page.waitForResponse(`**${fixtureRequest}`),
      page.goto(fixturePage),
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

for (const flag of ['absent', 'false']) {
  test(
    `the development worker stays inactive when the flag is ${flag}`,
    { tag: '@dev-only' },
    async ({ page }, testInfo) => {
      const origin = testInfo.project.metadata.mockDisabledOrigins[flag];
      const expectNoWorker = async () => {
        const workerState = await page.evaluate(async () => {
          const serviceWorker = globalThis.navigator.serviceWorker;
          return {
            controlled: serviceWorker.controller !== null,
            registrations: (await serviceWorker.getRegistrations()).length,
          };
        });
        expect(workerState).toEqual({ controlled: false, registrations: 0 });
      };

      await page.goto(`${origin}/login`);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      await expectNoWorker();

      const [response] = await Promise.all([
        page.waitForResponse(`${origin}${fixtureRequest}`),
        page.goto(`${origin}${fixturePage}`),
      ]);

      expect(response.fromServiceWorker()).toBe(false);
      // Without the fixture handler, Vite serves its HTML fallback.
      expect(response.headers()['content-type']).toContain('text/html');
      await expectNoWorker();
    },
  );
}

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
