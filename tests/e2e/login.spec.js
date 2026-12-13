import { expect, test } from '@playwright/test';
import {
  discoveryResponse,
  unavailableDiscovery,
} from '../fixtures/discovery.js';
import { viewports } from './fixtures/viewports.js';

for (const [size, viewport] of Object.entries(viewports)) {
  for (const role of ['Employee', 'Owner']) {
    test(`${role} signs in by keyboard on ${size} @dev-only`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const discovery = page.waitForResponse('**/api/auth/me');
      await page.goto('/login');
      expect((await discovery).status()).toBe(401);
      const username = page.getByRole('textbox', { name: 'Логін' });
      const password = page.getByLabel('Пароль', { exact: true });
      const visibility = page.getByRole('button', { name: 'Показати пароль' });
      await expect(password).toHaveAttribute('type', 'password');
      await page.keyboard.press('Tab');
      await expect(username).toBeFocused();
      await page.keyboard.insertText(`  ${role.toUpperCase()}.FIXTURE  `);
      await page.keyboard.press('Tab');
      await expect(password).toBeFocused();
      await page.keyboard.insertText(` ${role} fixture `);
      if (size === 'desktop') {
        await page.keyboard.press('Tab');
        await expect(visibility).toBeFocused();
        await page.keyboard.press('Space');
        await expect(password).toHaveAttribute('type', 'text');
        await page.keyboard.press('Space');
        await expect(password).toHaveAttribute('type', 'password');
      } else {
        await expect(visibility).toHaveCount(0);
      }
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Увійти' })).toBeFocused();
      const response = page.waitForResponse('**/api/auth/login');
      await page.keyboard.press('Enter');
      expect((await response).status()).toBe(200);
      await expect(page).toHaveURL(/\/$/);
      await expect(
        page.getByRole('heading', { name: 'Сьогодні', exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Склад' })).toBeVisible();
      const purchase = page.getByRole('link', { name: 'Закупівля' });
      const admin = page.getByRole('button', { name: 'Адмінка' });
      if (role === 'Owner') {
        await expect(purchase).toBeVisible();
        if (size === 'mobile') await admin.click();
        await expect(
          page.getByRole('link', { name: 'Постачальники' }),
        ).toBeVisible();
      } else {
        await expect(purchase).toHaveCount(0);
        await expect(admin).toHaveCount(0);
        await expect(
          page.getByRole('link', { name: 'Постачальники' }),
        ).toHaveCount(0);
      }
    });
  }
}

async function controlAuth(page, handler) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill(discoveryResponse()),
  );
  await page.route('**/api/auth/csrf', (route) =>
    route.fulfill({
      headers: { 'Cache-Control': 'no-store' },
      json: { token: 'fixture-proof' },
    }),
  );
  await page.route('**/api/auth/login', handler);
  await page.goto('/login');
  return {
    username: page.getByRole('textbox', { name: 'Логін' }),
    password: page.getByLabel('Пароль', { exact: true }),
    submit: page.getByRole('button', { name: 'Увійти' }),
  };
}

test('sign-in validates locally, sends the exact password and deduplicates Enter and click @preview-only', async ({
  page,
}) => {
  let requests = 0;
  const apiCalls = [];
  page.on('request', (request) => {
    if (/\/api\/auth\/(csrf|login)$/.test(request.url()))
      apiCalls.push(request.method());
  });
  const { promise: release, resolve } = Promise.withResolvers();
  const { username, password, submit } = await controlAuth(
    page,
    async (route) => {
      requests += 1;
      expect(route.request().postDataJSON()).toEqual({
        username: 'IRINA',
        password: ' Ab ',
      });
      await release;
      await route.fulfill({
        status: 401,
        headers: { 'Content-Type': 'application/problem+json' },
        json: {
          type: 'about:blank',
          title: 'Fixture',
          status: 401,
          code: 'INVALID_CREDENTIALS',
        },
      });
    },
  );
  try {
    await username.fill('  ');
    await submit.click();
    await expect(username).toBeFocused();
    await expect(username).toHaveAccessibleDescription('Введіть логін.');
    await expect(password).toHaveAccessibleDescription('Введіть пароль.');
    await username.fill('irina@example.test');
    await password.fill(' Ab ');
    await password.press('Enter');
    await expect(username).toHaveAccessibleDescription(/Електронна адреса/);
    expect(apiCalls).toEqual([]);

    await username.fill('  IRINA  ');
    await password.press('Enter');
    await expect(page.getByRole('status')).toHaveText('Виконуємо вхід…');
    await expect(submit).toBeDisabled();
    await password.press('Enter');
    await submit.click({ force: true });
    await expect.poll(() => requests).toBe(1);
  } finally {
    resolve();
  }
  await expect(page.getByRole('alert')).toHaveText(
    'Неправильне ім’я користувача або пароль.',
  );
  await expect(page).toHaveURL(/\/login$/);
  await expect(submit).toBeEnabled();
  expect(apiCalls).toEqual(['GET', 'POST']);
});

test('sign-in honors retry metadata and recovers from outage, transport and decode errors @preview-only', async ({
  page,
}) => {
  await page.clock.install();
  let requests = 0;
  const { username, password, submit } = await controlAuth(page, (route) => {
    requests += 1;
    if (requests === 1)
      return route.fulfill({
        status: 429,
        headers: {
          'Content-Type': 'application/problem+json',
          'Retry-After': '35',
        },
        json: {
          type: 'about:blank',
          title: 'Fixture',
          status: 429,
          code: 'RATE_LIMITED',
          retry: { retryAfterSeconds: 40 },
        },
      });
    if (requests === 2) return route.fulfill(unavailableDiscovery);
    if (requests === 3) return route.abort('connectionfailed');
    if (requests === 4) return route.fulfill({ json: {} });
    return route.fulfill(discoveryResponse('Employee'));
  });
  await username.fill('irina');
  await password.fill('x');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(/через 40 с/);
  await page.clock.fastForward(35_000);
  await expect(submit).toBeDisabled();
  await password.press('Enter');
  expect(requests).toBe(1);
  await page.clock.fastForward(5_000);
  await expect(submit).toBeEnabled();

  for (const message of [
    'Сервіс тимчасово недоступний.',
    'Не вдалося з’єднатися із сервісом.',
    'Отримано неочікувану відповідь.',
  ]) {
    await submit.click();
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(page).toHaveURL(/\/login$/);
    await expect(password).toHaveValue('x');
  }
  await submit.click();
  await expect(page).toHaveURL(/\/$/);
  expect(requests).toBe(5);
});

for (const role of ['Employee', undefined]) {
  test(`leaving login suppresses a late ${role ? 'success' : 'failure'} @preview-only`, async ({
    page,
  }) => {
    const { promise: release, resolve } = Promise.withResolvers();
    const { username, password, submit } = await controlAuth(
      page,
      async (route) => {
        await release;
        await route.fulfill(
          role ? discoveryResponse(role) : unavailableDiscovery,
        );
      },
    );
    const loginResponse = page.waitForResponse('**/api/auth/login');
    try {
      await username.fill('irina');
      await password.fill('x');
      const request = page.waitForRequest('**/api/auth/login');
      await submit.click();
      await request;
      await page.getByRole('link', { name: 'Забули пароль?' }).click();
      await expect(page).toHaveURL(/\/forgot-password$/);
    } finally {
      resolve();
    }
    const response = await loginResponse;
    await response.finished();
    if (role) {
      // The provider adopts the confirmed session while the public view stays put.
      await page.evaluate(
        () =>
          new Promise((done) =>
            globalThis.requestAnimationFrame(() =>
              globalThis.requestAnimationFrame(done),
            ),
          ),
      );
    }
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.goBack();
    await expect(page.getByRole('button', { name: 'Увійти' })).toBeEnabled();
    await expect(page.getByLabel('Пароль', { exact: true })).toHaveValue('');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}
