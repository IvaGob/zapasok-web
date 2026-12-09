import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

import { discoveryResponse } from '../fixtures/discovery.js';

const excludedModule =
  /(?:^|\/)(?:node_modules\/(?:msw|@mswjs)(?:\/|$)|src\/api\/mocks\/|tests\/fixtures\/)/;

test(
  'the build excludes browser mock code and assets',
  {
    tag: '@preview-only',
  },
  async () => {
    const testInfo = test.info();
    const { buildOutDir } = testInfo.project.metadata;
    const metadata = await readFile(
      join(buildOutDir, 'build-modules.json'),
      'utf8',
    );
    await testInfo.attach('build-modules', {
      body: metadata,
      contentType: 'application/json',
    });
    const chunks = JSON.parse(metadata);
    const files = (await readdir(buildOutDir, { recursive: true })).map(
      (file) => file.replaceAll('\\', '/'),
    );
    expect(
      files.filter((file) =>
        /(?:^|\/)(?:dev-public|fixtures|mocks)(?:\/|$)/.test(file),
      ),
    ).toEqual([]);
    const scripts = files.filter((file) => /\.[cm]?js$/.test(file));
    expect(scripts.length).toBeGreaterThan(0);
    expect(
      files.filter((file) => /(?:^|\/)mockServiceWorker\.js$/i.test(file)),
    ).toEqual([]);
    expect(Object.keys(chunks).sort()).toEqual(scripts.sort());

    const fixtureMarkers =
      /owner\.fixture|employee\.fixture|__fixtures__\/auth-session|zapasok-mock-partition|mockServiceWorker\.js/;
    for (const file of files.filter((file) =>
      /\.(?:[cm]?js|html|json|css|map)$/.test(file),
    )) {
      expect(await readFile(join(buildOutDir, file), 'utf8'), file).not.toMatch(
        fixtureMarkers,
      );
    }

    for (const [chunk, sourceIds] of Object.entries(chunks)) {
      expect(sourceIds.length, chunk).toBeGreaterThan(0);
      expect(
        sourceIds.filter((id) => excludedModule.test(id.replaceAll('\\', '/'))),
        `Mock or fixture modules in ${chunk}`,
      ).toEqual([]);
    }
  },
);

test(
  'the hostile preview stays closed without discovery and serves public views',
  {
    tag: '@preview-only',
  },
  async ({ page, context }, testInfo) => {
    const expectNoMockState = async () => {
      expect(
        await page.evaluate(async () => {
          const { serviceWorker } = globalThis.navigator;
          return {
            controlled: serviceWorker.controller !== null,
            registrations: (await serviceWorker.getRegistrations()).length,
            localStorage: globalThis.localStorage.length,
            sessionStorage: globalThis.sessionStorage.length,
          };
        }),
      ).toEqual({
        controlled: false,
        registrations: 0,
        localStorage: 0,
        sessionStorage: 0,
      });
      expect(await context.cookies()).toEqual([]);
    };

    for (const path of [
      '/api/auth/me',
      '/__fixtures__/auth-session/api/auth/me',
      '/mockServiceWorker.js',
    ]) {
      const response = await page.request.get(path, {
        headers: { 'X-Zapasok-Mock': '1', Accept: 'application/json' },
      });
      expect(response.status(), path).toBe(404);
      expect(response.headers()['set-cookie'], path).toBeUndefined();
    }

    const initialize = await page.request.post(
      '/__fixtures__/auth-session/initialize',
      {
        headers: { 'X-Zapasok-Mock': '1', Accept: 'application/json' },
      },
    );
    expect(initialize.status()).toBe(404);
    expect(initialize.headers()['set-cookie']).toBeUndefined();

    for (const path of ['/stock', '/purchase']) {
      expect((await page.goto(path)).ok()).toBe(true);
      await expect(page).toHaveURL(path);
      await expect(page.getByRole('status')).toHaveText(
        'Отримано неочікувану відповідь.',
      );
      await expect(
        page.getByRole('button', { name: 'Спробувати ще раз' }),
      ).toBeVisible();
      await expect(page.getByRole('navigation')).toHaveCount(0);
      await expect(page.getByRole('heading')).toHaveCount(0);
      await expectNoMockState();
    }

    for (const [path, heading, screenshot] of [
      ['/login', 'Вхід', 'login'],
      ['/forgot-password', 'Відновлення пароля', 'public'],
      ['/production-isolation-unknown', '404 — Сторінку не знайдено', '404'],
    ]) {
      expect((await page.goto(path)).ok()).toBe(true);
      await expect(page).toHaveURL(path);
      await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
      await expect(
        page
          .getByRole('main')
          .getByRole('heading', { name: heading, exact: true }),
      ).toBeVisible();
      const imagePath = testInfo.outputPath(`${screenshot}.png`);
      await page.screenshot({ path: imagePath });
      await testInfo.attach(screenshot, {
        path: imagePath,
        contentType: 'image/png',
      });
      await expectNoMockState();
    }
    await page.route('**/api/auth/me', (route) =>
      route.fulfill(discoveryResponse()),
    );
    await page.goto('/purchase?role=Owner');
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    await expectNoMockState();
  },
);
