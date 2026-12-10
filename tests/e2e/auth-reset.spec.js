import { expect, test } from '@playwright/test';
import { discoveryResponse } from '../fixtures/discovery.js';
import { viewports } from './fixtures/viewports.js';

const token = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const hint = 'i•••@example.com';
const acceptedPassword = 'Zamistka1!';

// The dev browser MSW worker only dispatches session routes (see
// src/api/mocks/browser.js) and a controlling service worker never
// reaches page.route, so submissions run on the mock-disabled dev origin
// (VITE_USE_MOCKS=false, metadata.mockDisabledOrigins.false) where the
// worker never starts, like auth-recovery.spec.js. The recovery endpoints
// are served at the Playwright network layer, mirroring the approved
// contract: verify returns a masked account hint, reset succeeds with an
// empty 204 body, validation failures are 422 problems with field error
// codes, and a link that stopped being usable is a 410 problem. Mutable
// modes in the returned state let one test flip the server behavior
// between submissions (client reject, mapped error, manual retry).
async function stubResetEndpoints(page) {
  const state = {
    verifyMode: 'ok',
    resetMode: 'success',
    resetCalls: [],
  };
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
  await page.route('**/api/auth/recovery/verify', async (route) => {
    if (state.verifyMode === 'unusable') {
      return route.fulfill({
        status: 410,
        headers: { 'Content-Type': 'application/problem+json' },
        json: {
          type: 'about:blank',
          title: 'Gone',
          status: 410,
          code: 'RECOVERY_LINK_UNUSABLE',
        },
      });
    }
    return route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
      json: { accountHint: hint },
    });
  });
  await page.route('**/api/auth/recovery/reset', async (route) => {
    state.resetCalls.push(route.request().postDataJSON());
    if (state.resetMode === 'validation') {
      return route.fulfill({
        status: 422,
        headers: { 'Content-Type': 'application/problem+json' },
        json: {
          type: 'about:blank',
          title: 'Unprocessable Content',
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'Input failed validation.',
          fieldErrors: { password: ['TOO_SHORT'] },
        },
      });
    }
    if (state.resetMode === 'unusable') {
      return route.fulfill({
        status: 410,
        headers: { 'Content-Type': 'application/problem+json' },
        json: {
          type: 'about:blank',
          title: 'Gone',
          status: 410,
          code: 'RECOVERY_LINK_UNUSABLE',
        },
      });
    }
    return route.fulfill({
      status: 204,
      headers: { 'Content-Length': '0' },
    });
  });
  return state;
}

function form(page) {
  return {
    password: page.locator('#new-password'),
    confirmation: page.locator('#new-password-confirmation'),
    submit: page.getByRole('button', { name: 'Зберегти пароль' }),
  };
}

async function openResetForm(page, origin) {
  await page.goto(`${origin}/reset-password?token=${token}`, {
    waitUntil: 'domcontentloaded',
  });
  await expect(
    page.getByRole('heading', { name: 'Новий пароль' }),
  ).toBeVisible();
  await expect(page.getByText(`Для акаунта ${hint}`)).toBeVisible();
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`new password saves, confirms, and replaces the token on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const state = await stubResetEndpoints(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const fields = form(page);

    // Visit login first so history holds a prior app entry: the replace on
    // success must make Back land there, never on the tokenized form.
    await page.goto(`${origin}/login`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    await openResetForm(page, origin);

    // Independent visibility toggles: revealing one field does not
    // reveal the other.
    await expect(fields.password).toHaveAttribute('type', 'password');
    await expect(fields.confirmation).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Показати новий пароль' }).click();
    await expect(fields.password).toHaveAttribute('type', 'text');
    await expect(fields.confirmation).toHaveAttribute('type', 'password');

    await fields.password.fill(acceptedPassword);
    await expect(fields.password).toHaveValue(acceptedPassword);
    await expect(
      page.locator('li', { hasText: 'Щонайменше 8 символів' }),
    ).toContainText('— виконано');
    await expect(
      page.locator('li', { hasText: 'Не складається лише з цифр' }),
    ).toContainText('— виконано');
    await expect(
      page.locator('li', {
        hasText: 'Не складається лише з пробільних символів',
      }),
    ).toContainText('— виконано');
    await expect(
      page.locator('li', { hasText: 'Паролі збігаються' }),
    ).toContainText('— не виконано');

    // Client-side mismatch: no request is sent.
    await fields.confirmation.fill('Zamistka2!');
    await fields.submit.click();
    await expect(page.getByText('Паролі не збігаються.')).toBeVisible();
    expect(state.resetCalls).toHaveLength(0);

    await fields.confirmation.fill(acceptedPassword);
    await expect(
      page.locator('li', { hasText: 'Паролі збігаються' }),
    ).toContainText('— виконано');

    // Server validation maps onto the field and keeps entered values, so
    // the user can retry manually without retyping.
    state.resetMode = 'validation';
    await fields.submit.click();
    await expect(page.getByText('Значення закоротке.')).toBeVisible();
    await expect(fields.password).toHaveValue(acceptedPassword);
    await expect(fields.confirmation).toHaveValue(acceptedPassword);
    expect(state.resetCalls).toHaveLength(1);
    expect(state.resetCalls[0]).toEqual({
      token,
      password: acceptedPassword,
      passwordConfirmation: acceptedPassword,
    });

    state.resetMode = 'success';
    await fields.submit.click();
    await expect(page).toHaveURL(`${origin}/reset-password/done`);
    await expect(
      page.getByRole('heading', { name: 'Пароль змінено' }),
    ).toBeVisible();
    expect(page.url()).not.toContain(token);
    expect(state.resetCalls).toHaveLength(2);

    await page.goBack();
    await expect(page).toHaveURL(`${origin}/login`);
    await expect(page.url()).not.toContain(token);
    await expect(
      page.getByRole('heading', { name: 'Новий пароль' }),
    ).toHaveCount(0);
    expect(await page.evaluate(() => globalThis.localStorage.length)).toBe(0);
    expect(await page.evaluate(() => globalThis.sessionStorage.length)).toBe(0);
  });

  test(`link becoming unusable during save clears the form on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const state = await stubResetEndpoints(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const fields = form(page);

    state.resetMode = 'unusable';
    await openResetForm(page, origin);
    await fields.password.fill(acceptedPassword);
    await fields.confirmation.fill(acceptedPassword);
    await fields.submit.click();

    await expect(
      page.getByRole('heading', { name: 'Посилання недійсне' }),
    ).toBeVisible();
    await expect(fields.password).toHaveCount(0);
    await expect(fields.confirmation).toHaveCount(0);
    await expect(page).toHaveURL(`${origin}/reset-password?token=${token}`);
    expect(state.resetCalls).toHaveLength(1);
  });

  test(`unusable link at verification shows the invalid view on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const state = await stubResetEndpoints(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const fields = form(page);

    state.verifyMode = 'unusable';
    await page.goto(`${origin}/reset-password?token=${token}`, {
      waitUntil: 'domcontentloaded',
    });

    await expect(
      page.getByRole('heading', { name: 'Посилання недійсне' }),
    ).toBeVisible();
    await expect(fields.password).toHaveCount(0);
    await expect(fields.confirmation).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Надіслати нове посилання' }),
    ).toBeVisible();
    expect(state.resetCalls).toHaveLength(0);
  });
}
