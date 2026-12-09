import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

// Expectations come from the route contract, independently of AppRouter.
const routeGroups = {
  public: [
    ['/login', 'Вхід'],
    ['/forgot-password', 'Відновлення пароля'],
    ['/forgot-password/sent', 'Перевірте пошту'],
    ['/reset-password', 'Новий пароль'],
    ['/reset-password/done', 'Пароль змінено'],
  ],
  authenticated: [
    ['/', 'Сьогодні'],
    ['/stock', 'Склад'],
    ['/stock/42', 'Продукт'],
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

async function expectRoute(page, origin, path, heading, authenticated) {
  await expect(page).toHaveURL(origin + path);
  await expect(
    page.getByRole('main').getByRole('heading', { name: heading, exact: true }),
  ).toBeVisible();
  if (authenticated) {
    await expect(
      page.getByRole('navigation', { name: desktopNav }),
    ).toBeVisible();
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

    for (const [group, routes] of Object.entries(routeGroups)) {
      for (const [path, heading] of routes) {
        test(`opens ${path} directly`, async ({ page, baseURL }, testInfo) => {
          const origin = testInfo.project.metadata[`${role}Url`] ?? baseURL;
          const response = await page.goto(origin + path);
          expect(response.ok()).toBe(true);

          if (role === 'anonymous' && group !== 'public') {
            await expectRoute(page, origin, '/login', 'Вхід', false);
          } else if (role === 'employee' && group === 'owner') {
            await expectRoute(page, origin, '/', 'Сьогодні', true);
          } else {
            await expectRoute(page, origin, path, heading, group !== 'public');
          }
        });
      }
    }

    test('preserves the reset query and keeps it out of the rendered page', async ({
      page,
      baseURL,
    }, testInfo) => {
      const origin = testInfo.project.metadata[`${role}Url`] ?? baseURL;
      const path = '/reset-password?token=fixture';
      await page.goto(origin + path);
      await expectRoute(page, origin, path, 'Новий пароль', false);
      await expect(page.locator('body')).not.toContainText('fixture');
      await expectEmptyCredentialStorage(page);
    });

    test('renders the Ukrainian 404 at an unknown URL', async ({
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
      );
      await expect(page.getByText('Перевірте адресу сторінки.')).toBeVisible();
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
