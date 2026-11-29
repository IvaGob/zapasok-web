import { stdout } from 'node:process';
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

for (const [name, viewport] of Object.entries(viewports)) {
  test(`shows keyboard-accessible navigation on ${name} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const response = await page.goto('/tests/fixtures/layout.html');
    expect(response.ok()).toBe(true);

    const desktop = name === 'desktop';
    const nav = page.getByRole('navigation', {
      name: desktop ? 'Основна навігація' : 'Нижня навігація',
    });
    const hiddenNav = page.getByRole('navigation', {
      name: desktop ? 'Нижня навігація' : 'Основна навігація',
      includeHidden: true,
    });
    await expect(nav).toBeVisible();
    await expect(hiddenNav).toHaveCount(1);
    await expect(hiddenNav).toBeHidden();

    const heading = page.getByRole('heading', { name: 'Сьогодні' });
    await expect(heading).toBeVisible();
    const links = nav.getByRole('link');
    await expect(links).toHaveText([
      'Сьогодні',
      'Склад',
      'Прийом',
      'Зміна',
      'Закупівля',
    ]);
    await expect(links.first()).toHaveAttribute('aria-current', 'page');
    const receive = nav.getByRole('link', { name: 'Прийом' });
    const receiveIcon = receive.locator('span');
    await expect(receive).not.toHaveAttribute('aria-current', 'page');
    await expect(receiveIcon).toHaveCSS(
      'background-color',
      desktop ? 'rgba(0, 0, 0, 0)' : 'rgb(47, 93, 80)',
    );
    if (!desktop) {
      await expect(receiveIcon).toHaveCSS('color', 'rgb(255, 255, 255)');
    }
    const inter = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].some(
        (font) => font.family === 'Inter Variable' && font.status === 'loaded',
      );
    });
    expect(inter).toBe(true);

    const screenshot = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path: screenshot });
    await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });

    const targets = [];
    for (const link of await links.all()) {
      await expect(link).toBeInViewport({ ratio: 1 });
      const { width, height } = await link.boundingBox();
      const label = await link.textContent();
      targets.push({ label, width, height });
      expect(width, label).toBeGreaterThanOrEqual(44);
      expect(height, label).toBeGreaterThanOrEqual(44);
    }

    const contrast = [];
    for (const text of [heading, ...(await links.all())]) {
      const colors = await text.evaluate((element) => {
        const view = element.ownerDocument.defaultView;
        const foreground = view.getComputedStyle(element).color;
        for (let current = element; current; current = current.parentElement) {
          const background = view.getComputedStyle(current).backgroundColor;
          if (background !== 'rgba(0, 0, 0, 0)')
            return { foreground, background };
        }
        throw new Error('Missing opaque background');
      });
      const foreground = luminance(colors.foreground);
      const background = luminance(colors.background);
      const ratio =
        (Math.max(foreground, background) + 0.05) /
        (Math.min(foreground, background) + 0.05);
      const label = await text.textContent();
      contrast.push({ label, ...colors, ratio });
      expect(ratio, label).toBeGreaterThanOrEqual(4.5);
    }

    const evidence = { viewport, targets, contrast };
    stdout.write(JSON.stringify(evidence) + '\n');
    await testInfo.attach('measurements', {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json',
    });

    for (const link of await links.all()) {
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      await expect(link).toHaveCSS('outline-style', 'solid');
    }
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'Закупівля' }),
    ).toBeVisible();
    await expect(links.last()).toHaveAttribute('aria-current', 'page');
    await expect(links.first()).not.toHaveAttribute('aria-current', 'page');

    if (!desktop) {
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(receive).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(receive).toHaveAttribute('aria-current', 'page');
      await expect(receiveIcon).toHaveCSS(
        'background-color',
        'rgb(47, 93, 80)',
      );
      await expect(receiveIcon).toHaveCSS('color', 'rgb(255, 255, 255)');
    }
  });
}
