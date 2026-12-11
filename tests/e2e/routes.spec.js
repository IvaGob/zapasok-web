import { expect, test } from '@playwright/test';
import { discoveryResponse } from '../fixtures/discovery.js';
import { viewports } from './fixtures/viewports.js';

async function browserAuthRequest(
  page,
  operation,
  { token, credentials } = {},
) {
  const path = `/api/auth/${operation}`;
  return page.evaluate(
    async ({ path, operation, token, credentials }) => {
      const response = await globalThis.fetch(path, {
        credentials: 'include',
        method: operation === 'me' || operation === 'csrf' ? 'GET' : 'POST',
        headers: {
          ...(token && { 'X-XSRF-TOKEN': token }),
          ...(credentials && { 'Content-Type': 'application/json' }),
        },
        body: credentials && JSON.stringify(credentials),
      });
      return {
        status: response.status,
        data: response.status === 204 ? null : await response.json(),
      };
    },
    { path, operation, token, credentials },
  );
}

// Expectations come from the route contract, independently of AppRouter.
const routeGroups = {
  public: [
    ['/login', 'Вхід'],
    ['/forgot-password', 'Відновлення пароля'],
    ['/forgot-password/sent', 'Перевірте пошту'],
    // No token in the query is malformed locally and renders the
    // invalid-link state without any network request.
    ['/reset-password', 'Посилання недійсне'],
    // Direct entry has no confirmed reset outcome, so the done route
    // shows the neutral login fallback instead of the success claim.
    ['/reset-password/done', 'Вхід'],
  ],
  authenticated: [
    ['/', 'Сьогодні'],
    ['/stock', 'Склад'],
    ['/stock/42', 'Молоко пастеризоване 2,5%'],
    ['/receive', 'Надходження'],
    ['/shift', 'Закриття зміни'],
  ],
  owner: [
    ['/purchase', 'Закупівля'],
    ['/products', 'Продукти'],
    ['/suppliers', 'Постачальники'],
  ],
};
const desktopNav = 'Основна навігація';
const mobileNav = 'Нижня навігація';
const adminLabel = 'Адмінка';

async function expectRoute(
  page,
  origin,
  path,
  heading,
  authenticated,
  size = 'desktop',
) {
  await expect(page).toHaveURL(origin + path);
  await expect(
    page.getByRole('main').getByRole('heading', { name: heading, exact: true }),
  ).toBeVisible();
  if (authenticated) {
    const expectedNav = size === 'mobile' ? mobileNav : desktopNav;
    const otherNav = size === 'mobile' ? desktopNav : mobileNav;
    await expect(
      page.getByRole('navigation', { name: expectedNav }),
    ).toBeVisible();
    await expect(page.getByRole('navigation', { name: otherNav })).toHaveCount(
      0,
    );
  } else {
    await expect(page.getByRole('navigation')).toHaveCount(0);
  }
}

async function expectEmptyCredentialStorage(page) {
  expect(
    await page.evaluate(() => ({
      local: globalThis.localStorage.length,
      session: globalThis.sessionStorage.length,
    })),
  ).toEqual({ local: 0, session: 0 });
  for (const { name, httpOnly } of await page.context().cookies()) {
    expect(name).toMatch(/^(?:mock-zapasok-session|zapasok-mock-partition)\./);
    expect(httpOnly).toBe(true);
  }
}

for (const role of ['anonymous', 'employee', 'owner']) {
  test.describe(`${role} launch @dev-only`, () => {
    test.use({ viewport: viewports.desktop });

    for (const [size, viewport] of Object.entries(viewports)) {
      test.describe(`${size} launch`, () => {
        test.use({ viewport });

        for (const [group, routes] of Object.entries(routeGroups)) {
          for (const [path, heading] of routes) {
            test(`opens ${path} directly on ${size}`, async ({
              page,
              baseURL,
            }, testInfo) => {
              const origin = testInfo.project.metadata[`${role}Url`] ?? baseURL;
              const response = await page.goto(origin + path);
              expect(response.ok()).toBe(true);

              if (role === 'anonymous' && group !== 'public') {
                await expectRoute(page, origin, '/login', 'Вхід', false, size);
              } else if (role === 'employee' && group === 'owner') {
                await expectRoute(page, origin, '/', 'Сьогодні', true, size);
              } else {
                await expectRoute(
                  page,
                  origin,
                  path,
                  heading,
                  group !== 'public',
                  size,
                );
              }
            });
          }
        }

        test(`renders the Ukrainian 404 at an unknown URL on ${size}`, async ({
          page,
          baseURL,
        }, testInfo) => {
          const origin = testInfo.project.metadata[`${role}Url`] ?? baseURL;
          const path = '/unknown-page';
          await page.goto(origin + path);
          await expectRoute(
            page,
            origin,
            path,
            '404 — Сторінку не знайдено',
            false,
            size,
          );
          await expect(
            page.getByText('Перевірте адресу сторінки.'),
          ).toBeVisible();
        });
      });
    }

    test('preserves the reset query and keeps it out of the rendered page', async ({
      page,
    }, testInfo) => {
      // The controlling mock worker never reaches page.route, so the
      // network-bound verification runs on the mock-disabled dev origin
      // (VITE_USE_MOCKS=false), like the recovery stub in
      // auth-recovery.spec.js. A canonical synthetic token that the stub
      // accepts proves a valid token is verified and never rendered.
      const origin = testInfo.project.metadata.mockDisabledOrigins.false;
      const token = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
      let verifyPayload;
      await page.route('**/api/auth/me', (route) =>
        route.fulfill(
          discoveryResponse(role === 'anonymous' ? undefined : role),
        ),
      );
      await page.route('**/api/auth/csrf', (route) =>
        route.fulfill({
          status: 200,
          headers: { 'Content-Type': 'application/json' },
          json: { token: 'auth-recovery-spec-token' },
        }),
      );
      await page.route('**/api/auth/recovery/verify', async (route) => {
        verifyPayload = route.request().postDataJSON();
        return route.fulfill({
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          },
          json: { accountHint: 'e•••@example.test' },
        });
      });
      const path = `/reset-password?token=${token}`;
      await page.goto(origin + path);
      await expectRoute(page, origin, path, 'Новий пароль', false);
      await expect(page.getByText('e•••@example.test')).toBeVisible();
      expect(verifyPayload).toEqual({ token });
      await expect(page.locator('body')).not.toContainText(token);
      await expectEmptyCredentialStorage(page);
    });

    if (role === 'anonymous') {
      test('stays at login after reloading a protected-route redirect', async ({
        page,
        baseURL,
      }) => {
        await page.goto(baseURL + '/stock/42');
        await expectRoute(page, baseURL, '/login', 'Вхід', false);
        await page.reload();
        await expectRoute(page, baseURL, '/login', 'Вхід', false);
        await expectEmptyCredentialStorage(page);
      });
      return;
    }

    for (const [size, viewport] of Object.entries(viewports)) {
      const matrixRole = role === 'employee' ? 'Employee' : 'Owner';
      const protectedPath = role === 'owner' ? '/purchase' : '/stock';
      const protectedHeading = role === 'owner' ? 'Закупівля' : 'Склад';

      test(`mock expiry returns to login from a protected route on ${size}`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize(viewport);
        const origin = testInfo.project.metadata[`${role}Url`];
        // The mock session fixture only applies elapsed time to a
        // shared-partition session (see mock-mode.spec.js), so install
        // a partition selector before the first navigation.
        await page.addInitScript(
          (selector) =>
            globalThis.sessionStorage.setItem(
              'zapasok-mock-partition',
              selector,
            ),
          `t029-${role}-${size}`,
        );
        await page.goto(origin + protectedPath);
        await expectRoute(
          page,
          origin,
          protectedPath,
          protectedHeading,
          true,
          size,
        );
        await page.evaluate(() =>
          globalThis.sessionStorage.setItem(
            'zapasok-mock-elapsed',
            String(30 * 60 * 1000),
          ),
        );
        await page.reload();
        await expectRoute(page, origin, '/login', 'Вхід', false, size);
        await expect(
          page
            .getByRole('main')
            .getByRole('heading', { name: protectedHeading, exact: true }),
        ).toHaveCount(0);
      });

      test(`authoritative 401 ends the session on the next protected request on ${size}`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize(viewport);
        const origin = testInfo.project.metadata.mockDisabledOrigins.false;
        let expired = false;
        await page.route('**/api/auth/me', (route) =>
          route.fulfill(
            expired ? discoveryResponse() : discoveryResponse(matrixRole),
          ),
        );
        await page.route('**/api/auth/csrf', (route) =>
          route.fulfill({
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
            },
            json: { token: 'routes-matrix-token' },
          }),
        );
        // Visit login first so Back has a deterministic prior app entry
        // (direct entry from about:blank would navigate away instead).
        await page.goto(origin + '/login');
        await expectRoute(page, origin, '/login', 'Вхід', false, size);
        await page.goto(origin + protectedPath);
        await expectRoute(
          page,
          origin,
          protectedPath,
          protectedHeading,
          true,
          size,
        );
        expired = true;
        await page.reload();
        await expectRoute(page, origin, '/login', 'Вхід', false, size);
        await expect(
          page
            .getByRole('main')
            .getByRole('heading', { name: protectedHeading, exact: true }),
        ).toHaveCount(0);
        await page.goBack();
        await expect(page).toHaveURL(origin + '/login');
        await expect(
          page
            .getByRole('main')
            .getByRole('heading', { name: protectedHeading, exact: true }),
        ).toHaveCount(0);
        await expect(
          page
            .getByRole('main')
            .getByRole('heading', { name: 'Вхід', exact: true }),
        ).toBeVisible();
      });

      test(`a rejected sign-out CSRF attempt preserves the session on ${size}`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize(viewport);
        const origin = testInfo.project.metadata[`${role}Url`];
        await page.goto(origin + protectedPath);
        await expectRoute(
          page,
          origin,
          protectedPath,
          protectedHeading,
          true,
          size,
        );
        expect(
          await browserAuthRequest(page, 'logout', { token: 'wrong-token' }),
        ).toMatchObject({
          status: 403,
          data: { code: 'CSRF_REJECTED' },
        });
        expect(await browserAuthRequest(page, 'me')).toMatchObject({
          status: 200,
          data: { account: { role: matrixRole } },
        });
        await page.reload();
        await expectRoute(
          page,
          origin,
          protectedPath,
          protectedHeading,
          true,
          size,
        );
      });
    }

    for (const [name, viewport] of Object.entries(viewports)) {
      test(`renders the real authenticated shell after reload on ${name}`, async ({
        page,
      }, testInfo) => {
        const origin = testInfo.project.metadata[`${role}Url`];
        const [path, heading] =
          role === 'owner' ? ['/purchase', 'Закупівля'] : ['/stock', 'Склад'];
        const mobile = name === 'mobile';
        await page.setViewportSize(viewport);
        await page.goto(origin + path);
        const mainHeading = page.getByRole('main').getByRole('heading', {
          name: heading,
          exact: true,
        });
        await expect(mainHeading).toBeVisible();
        await expectEmptyCredentialStorage(page);
        await page.reload();
        await expect(page).toHaveURL(origin + path);
        await expect(mainHeading).toBeVisible();

        const nav = page.getByRole('navigation', {
          name: mobile ? mobileNav : desktopNav,
        });
        await expect(nav).toBeVisible();
        await expect(
          page.getByRole('navigation', {
            name: mobile ? desktopNav : mobileNav,
          }),
        ).toHaveCount(0);

        const links = nav.getByRole('link');
        const labels = [
          'Сьогодні',
          'Склад',
          mobile ? 'Прийом' : 'Надходження',
          mobile ? 'Зміна' : 'Закриття зміни',
        ];
        const destinations = ['/', '/stock', '/receive', '/shift'];
        const adminButton = page.getByRole('button', { name: adminLabel });
        if (role === 'owner') {
          labels.push('Закупівля');
          destinations.push('/purchase');
          if (!mobile) {
            labels.push('Продукти', 'Постачальники');
            destinations.push('/products', '/suppliers');
          }
        } else {
          await expect(
            page.locator(
              'a[href="/purchase"], a[href="/products"], a[href="/suppliers"]',
            ),
          ).toHaveCount(0);
        }
        await expect(links).toHaveText(labels);
        for (const [index, destination] of destinations.entries()) {
          await expect(links.nth(index)).toHaveAttribute('href', destination);
        }
        await expect(nav.getByRole('link', { name: heading })).toHaveAttribute(
          'aria-current',
          'page',
        );
        await expect(adminButton).toHaveCount(
          role === 'owner' && mobile ? 1 : 0,
        );
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const screenshot = testInfo.outputPath(`${role}-${name}.png`);
        await page.screenshot({ path: screenshot });
        await testInfo.attach(`${role}-${name}`, {
          path: screenshot,
          contentType: 'image/png',
        });

        if (role === 'owner' && mobile) {
          await adminButton.click();
          const admin = page.getByRole('navigation', { name: adminLabel });
          await expect(admin.getByRole('link')).toHaveText([
            'Продукти',
            'Постачальники',
          ]);
          await expect(
            admin.getByRole('link', { name: 'Продукти' }),
          ).toHaveAttribute('href', '/products');
          await testInfo.attach('owner-mobile-administration', {
            body: await page.screenshot(),
            contentType: 'image/png',
          });
          await admin.getByRole('link', { name: 'Постачальники' }).click();
          await expect(page).toHaveURL(origin + '/suppliers');
          await expect(
            page
              .getByRole('main')
              .getByRole('heading', { name: 'Постачальники' }),
          ).toBeVisible();
        }
        await expectEmptyCredentialStorage(page);
      });
    }
  });
}
