import { URL } from 'node:url';
import { expect } from '@playwright/test';
import { discoveryPath } from '../fixtures/discovery.js';
import { viewports } from '../e2e/fixtures/viewports.js';

const shellOrigin = 'http://127.0.0.1:5176';

export const shellServer = {
  command:
    'npm run dev -- --host 127.0.0.1 --port 5176 --strictPort --bypass-lock',
  url: shellOrigin,
  env: { VITE_USE_MOCKS: 'true', VITE_MOCK_ROLE: 'owner' },
  timeout: 30_000,
  reuseExistingServer: false,
};

export const shellContext = {
  browserName: 'chromium',
  headless: true,
  deviceScaleFactor: 1,
  locale: 'uk-UA',
  timezoneId: 'UTC',
  colorScheme: 'light',
  reducedMotion: 'reduce',
};

export const shellUrl = `${shellOrigin}/tests/fixtures/shell.html`;
export const shellTime = '2026-11-29T12:00:00.000Z';

export const shellCaptures = [
  {
    name: 'shell-desktop.png',
    viewport: viewports.desktop,
    navigation: 'Основна навігація',
  },
  {
    name: 'shell-mobile.png',
    viewport: viewports.mobile,
    navigation: 'Нижня навігація',
  },
];

export async function captureShell(page, { viewport, navigation }) {
  await page.setViewportSize(viewport);
  await page.clock.setFixedTime(new Date(shellTime));
  const [discovery, response] = await Promise.all([
    page.waitForResponse(shellOrigin + discoveryPath),
    page.goto(shellUrl),
  ]);
  expect(discovery.fromServiceWorker()).toBe(true);
  expect(discovery.status()).toBe(200);
  expect(response.ok()).toBe(true);
  await expect(page).toHaveURL(shellUrl);
  await expect(
    page
      .getByRole('main')
      .getByRole('heading', { name: 'Сьогодні', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: navigation }).getByRole('link', {
      name: 'Закупівля',
    }),
  ).toBeVisible();

  const interLoaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some(
      (font) =>
        font.family === 'Inter Variable' &&
        font.status === 'loaded' &&
        font.unicodeRange.includes('U+400-45F'),
    );
  });
  expect(interLoaded, 'The bundled Inter font must load before capture').toBe(
    true,
  );

  return page.screenshot({
    type: 'png',
    fullPage: false,
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
  });
}

export const shellCandidateDir = new URL(
  '../../.sdd/artifacts/shell-signout/',
  import.meta.url,
);
export const shellCaptureManifestName = 'capture-manifest.json';
export const shellRepeatManifestName = 'repeat-manifest.json';

export function chromiumRevisionFromExecutablePath(executablePath) {
  const match = /chromium-(\d+)/.exec(executablePath ?? '');
  return match ? match[1] : null;
}
