import { stdout } from 'node:process';
import { expect, test } from '@playwright/test';
import { discoveryResponse } from '../fixtures/discovery.js';
import { viewports } from './fixtures/viewports.js';

function luminance(rgb) {
  const channels = rgb.match(/[\d.]+/g).map(Number);
  expect(channels).toHaveLength(3);
  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

async function scrollItemIntoView(item) {
  await item.evaluate((element) => {
    const view = element.ownerDocument.defaultView;
    let scroller = element.parentElement;
    while (scroller) {
      const { overflowY } = view.getComputedStyle(scroller);
      if (
        (overflowY === 'auto' || overflowY === 'scroll') &&
        scroller.scrollHeight > scroller.clientHeight
      ) {
        const rect = element.getBoundingClientRect();
        const container = scroller.getBoundingClientRect();
        if (rect.bottom > container.bottom) {
          scroller.scrollTop += rect.bottom - container.bottom;
        } else if (rect.top < container.top) {
          scroller.scrollTop -= container.top - rect.top;
        }
        break;
      }
      scroller = scroller.parentElement;
    }
    element.scrollIntoView({ block: 'center' });
  });
}

async function capture(page, testInfo, name) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const screenshot = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshot });
  await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });

  const contrast = [];
  const selectors =
    name === 'mobile-anonymous-redirect'
      ? 'main label, main button[type="submit"], main a'
      : 'main h1, main h2, main p, nav h2, nav a, header button, aside > div, aside > div > span';
  const text = page.locator(selectors).filter({ visible: true });
  for (const item of await text.all()) {
    await scrollItemIntoView(item);
    await expect(item).toBeInViewport({ ratio: 1 });
    const { foreground, background } = await item.evaluate((element) => {
      const view = element.ownerDocument.defaultView;
      const foreground = view.getComputedStyle(element).color;
      for (let current = element; current; current = current.parentElement) {
        const background = view.getComputedStyle(current).backgroundColor;
        if (background !== 'rgba(0, 0, 0, 0)')
          return { foreground, background };
      }
      throw new Error('Missing opaque background');
    });
    const values = [luminance(foreground), luminance(background)];
    const ratio = (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
    const label = await item.textContent();
    expect(ratio, label).toBeGreaterThanOrEqual(4.5);
    contrast.push({ label, foreground, background, ratio });
  }

  const targets = [];
  for (const target of await page
    .getByRole('link')
    .or(page.getByRole('button'))
    .all()) {
    await scrollItemIntoView(target);
    await expect(target).toBeInViewport({ ratio: 1 });
    const { width, height } = await target.boundingBox();
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
    targets.push({ label: await target.textContent(), width, height });
  }

  const evidence = { name, viewport: page.viewportSize(), contrast, targets };
  stdout.write(JSON.stringify(evidence) + '\n');
  await testInfo.attach(`${name}-measurements`, {
    body: JSON.stringify(evidence, null, 2),
    contentType: 'application/json',
  });
}

async function expectSingleRow(nav) {
  await nav.evaluate(() => document.fonts.ready.then(() => undefined));
  const links = await nav.getByRole('link').all();
  const boxes = await Promise.all(links.map((link) => link.boundingBox()));
  expect(new Set(boxes.map(({ y }) => y)).size).toBe(1);
  expect(await nav.evaluate((element) => element.scrollWidth)).toBe(
    (await nav.boundingBox()).width,
  );
  for (const link of links) {
    const { label, lines, fits } = await link.evaluate((element) => {
      const { Node } = element.ownerDocument.defaultView;
      const text = Array.from(element.childNodes).find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
      );
      const range = document.createRange();
      range.selectNodeContents(text);
      const bounds = element.getBoundingClientRect();
      const rects = Array.from(range.getClientRects());
      return {
        label: text.textContent,
        lines: rects.length,
        fits: rects.every(
          (rect) => rect.left >= bounds.left && rect.right <= bounds.right,
        ),
      };
    });
    expect(lines, `${label} line count`).toBe(1);
    expect(fits, `${label} fits within its link`).toBe(true);
  }
}

for (const [name, viewport] of Object.entries(viewports)) {
  test(`renders guarded and public views at ${name} size @dev-only`, async ({
    page,
  }, testInfo) => {
    const isFocusedByKeyboard = async (locator) => {
      const handle = await locator.elementHandle();
      return handle.evaluate((element) => document.activeElement === element);
    };
    await page.setViewportSize(viewport);
    const { employeeUrl, ownerUrl } = testInfo.project.metadata;
    const resetPath = '/reset-password?token=fixture';
    await page.goto(ownerUrl + resetPath);
    // 'fixture' is not a canonical recovery token, so the locally verified
    // query fails closed to the invalid-link state without any request;
    // the approved query is still preserved and never rendered.
    await expect(
      page
        .getByRole('main')
        .getByRole('heading', { name: 'Посилання недійсне' }),
    ).toBeVisible();
    await expect(page).toHaveURL(
      (url) => url.pathname + url.search === resetPath,
    );
    await expect(page.locator('body')).not.toContainText('fixture');
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await capture(page, testInfo, `${name}-public`);

    await page.goto(employeeUrl + '/stock/42');
    await expect(
      page
        .getByRole('main')
        .getByRole('heading', { name: 'Молоко пастеризоване 2,5%' }),
    ).toBeVisible();
    const nav = page.getByRole('navigation', {
      name: name === 'desktop' ? 'Основна навігація' : 'Нижня навігація',
    });
    const employeeDestinations = [
      ['Сьогодні', '/'],
      ['Склад', '/stock'],
      [name === 'desktop' ? 'Надходження' : 'Прийом', '/receive'],
      [name === 'desktop' ? 'Закриття зміни' : 'Зміна', '/shift'],
    ];
    await expect(nav.getByRole('link')).toHaveText(
      employeeDestinations.map(([label]) => label),
    );
    await expect(
      page.locator(
        'a[href="/purchase"], a[href="/products"], a[href="/suppliers"]',
      ),
    ).toHaveCount(0);
    const adminButton = page.getByRole('button', { name: 'Адмінка' });
    await expect(adminButton).toHaveCount(0);
    if (name === 'mobile') await expectSingleRow(nav);
    await capture(page, testInfo, `${name}-authenticated`);
    if (name === 'mobile') {
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Tab');
    const home = nav.getByRole('link', { name: 'Сьогодні' });
    await expect(home).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(home).toHaveAttribute('aria-current', 'page');
    await expect(
      page
        .getByRole('main')
        .getByRole('heading', { name: 'Сьогодні', exact: true }),
    ).toBeVisible();

    await page.goto(ownerUrl + '/purchase');
    const adminDestinations = [
      ['Продукти', '/products'],
      ['Постачальники', '/suppliers'],
    ];
    const destinations = [
      ...employeeDestinations,
      ['Закупівля', '/purchase'],
      ...(name === 'desktop' ? adminDestinations : []),
    ];
    await expect(nav.getByRole('link')).toHaveText(
      destinations.map(([label]) => label),
    );
    await expect(nav.getByRole('link', { name: 'Закупівля' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await capture(page, testInfo, `${name}-owner`);
    if (name === 'mobile') {
      await expectSingleRow(nav);
      await page.setViewportSize({ ...viewport, width: 320 });
      await expectSingleRow(nav);
      await capture(page, testInfo, 'mobile-owner-320');
      await page.setViewportSize(viewport);

      const admin = page.getByRole('navigation', { name: 'Адмінка' });
      await expect(admin).toHaveCount(0);
      await page.keyboard.press('Tab');
      await expect(adminButton).toBeFocused();
      await expect(adminButton).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Tab');
      await expect(
        page.getByRole('button', { name: /Вийти|Виходимо/ }),
      ).toBeFocused();
      await expect(
        page.getByRole('button', { name: /Вийти|Виходимо/ }),
      ).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Shift+Tab');
      await expect(adminButton).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(adminButton).toHaveAttribute('aria-expanded', 'true');
      await expect(admin.getByRole('link')).toHaveText(
        adminDestinations.map(([label]) => label),
      );
      await capture(page, testInfo, 'mobile-owner-administration');
      await page.keyboard.press('Tab');
      await expect(admin.getByRole('link', { name: 'Продукти' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(adminButton).toBeFocused();
      await expect(adminButton).toHaveAttribute('aria-expanded', 'false');
      await expect(admin).toHaveCount(0);
    } else {
      await expect(adminButton).toHaveCount(0);
      await expect(
        nav.getByRole('region', { name: 'Адмінка' }).getByRole('link'),
      ).toHaveText(adminDestinations.map(([label]) => label));
    }
    if (name === 'mobile') {
      await page.keyboard.press('Tab');
      await expect(
        page.getByRole('button', { name: /Вийти|Виходимо/ }),
      ).toBeFocused();
      // The purchase page contributes its own focusable actions between
      // the shell header and the bottom navigation, so tab forward to
      // the first destination instead of assuming a fixed tab count.
      const homeLink = nav.getByRole('link', { name: 'Сьогодні' });
      for (
        let step = 0;
        step < 20 && !(await isFocusedByKeyboard(homeLink));
        step += 1
      ) {
        await page.keyboard.press('Tab');
      }
      await expect(homeLink).toBeFocused();
    }
    let firstDestination = true;
    for (const [label, path] of destinations) {
      if (!(name === 'mobile' && firstDestination)) {
        await page.keyboard.press('Tab');
      }
      firstDestination = false;
      const link = nav.getByRole('link', { name: label });
      await expect(link).toBeFocused();
      await expect(link).toHaveCSS('outline-style', 'solid');
      await expect(link).toHaveAttribute('href', path);
    }
    if (name === 'mobile') {
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/purchase$/);
      for (
        let step = 0;
        step < 30 && !(await isFocusedByKeyboard(adminButton));
        step += 1
      ) {
        await page.keyboard.press('Shift+Tab');
      }
      await expect(adminButton).toBeFocused();
      await page.keyboard.press('Space');
      const admin = page.getByRole('navigation', { name: 'Адмінка' });
      for (const [label, path] of adminDestinations) {
        await page.keyboard.press('Tab');
        const link = admin.getByRole('link', { name: label });
        await expect(link).toBeFocused();
        await expect(link).toHaveCSS('outline-style', 'solid');
        await expect(link).toHaveAttribute('href', path);
      }
    }
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/suppliers$/);
    await expect(
      page.getByRole('main').getByRole('heading', {
        name: 'Постачальники',
      }),
    ).toBeVisible();
    if (name === 'mobile') {
      await expect(adminButton).toBeFocused();
      await expect(adminButton).toHaveAttribute('aria-expanded', 'false');
    }
    await page.reload();
    await expect(page).toHaveURL(/\/suppliers$/);
    await expect(
      page.getByRole('heading', { name: 'Постачальники' }),
    ).toBeVisible();

    await page.goto('/purchase');
    await expect(page).toHaveURL(/\/login$/);
    const loginHeading = page.getByRole('main').getByRole('heading', {
      name: 'Вхід',
      level: 1,
    });
    await expect(loginHeading).toBeVisible();
    await expect(page.getByLabel('Логін')).toBeInViewport();
    await expect(page.getByLabel('Пароль', { exact: true })).toHaveAttribute(
      'type',
      'password',
    );
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await capture(page, testInfo, `${name}-anonymous-redirect`);
  });
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`failed sign-out keeps the shell and retries on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    let logoutAttempts = 0;
    await page.route('**/api/auth/me', (route) =>
      route.fulfill(discoveryResponse('Owner')),
    );
    await page.route('**/api/auth/csrf', (route) =>
      route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
        json: { token: 'routing-shell-signout-token' },
      }),
    );
    await page.route('**/api/auth/logout', async (route) => {
      logoutAttempts += 1;
      if (logoutAttempts === 1) {
        return route.fulfill({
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
      }
      return route.fulfill({
        status: 204,
        headers: { 'Cache-Control': 'no-store' },
      });
    });
    const scope =
      size === 'desktop'
        ? page.getByRole('complementary', { name: 'Бічна панель' })
        : page.locator('header');
    const signOut = scope.getByRole('button', { name: /Вийти|Виходимо/ });
    await page.goto(origin + '/');
    await expect(
      page
        .getByRole('main')
        .getByRole('heading', { name: 'Сьогодні', exact: true }),
    ).toBeVisible();
    await signOut.click();
    await expect(scope.getByRole('alert')).toHaveText(
      'Сервіс тимчасово недоступний. Спробуйте пізніше.',
    );
    await expect(page).toHaveURL(origin + '/');
    await expect(
      page
        .getByRole('main')
        .getByRole('heading', { name: 'Сьогодні', exact: true }),
    ).toBeVisible();
    await expect(signOut).toBeEnabled();
    await expect(signOut).toContainText('Вийти');
    await signOut.click();
    await expect(page).toHaveURL(origin + '/login');
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    expect(logoutAttempts).toBe(2);
  });
}

test('built bootstrap ignores a role query and redirects protected access @preview-only', async ({
  page,
}) => {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill(discoveryResponse()),
  );
  await page.goto('/purchase?role=Owner');
  await expect(page).toHaveURL(
    (url) => url.pathname === '/login' && !url.search,
  );
  await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();

  const fixture = await page.request.get('/tests/fixtures/routing.html');
  expect(await fixture.text()).not.toContain('./routing.jsx');
});
