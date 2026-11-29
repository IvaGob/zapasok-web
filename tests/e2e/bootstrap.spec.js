import { stdout } from 'node:process';
import { URL } from 'node:url';
import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

test(
  'the flagged Owner launch opens the purchase route without storing credentials',
  { tag: '@dev-only' },
  async ({ page }, testInfo) => {
    const { ownerUrl } = testInfo.project.metadata;
    await page.goto(`${ownerUrl}/purchase`);
    await expect(page).toHaveURL(`${ownerUrl}/purchase`);
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'Закупівля' }),
    ).toBeVisible();
    expect(await page.evaluate(() => globalThis.localStorage.length)).toBe(0);
    expect(await page.evaluate(() => globalThis.sessionStorage.length)).toBe(0);
    expect(await page.context().cookies()).toEqual([]);
    await testInfo.attach('owner-purchase', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  },
);

for (const flag of ['absent', 'false', 'production']) {
  test(
    `the Owner launch stays anonymous with mocks ${flag}`,
    { tag: flag === 'production' ? '@preview-only' : '@dev-only' },
    async ({ page, baseURL }, testInfo) => {
      const origin =
        flag === 'production'
          ? baseURL
          : testInfo.project.metadata.mockDisabledOrigins[flag];
      await page.goto(`${origin}/purchase`);
      await expect(page).toHaveURL(`${origin}/login`);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    },
  );
}

function relativeLuminance(rgb) {
  const channels = rgb.match(/[\d.]+/g).map(Number);
  expect(channels).toHaveLength(3);
  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

async function verifyAccessibility(
  page,
  testInfo,
  viewport,
  textElements,
  extra,
) {
  const measurements = [];
  for (const text of textElements) {
    const colors = await text.evaluate((element) => {
      const view = element.ownerDocument.defaultView;
      const foreground = view.getComputedStyle(element).color;
      // Chromium's light canvas is white when the entire ancestor chain is transparent.
      let background = 'rgb(255, 255, 255)';
      for (let current = element; current; current = current.parentElement) {
        const color = view.getComputedStyle(current).backgroundColor;
        if (color !== 'rgba(0, 0, 0, 0)') {
          background = color;
          break;
        }
      }
      return { foreground, background };
    });
    const foreground = relativeLuminance(colors.foreground);
    const background = relativeLuminance(colors.background);
    const ratio =
      (Math.max(foreground, background) + 0.05) /
      (Math.min(foreground, background) + 0.05);
    measurements.push({ text: await text.textContent(), ...colors, ratio });
  }

  const targets = await page
    .locator(
      'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]',
    )
    .filter({ visible: true })
    .evaluateAll((elements) =>
      elements.map((element) => {
        const { width, height } = element.getBoundingClientRect();
        return { tag: element.tagName, width, height };
      }),
    );
  const evidence = {
    project: testInfo.project.name,
    viewport,
    measurements,
    ...extra,
    targets,
    targetSizeCheck: targets.length
      ? 'applicable'
      : 'inapplicable (no controls)',
  };
  stdout.write(JSON.stringify(evidence) + '\n');
  await testInfo.attach('measurements', {
    body: JSON.stringify(evidence, null, 2),
    contentType: 'application/json',
  });
  for (const { text, ratio } of measurements) {
    expect(ratio, text).toBeGreaterThanOrEqual(4.5);
  }
  for (const { tag, width, height } of targets) {
    expect(width, tag).toBeGreaterThanOrEqual(44);
    expect(height, tag).toBeGreaterThanOrEqual(44);
  }
}

for (const [name, viewport] of Object.entries(viewports)) {
  test(`renders the Ukrainian shell at ${name} size`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const fontRequests = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'font') fontRequests.push(request.url());
    });
    const cyrillicResponse = page.waitForResponse(
      (response) =>
        response.request().resourceType() === 'font' &&
        /inter-cyrillic-wght-normal[^/]*\.woff2$/.test(
          new URL(response.url()).pathname,
        ),
    );
    const response = await page.goto('/');
    expect(response.ok()).toBe(true);
    await expect(page.locator('html')).toHaveAttribute('lang', 'uk');

    const main = page.getByRole('main');
    const heading = main.getByRole('heading', {
      level: 1,
      name: 'ЗапасОк',
      exact: true,
    });
    const description = main.getByText('Система обліку запасів', {
      exact: true,
    });
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(description).toBeInViewport({ ratio: 1 });
    await expect(heading).toBeVisible();
    await expect(description).toBeVisible();

    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const fontResponse = await cyrillicResponse;
    expect(fontResponse.ok()).toBe(true);
    const origin = new URL(response.url()).origin;
    expect(fontRequests.map((url) => new URL(url).origin)).toEqual(
      fontRequests.map(() => origin),
    );

    await expect(main).toHaveCSS(
      'padding',
      name === 'desktop' ? '40px' : '20px',
    );
    await expect(heading).toHaveCSS(
      'font-size',
      name === 'desktop' ? '30px' : '26px',
    );
    await expect(heading).toHaveCSS('font-weight', '700');
    await expect(description).toHaveCSS('font-size', '15px');
    await expect(description).toHaveCSS('font-weight', '400');
    await expect(main).toHaveCSS('font-family', '"Inter Variable", sans-serif');
    await expect(page.locator('body')).toHaveCSS(
      'background-color',
      'rgb(247, 245, 241)',
    );
    await expect(heading).toHaveCSS('color', 'rgb(31, 27, 22)');
    await expect(description).toHaveCSS('color', 'rgb(31, 27, 22)');

    // Chromium reports the font that actually supplied each rendered glyph.
    const session = await page.context().newCDPSession(page);
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    const { root } = await session.send('DOM.getDocument');
    const fontsByElement = {};
    for (const selector of ['main h1', 'main p']) {
      const { nodeId } = await session.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector,
      });
      const { fonts } = await session.send('CSS.getPlatformFontsForNode', {
        nodeId,
      });
      expect(fonts.length).toBeGreaterThan(0);
      for (const font of fonts) {
        expect(font.isCustomFont).toBe(true);
        expect(font.familyName).toMatch(/^Inter/);
        expect(font.glyphCount).toBeGreaterThan(0);
      }
      fontsByElement[selector] = fonts;
    }
    await session.detach();

    const screenshot = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path: screenshot });
    await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });

    await verifyAccessibility(
      page,
      testInfo,
      viewport,
      [heading, description],
      {
        fontRequests,
        fontsByElement,
      },
    );
  });

  test(`renders the Ukrainian 404 at ${name} size`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const response = await page.goto('/unknown-page');
    expect(response.ok()).toBe(true);
    await expect(page).toHaveURL('/unknown-page');
    await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
    const main = page.getByRole('main');
    const heading = main.getByRole('heading', {
      level: 1,
      name: '404 — Сторінку не знайдено',
      exact: true,
    });
    const description = main.getByText('Перевірте адресу сторінки.', {
      exact: true,
    });
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(description).toBeInViewport({ ratio: 1 });
    await expect(main).toHaveCSS(
      'padding',
      name === 'desktop' ? '40px' : '20px',
    );
    await expect(heading).toHaveCSS(
      'font-size',
      name === 'desktop' ? '30px' : '26px',
    );
    await expect(description).toHaveCSS('font-size', '13.5px');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const screenshot = testInfo.outputPath(`404-${name}.png`);
    await page.screenshot({ path: screenshot });
    await testInfo.attach(`404-${name}`, {
      path: screenshot,
      contentType: 'image/png',
    });
    await verifyAccessibility(page, testInfo, viewport, [heading, description]);
  });
}
