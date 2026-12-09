import { expect, test } from '@playwright/test';
import { discoveryResponse } from '../fixtures/discovery.js';
import { viewports } from './fixtures/viewports.js';

let sequence = 0;

function uniqueEmail(prefix) {
  sequence += 1;
  return `${prefix}${Date.now()}${sequence}@example.com`;
}

// The dev browser MSW worker only dispatches session routes (see
// src/api/mocks/browser.js) and a controlling service worker never
// reaches page.route, so submissions run on the mock-disabled dev origin
// (VITE_USE_MOCKS=false, metadata.mockDisabledOrigins.false) where the
// worker never starts, like the auth control in login.spec.js. The
// recovery POST is served at the Playwright network layer. This stub
// mirrors the approved recovery contract:
// 202 { retryAfterSeconds } on first admission per address, then 429
// RATE_LIMITED problems with a matching Retry-After during the cooldown.
// State lives in this closure, so it survives page.reload() like a
// server-side wait would. The stub stays in the test layer; it does not
// change application or mock code.
async function stubRecoveryEndpoint(page) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill(discoveryResponse()),
  );
  await page.route('**/api/auth/csrf', async (route) =>
    route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      json: { token: 'auth-recovery-spec-token' },
    }),
  );
  const admissions = new Map();
  await page.route('**/api/auth/recovery/requests', async (route) => {
    const email = route.request().postDataJSON().email.toLowerCase();
    const admittedAt = admissions.get(email);
    if (admittedAt !== undefined) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((admittedAt + 60_000 - Date.now()) / 1000),
      );
      return route.fulfill({
        status: 429,
        headers: {
          'Content-Type': 'application/problem+json',
          'Retry-After': String(retryAfterSeconds),
        },
        json: {
          type: 'about:blank',
          title: 'Too Many Requests',
          status: 429,
          code: 'RATE_LIMITED',
          retry: { retryAfterSeconds },
        },
      });
    }
    admissions.set(email, Date.now());
    return route.fulfill({
      status: 202,
      headers: { 'Cache-Control': 'no-store' },
      json: { retryAfterSeconds: 60 },
    });
  });
}

async function submitRecovery(page, email, origin) {
  const response = page.waitForResponse('**/api/auth/recovery/requests');
  await page.goto(`${origin}/forgot-password`, {
    waitUntil: 'domcontentloaded',
  });
  await page.getByLabel('Електронна пошта').fill(email);
  await page.getByRole('button', { name: 'Надіслати посилання' }).click();
  return response;
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`accepted recovery shows the sent state on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await stubRecoveryEndpoint(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const email = uniqueEmail('iryna');

    const response = await submitRecovery(page, email, origin);
    expect((await response).status()).toBe(202);
    await expect(page).toHaveURL(`${origin}/forgot-password/sent`);
    await expect(
      page.getByRole('heading', { name: 'Перевірте пошту' }),
    ).toBeVisible();
    await expect(page.getByText('i•••@example.com')).toBeVisible();
    await expect(
      page.getByText(
        'Посилання діє 1 годину. Якщо листа немає, перевірте папку «Спам».',
      ),
    ).toBeVisible();
    await expect(page.getByText(/Повторно можна через 1:00/)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Надіслати ще раз' }),
    ).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText('Повернутися до входу')).toBeVisible();
    expect(await page.evaluate(() => globalThis.localStorage.length)).toBe(0);
    expect(await page.evaluate(() => globalThis.sessionStorage.length)).toBe(0);
  });

  test(`sent state links back to the request form and login on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await stubRecoveryEndpoint(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const email = uniqueEmail('ivan');

    const response = await submitRecovery(page, email, origin);
    expect((await response).status()).toBe(202);
    await expect(page).toHaveURL(`${origin}/forgot-password/sent`);

    await page.getByRole('link', { name: 'Назад' }).click();
    await expect(page).toHaveURL(`${origin}/forgot-password`);

    await page.goBack();
    await expect(page).toHaveURL(`${origin}/forgot-password/sent`);
    await page.getByText('Повернутися до входу').click();
    await expect(page).toHaveURL(`${origin}/login`);
  });

  test(`reload falls back without address or resend but keeps the server wait on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await stubRecoveryEndpoint(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const email = uniqueEmail('reload');

    const response = await submitRecovery(page, email, origin);
    expect((await response).status()).toBe(202);
    await expect(page).toHaveURL(`${origin}/forgot-password/sent`);
    await expect(page.getByText('r•••@example.com')).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Перевірте пошту' }),
    ).toBeVisible();
    await expect(page.getByText(/•••@example\.com/)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Надіслати ще раз' }),
    ).toHaveCount(0);
    await expect(page.getByText(/Повторно можна/)).toHaveCount(0);

    await page.getByText('Заповнити форму відновлення').click();
    await expect(page).toHaveURL(`${origin}/forgot-password`);

    const blocked = page.waitForResponse('**/api/auth/recovery/requests');
    await page.getByLabel('Електронна пошта').fill(email);
    await page.getByRole('button', { name: 'Надіслати посилання' }).click();
    expect((await blocked).status()).toBe(429);
    await expect(page.getByRole('alert')).toHaveText(
      /Забагато спроб\. Спробуйте ще раз через \d+ с\./,
    );
    await expect(
      page.getByRole('button', { name: 'Надіслати посилання' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  test(`direct visit uses the fallback actions on ${size} @dev-only`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);

    await page.goto('/forgot-password/sent');
    await expect(
      page.getByRole('heading', { name: 'Перевірте пошту' }),
    ).toBeVisible();
    await expect(page.getByText(/•••@example\.com/)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Надіслати ще раз' }),
    ).toHaveCount(0);

    await page.getByText('Повернутися до входу').click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/forgot-password\/sent$/);
    await page.getByText('Заповнити форму відновлення').click();
    await expect(page).toHaveURL(/\/forgot-password$/);
  });
}
