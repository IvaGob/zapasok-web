import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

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
    const scripts = files.filter((file) => /\.[cm]?js$/.test(file));
    expect(scripts.length).toBeGreaterThan(0);
    expect(
      files.filter((file) => /(?:^|\/)mockServiceWorker\.js$/i.test(file)),
    ).toEqual([]);
    expect(Object.keys(chunks).sort()).toEqual(scripts.sort());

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
  'the preview stays anonymous and serves public views',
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

    for (const path of ['/stock', '/purchase']) {
      expect((await page.goto(path)).ok()).toBe(true);
      await expect(page).toHaveURL('/login');
      await expect(
        page.getByRole('heading', { name: 'Вхід', exact: true }),
      ).toBeVisible();
      await expectNoMockState();
    }

    for (const [path, heading, screenshot] of [
      ['/forgot-password', 'Забули пароль', 'public'],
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
  },
);
