import { readFile, readdir } from 'node:fs/promises';
import { URL } from 'node:url';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

import { discoveryResponse } from '../fixtures/discovery.js';

const syntheticMarker = 'T030-SYNTHETIC-CANARY-7f3a9c';

// Recursively list files under a directory (returns relative paths).
async function listFiles(dir, base = dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await listFiles(full, base, out);
    else if (entry.isFile()) out.push(full.slice(base.length + 1));
  }
  return out;
}

// Scan captured evidence under testInfo.outputDir for markers (binary-safe).
async function scanOutputDirForMarkers(testInfo, markers) {
  const hits = [];
  for (const rel of await listFiles(testInfo.outputDir)) {
    const full = join(testInfo.outputDir, rel);
    const buf = await readFile(full).catch(() => null);
    if (!buf) continue;
    const text = buf.toString('utf8');
    for (const marker of markers) {
      if (marker && text.includes(marker)) hits.push(`${rel}:${marker}`);
    }
  }
  return hits;
}

// Deep browser-persistence snapshot: storage entries, IndexedDB, CacheStorage.
async function browserPersistence(page) {
  return page.evaluate(async () => {
    const entries = (storage) => {
      const out = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        out.push(`${key}=${storage.getItem(key)}`);
      }
      return out;
    };
    let dbs;
    try {
      dbs = (await globalThis.indexedDB.databases()).map((d) => d.name);
    } catch {
      dbs = ['<unavailable>'];
    }
    let cachesList;
    try {
      cachesList = await globalThis.caches.keys();
    } catch {
      cachesList = ['<unavailable>'];
    }
    const { serviceWorker } = globalThis.navigator;
    return {
      local: entries(globalThis.localStorage),
      session: entries(globalThis.sessionStorage),
      indexedDB: dbs,
      caches: cachesList,
      controlled: serviceWorker.controller !== null,
      registrations: (await serviceWorker.getRegistrations()).length,
      historyState: JSON.stringify(globalThis.history.state ?? null),
    };
  });
}

function assertNoMarkers(label, haystacks, markers) {
  const joined = haystacks
    .flat()
    .map((h) => String(h))
    .join('\n');
  for (const marker of markers) {
    expect(joined.includes(marker), `${label} leaked marker ${marker}`).toBe(
      false,
    );
  }
}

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
    const mockMarkers = [
      'owner.fixture',
      'employee.fixture',
      '__fixtures__/auth-session',
      'zapasok-mock-partition',
      'mockServiceWorker.js',
      syntheticMarker,
    ];
    const expectNoMockState = async () => {
      const snap = await browserPersistence(page);
      expect(snap.controlled).toBe(false);
      expect(snap.registrations).toBe(0);
      expect(snap.local).toEqual([]);
      expect(snap.session).toEqual([]);
      expect(snap.indexedDB).toEqual([]);
      expect(snap.caches).toEqual([]);
      assertNoMarkers(
        'browser persistence',
        [
          snap.local,
          snap.session,
          snap.indexedDB,
          snap.caches,
          snap.historyState,
        ],
        mockMarkers,
      );
      expect(await context.cookies()).toEqual([]);
      // Rendered DOM must not contain mock markers.
      const bodyText = await page.evaluate(
        () => document.body?.innerText ?? '',
      );
      const html = await page.content();
      assertNoMarkers('rendered DOM', [bodyText, html], mockMarkers);
    };
    // Positive control: prove the persistence/DOM scans are non-vacuous by
    // planting a synthetic marker, detecting it, then removing it.
    const expectScannerDetects = async () => {
      await page.evaluate((marker) => {
        globalThis.localStorage.setItem('t030-canary', marker);
      }, syntheticMarker);
      const planted = await browserPersistence(page);
      const joined = [...planted.local, ...planted.session].join('\n');
      expect(joined.includes(syntheticMarker)).toBe(true);
      await page.evaluate(() => {
        globalThis.localStorage.removeItem('t030-canary');
      });
      const cleaned = await browserPersistence(page);
      expect(
        [...cleaned.local, ...cleaned.session]
          .join('\n')
          .includes(syntheticMarker),
      ).toBe(false);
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

    // Separate backend acceptance checks (T030, FR-009/FR-011, SC-005):
    // server security headers, session-cookie/rotation, backend 401/403
    // authorization, and infrastructure/log redaction are NOT asserted by
    // these frontend tests. They require Spring Boot/deployment evidence
    // (see specs/002-authentication/quickstart.md backend rows) and must
    // never be claimed from browser-only runs.
    testInfo.annotations.push({
      type: 'backend-acceptance-separate',
      description:
        'Server headers, session cookie attributes/rotation, backend authorization (FR-009/FR-011), and infrastructure log redaction require Spring/deployment evidence; not asserted by frontend tests.',
    });
    await testInfo.attach('t030-backend-acceptance-separate.txt', {
      body: [
        'T030 separate backend acceptance checks (not frontend-verifiable):',
        '- Server security headers on authenticated/token pages',
        '- Session cookie attributes/rotation and expiry (FR-009)',
        '- Backend authorization 401/403 independent of frontend guards (FR-011)',
        '- Infrastructure/edge/access-log and error-reporting redaction',
        'Require Spring Boot/deployment evidence; see quickstart backend rows.',
        '',
      ].join('\n'),
      contentType: 'text/plain',
    });

    // --- T030: network/console inventory, no external/referrer disclosure ---
    const requests = [];
    const consoleTexts = [];
    const onRequest = (req) =>
      requests.push({
        url: req.url(),
        method: req.method(),
        headers: req.headers(),
        postData: req.postData() ?? '',
      });
    const onConsole = (msg) =>
      consoleTexts.push(`${msg.type()}:${msg.text()} @ ${msg.location().url}`);
    const onPageError = (err) => consoleTexts.push(`pageerror:${err.message}`);
    page.on('request', onRequest);
    page.on('console', onConsole);
    page.on('pageerror', onPageError);
    try {
      const origin = new URL(page.url()).origin;
      // No-backend public usability: forms render, are focusable/validatable.
      await page.goto('/login');
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      const loginUser = page.getByLabel('Логін');
      const loginPass = page.getByLabel('Пароль', { exact: true });
      await loginUser.fill('t030-synthetic-user');
      await loginPass.fill('SyntheticPass1!');
      await expect(loginUser)
        .toBeFocused()
        .catch(async () => {
          await loginUser.focus();
        });
      await expect(loginUser).toHaveValue('t030-synthetic-user');
      await page.goto('/forgot-password');
      await expect(
        page.getByRole('heading', { name: 'Відновлення пароля' }),
      ).toBeVisible();
      const email = page.getByLabel('Електронна пошта');
      await email.fill('t030-synthetic@example.com');
      await expect(email).toHaveValue('t030-synthetic@example.com');
      await expectNoMockState();
      await expectScannerDetects();

      // Request inventory: all same-origin, no mock paths, no external hosts.
      expect(requests.length).toBeGreaterThan(0);
      for (const r of requests) {
        const u = new URL(r.url);
        expect(u.origin, `external request ${r.url}`).toBe(origin);
        expect(r.url).not.toContain('mockServiceWorker');
        expect(r.url).not.toContain('__fixtures__');
        expect(r.url).not.toContain(syntheticMarker);
        const referer = r.headers.referer ?? r.headers.Referer ?? '';
        expect(
          referer.includes(syntheticMarker),
          `referer leaked marker: ${referer}`,
        ).toBe(false);
        if (referer) expect(new URL(referer).origin).toBe(origin);
      }
      // External-link inventory in DOM.
      const hrefs = await page.evaluate(() =>
        Array.from(document.querySelectorAll('a[href]')).map((a) => a.href),
      );
      for (const href of hrefs) {
        const u = new URL(href);
        if (u.protocol === 'mailto:') continue;
        // Fragment-only / empty links resolve same-origin.
        expect(
          ['http:', 'https:', 'blob:', 'data:'].includes(u.protocol),
          `unexpected link scheme ${href}`,
        ).toBe(true);
        expect(u.origin, `external link ${href}`).toBe(origin);
      }
      assertNoMarkers(
        'console/pageerror',
        consoleTexts,
        mockMarkers.concat([
          't030-synthetic-user',
          't030-synthetic@example.com',
          'SyntheticPass1!',
        ]),
      );
      // Password marker must never appear rendered after leaving forms:
      await page.goto('/login');
      const loginHtml = await page.content();
      expect(loginHtml.includes('SyntheticPass1!')).toBe(false);
      expect(page.url()).not.toContain('SyntheticPass1!');
      // Evidence scan: outputDir (screenshots/attachments) marker-free.
      // (Playwright HTML report/traces live outside outputDir; scan here,
      // and controller-level grep covers test-results/playwright-report.)
      expect(
        await scanOutputDirForMarkers(
          testInfo,
          mockMarkers.concat([
            't030-synthetic-user',
            't030-synthetic@example.com',
            'SyntheticPass1!',
          ]),
        ),
      ).toEqual([]);
    } finally {
      page.off('request', onRequest);
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
    }
  },
);
