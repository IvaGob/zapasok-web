import { stdout } from 'node:process';
import { URLSearchParams } from 'node:url';
import { expect, test } from '@playwright/test';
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

async function capture(page, testInfo, name) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const screenshot = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshot });
  await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });

  const contrast = [];
  const text = page
    .locator('main h1, main h2, main p, nav a, aside > div, aside > div > span')
    .filter({ visible: true });
  for (const item of await text.all()) {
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
  for (const target of await page.getByRole('link').all()) {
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

for (const [name, viewport] of Object.entries(viewports)) {
  test(`renders guarded and public views at ${name} size @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const openFixture = (path, role) => {
      const params = new URLSearchParams({ path, role });
      return page.goto(`/tests/fixtures/routing.html?${params}`);
    };

    const resetPath = '/reset-password?token=fixture';
    await openFixture(resetPath, 'Owner');
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'Новий пароль' }),
    ).toBeVisible();
    await expect(page).toHaveURL(
      (url) => url.pathname + url.search === resetPath,
    );
    await expect(page.locator('body')).not.toContainText('fixture');
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await capture(page, testInfo, `${name}-public`);

    await openFixture('/stock/42', 'Employee');
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'Продукт' }),
    ).toBeVisible();
    const nav = page.getByRole('navigation', {
      name: name === 'desktop' ? 'Основна навігація' : 'Нижня навігація',
    });
    await expect(nav.getByRole('link')).toHaveText(['Сьогодні']);
    await expect(
      page.locator(
        'a[href="/purchase"], a[href="/products"], a[href="/suppliers"]',
      ),
    ).toHaveCount(0);
    await capture(page, testInfo, `${name}-authenticated`);
    await page.keyboard.press('Tab');
    const home = nav.getByRole('link', { name: 'Сьогодні' });
    await expect(home).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(home).toHaveAttribute('aria-current', 'page');
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'Сьогодні' }),
    ).toBeVisible();

    await page.goto('/purchase');
    await expect(page).toHaveURL(/\/login$/);
    const loginHeading = page.getByRole('main').getByRole('heading', {
      name: 'Вхід',
      level: 2,
    });
    await expect(loginHeading).toBeVisible();
    await expect(loginHeading).toHaveCSS('font-size', '17px');
    await expect(loginHeading).toHaveCSS('font-weight', '700');
    await expect(loginHeading).toHaveCSS('margin-top', '16px');
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await capture(page, testInfo, `${name}-anonymous-redirect`);
  });
}

test('built bootstrap ignores a role query and redirects protected access @preview-only', async ({
  page,
}) => {
  await page.goto('/purchase?role=Owner');
  await expect(page).toHaveURL(
    (url) => url.pathname === '/login' && !url.search,
  );
  await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();

  const fixture = await page.request.get('/tests/fixtures/routing.html');
  expect(await fixture.text()).not.toContain('./routing.jsx');
});
