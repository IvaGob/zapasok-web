import { stdout } from 'node:process';
import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

function relativeLuminance(rgb) {
  const channels = rgb.match(/[\d.]+/g).map(Number);
  expect(channels).toHaveLength(3);
  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

for (const [name, viewport] of Object.entries(viewports)) {
  test(`renders the Ukrainian shell at ${name} size`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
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

    const screenshot = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path: screenshot });
    await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });

    const measurements = [];
    for (const text of [heading, description]) {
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
      .count();
    const evidence = {
      project: testInfo.project.name,
      viewport,
      measurements,
      targets,
    };
    stdout.write(JSON.stringify(evidence) + '\n');
    await testInfo.attach('measurements', {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json',
    });
    for (const { text, ratio } of measurements) {
      expect(ratio, text).toBeGreaterThanOrEqual(4.5);
    }
    expect(targets).toBe(0);
  });
}
