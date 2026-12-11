import { expect, test } from '@playwright/test';
import { discoveryResponse } from '../fixtures/discovery.js';
import { viewports } from './fixtures/viewports.js';

function signOutButton(page, size) {
  const scope =
    size === 'desktop'
      ? page.getByRole('complementary', { name: 'Бічна панель' })
      : page.locator('header');
  return scope.getByRole('button', { name: /Вийти|Виходимо/ });
}

for (const [size, viewport] of Object.entries(viewports)) {
  for (const role of ['Employee', 'Owner']) {
    test(`${role} signs out by keyboard on ${size} and protected routes stay closed @dev-only`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize(viewport);
      const origin =
        role === 'Owner'
          ? testInfo.project.metadata.ownerUrl
          : testInfo.project.metadata.employeeUrl;
      await page.goto(origin + '/');
      await expect(
        page
          .getByRole('main')
          .getByRole('heading', { name: 'Сьогодні', exact: true }),
      ).toBeVisible();
      await page
        .getByRole('navigation', { name: /навігація/ })
        .getByRole('link', { name: 'Склад' })
        .first()
        .click();
      await expect(
        page.getByRole('main').getByRole('heading', { name: 'Склад' }),
      ).toBeVisible();
      const button = signOutButton(page, size);
      await expect(button).toBeVisible();
      await button.focus();
      await expect(button).toBeFocused();
      await page.keyboard.press(size === 'mobile' ? 'Space' : 'Enter');
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      await expect(
        page.getByRole('main').getByRole('heading', { name: 'Склад' }),
      ).toHaveCount(0);
      await page.goBack();
      await expect(page).toHaveURL(/\/login$/);
      await expect(
        page.getByRole('main').getByRole('heading', { name: 'Склад' }),
      ).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      await page.reload();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      await page.goto(origin + '/stock');
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      await expect(
        page.getByRole('main').getByRole('heading', { name: 'Склад' }),
      ).toHaveCount(0);
    });
  }
}

test('sign-out deduplicates, shows accessible pending and error, then retries @preview-only', async ({
  page,
}) => {
  const { promise: release, resolve } = Promise.withResolvers();
  let logoutRequests = 0;
  await page.route('**/api/auth/me', (route) =>
    route.fulfill(discoveryResponse('Owner')),
  );
  await page.route('**/api/auth/csrf', (route) =>
    route.fulfill({
      headers: { 'Cache-Control': 'no-store' },
      json: { token: 'fixture-proof' },
    }),
  );
  await page.route('**/api/auth/logout', async (route) => {
    logoutRequests += 1;
    if (logoutRequests === 1) {
      await release;
      await route.fulfill({
        status: 503,
        headers: {
          'Cache-Control': 'no-store',
          'Content-Type': 'application/problem+json',
        },
        body: JSON.stringify({
          type: 'about:blank',
          title: 'Fixture',
          status: 503,
          code: 'SERVICE_UNAVAILABLE',
        }),
      });
      return;
    }
    await route.fulfill({
      status: 204,
      headers: { 'Cache-Control': 'no-store' },
    });
  });
  await page.goto('/');
  await expect(
    page
      .getByRole('main')
      .getByRole('heading', { name: 'Сьогодні', exact: true }),
  ).toBeVisible();
  const button = page
    .getByRole('complementary', { name: 'Бічна панель' })
    .getByRole('button', { name: /Вийти|Виходимо/ });
  await button.focus();
  await expect(button).toBeFocused();
  try {
    await page.keyboard.press('Enter');
    await expect.poll(() => logoutRequests).toBe(1);
    await expect(button).toBeDisabled();
    await expect(button).toContainText('Виходимо…');
    await page.keyboard.press('Enter');
    await button.click({ force: true }).catch(() => undefined);
    expect(logoutRequests).toBe(1);
  } finally {
    resolve();
  }
  await expect(
    page
      .getByRole('complementary', { name: 'Бічна панель' })
      .getByRole('alert'),
  ).toContainText('Сервіс тимчасово недоступний. Спробуйте пізніше.');
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page
      .getByRole('main')
      .getByRole('heading', { name: 'Сьогодні', exact: true }),
  ).toBeVisible();
  await expect(button).toBeEnabled();
  await expect(button).toContainText('Вийти');
  await button.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
  expect(logoutRequests).toBe(2);
});
