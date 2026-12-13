import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { URL } from 'node:url';
import { expect, test } from '@playwright/test';
import { discoveryResponse } from '../fixtures/discovery.js';
import { viewports } from './fixtures/viewports.js';

// T030 synthetic-marker helpers (duplicated by design in the auth specs so
// the scans stay local to each covered flow).
const t030Canary = 'T030-RESET-CANARY-4b7d';
const t030Password = 'SyntheticReset1!';
async function listEvidenceFiles(dir, base = dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await listEvidenceFiles(full, base, out);
    else if (entry.isFile()) out.push(full.slice(base.length + 1));
  }
  return out;
}
async function scanOutputDir(testInfo, markers) {
  const hits = [];
  for (const rel of await listEvidenceFiles(testInfo.outputDir)) {
    const buf = await readFile(join(testInfo.outputDir, rel)).catch(() => null);
    if (!buf) continue;
    const text = buf.toString('utf8');
    for (const marker of markers)
      if (marker && text.includes(marker)) hits.push(rel);
  }
  return hits;
}
async function persistenceSnapshot(page) {
  return page.evaluate(async () => {
    const entries = (storage) =>
      Array.from({ length: storage.length }, (_, i) => {
        const key = storage.key(i);
        return `${key}=${storage.getItem(key)}`;
      });
    let dbs;
    try {
      dbs = (await globalThis.indexedDB.databases()).map((d) => d.name);
    } catch {
      dbs = ['<unavailable>'];
    }
    let cacheKeys;
    try {
      cacheKeys = await globalThis.caches.keys();
    } catch {
      cacheKeys = ['<unavailable>'];
    }
    const { serviceWorker } = globalThis.navigator;
    return {
      local: entries(globalThis.localStorage),
      session: entries(globalThis.sessionStorage),
      indexedDB: dbs,
      caches: cacheKeys,
      controlled: serviceWorker.controller !== null,
      registrations: (await serviceWorker.getRegistrations()).length,
      historyState: JSON.stringify(globalThis.history.state ?? null),
      referrer: document.referrer,
    };
  });
}
function expectMarkersAbsent(label, haystacks, markers) {
  const joined = haystacks
    .flat()
    .map((h) => String(h))
    .join('\n');
  for (const marker of markers)
    expect(joined.includes(marker), `${label} leaked ${marker}`).toBe(false);
}

const token = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const hint = 'i•••@example.com';
const acceptedPassword = 'Zamistka1!';

// The dev browser MSW worker only dispatches session routes (see
// src/api/mocks/browser.js) and a controlling service worker never
// reaches page.route, so submissions run on the mock-disabled dev origin
// (VITE_USE_MOCKS=false, metadata.mockDisabledOrigins.false) where the
// worker never starts, like auth-recovery.spec.js. The recovery endpoints
// are served at the Playwright network layer, mirroring the approved
// contract: verify returns a masked account hint, reset succeeds with an
// empty 204 body, validation failures are 422 problems with field error
// codes, and a link that stopped being usable is a 410 problem. Mutable
// modes in the returned state let one test flip the server behavior
// between submissions (client reject, mapped error, manual retry).
async function stubResetEndpoints(page) {
  const state = {
    verifyMode: 'ok',
    resetMode: 'success',
    resetCalls: [],
  };
  await page.route('**/api/auth/me', (route) =>
    route.fulfill(discoveryResponse()),
  );
  await page.route('**/api/auth/csrf', async (route) =>
    route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      json: { token: 'auth-recovery-spec-token' },
    }),
  );
  await page.route('**/api/auth/recovery/verify', async (route) => {
    if (state.verifyMode === 'unusable') {
      return route.fulfill({
        status: 410,
        headers: { 'Content-Type': 'application/problem+json' },
        json: {
          type: 'about:blank',
          title: 'Gone',
          status: 410,
          code: 'RECOVERY_LINK_UNUSABLE',
        },
      });
    }
    return route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
      json: { accountHint: hint },
    });
  });
  await page.route('**/api/auth/recovery/reset', async (route) => {
    state.resetCalls.push(route.request().postDataJSON());
    if (state.resetMode === 'validation') {
      return route.fulfill({
        status: 422,
        headers: { 'Content-Type': 'application/problem+json' },
        json: {
          type: 'about:blank',
          title: 'Unprocessable Content',
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'Input failed validation.',
          fieldErrors: { password: ['TOO_SHORT'] },
        },
      });
    }
    if (state.resetMode === 'unusable') {
      return route.fulfill({
        status: 410,
        headers: { 'Content-Type': 'application/problem+json' },
        json: {
          type: 'about:blank',
          title: 'Gone',
          status: 410,
          code: 'RECOVERY_LINK_UNUSABLE',
        },
      });
    }
    return route.fulfill({
      status: 204,
      headers: { 'Content-Length': '0' },
    });
  });
  return state;
}

function form(page) {
  return {
    password: page.locator('#new-password'),
    confirmation: page.locator('#new-password-confirmation'),
    submit: page.getByRole('button', { name: 'Зберегти пароль' }),
  };
}

async function openResetForm(page, origin) {
  await page.goto(`${origin}/reset-password?token=${token}`, {
    waitUntil: 'domcontentloaded',
  });
  await expect(
    page.getByRole('heading', { name: 'Новий пароль' }),
  ).toBeVisible();
  await expect(page.getByText(`Для акаунта ${hint}`)).toBeVisible();
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`new password saves, confirms, and replaces the token on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const state = await stubResetEndpoints(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const fields = form(page);

    // Visit login first so history holds a prior app entry: the replace on
    // success must make Back land there, never on the tokenized form.
    await page.goto(`${origin}/login`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    await openResetForm(page, origin);

    // Independent visibility toggles: revealing one field does not
    // reveal the other.
    await expect(fields.password).toHaveAttribute('type', 'password');
    await expect(fields.confirmation).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Показати новий пароль' }).click();
    await expect(fields.password).toHaveAttribute('type', 'text');
    await expect(fields.confirmation).toHaveAttribute('type', 'password');

    await fields.password.fill(acceptedPassword);
    await expect(fields.password).toHaveValue(acceptedPassword);
    await expect(
      page.locator('li', { hasText: 'Щонайменше 8 символів' }),
    ).toContainText('— виконано');
    await expect(
      page.locator('li', { hasText: 'Не складається лише з цифр' }),
    ).toContainText('— виконано');
    await expect(
      page.locator('li', {
        hasText: 'Не складається лише з пробільних символів',
      }),
    ).toContainText('— виконано');
    await expect(
      page.locator('li', { hasText: 'Паролі збігаються' }),
    ).toContainText('— не виконано');

    // Client-side mismatch: no request is sent.
    await fields.confirmation.fill('Zamistka2!');
    await fields.submit.click();
    await expect(page.getByText('Паролі не збігаються.')).toBeVisible();
    expect(state.resetCalls).toHaveLength(0);

    await fields.confirmation.fill(acceptedPassword);
    await expect(
      page.locator('li', { hasText: 'Паролі збігаються' }),
    ).toContainText('— виконано');

    // Server validation maps onto the field and keeps entered values, so
    // the user can retry manually without retyping.
    state.resetMode = 'validation';
    await fields.submit.click();
    await expect(page.getByText('Значення закоротке.')).toBeVisible();
    await expect(fields.password).toHaveValue(acceptedPassword);
    await expect(fields.confirmation).toHaveValue(acceptedPassword);
    expect(state.resetCalls).toHaveLength(1);
    expect(state.resetCalls[0]).toEqual({
      token,
      password: acceptedPassword,
      passwordConfirmation: acceptedPassword,
    });

    state.resetMode = 'success';
    await fields.submit.click();
    await expect(page).toHaveURL(`${origin}/reset-password/done`);
    await expect(
      page.getByRole('heading', { name: 'Пароль змінено' }),
    ).toBeVisible();
    expect(page.url()).not.toContain(token);
    expect(state.resetCalls).toHaveLength(2);

    await page.goBack();
    await expect(page).toHaveURL(`${origin}/login`);
    await expect(page.url()).not.toContain(token);
    await expect(
      page.getByRole('heading', { name: 'Новий пароль' }),
    ).toHaveCount(0);
    expect(await page.evaluate(() => globalThis.localStorage.length)).toBe(0);
    expect(await page.evaluate(() => globalThis.sessionStorage.length)).toBe(0);
  });

  test(`link becoming unusable during save clears the form on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const state = await stubResetEndpoints(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const fields = form(page);

    state.resetMode = 'unusable';
    await openResetForm(page, origin);
    await fields.password.fill(acceptedPassword);
    await fields.confirmation.fill(acceptedPassword);
    await fields.submit.click();

    await expect(
      page.getByRole('heading', { name: 'Посилання недійсне' }),
    ).toBeVisible();
    await expect(fields.password).toHaveCount(0);
    await expect(fields.confirmation).toHaveCount(0);
    await expect(page).toHaveURL(`${origin}/reset-password?token=${token}`);
    expect(state.resetCalls).toHaveLength(1);
  });

  test(`unusable link at verification shows the invalid view on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const state = await stubResetEndpoints(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const fields = form(page);

    state.verifyMode = 'unusable';
    await page.goto(`${origin}/reset-password?token=${token}`, {
      waitUntil: 'domcontentloaded',
    });

    await expect(
      page.getByRole('heading', { name: 'Посилання недійсне' }),
    ).toBeVisible();
    await expect(fields.password).toHaveCount(0);
    await expect(fields.confirmation).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Надіслати нове посилання' }),
    ).toBeVisible();
    expect(state.resetCalls).toHaveLength(0);
  });
}

// A successful reset changes the shared account credential, so every
// pre-reset session in other isolated contexts must stop being
// authoritative on its next request. The stub keeps one shared account
// (password plus credential version); each context records the version it
// authenticated with, and only an exact version match stays valid.
async function stubSharedAccount(context, sharedAccount) {
  const session = { credentialVersion: null };
  await context.route('**/api/auth/csrf', async (route) =>
    route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
      json: { token: 'auth-reset-revocation-token' },
    }),
  );
  await context.route('**/api/auth/login', async (route) => {
    const body = route.request().postDataJSON();
    if (
      body.username === 'ira.fixture' &&
      body.password === sharedAccount.password
    ) {
      session.credentialVersion = sharedAccount.credentialVersion;
      return route.fulfill(discoveryResponse('Employee'));
    }
    return route.fulfill({
      status: 401,
      headers: { 'Content-Type': 'application/problem+json' },
      json: {
        type: 'about:blank',
        title: 'Unauthorized',
        status: 401,
        code: 'INVALID_CREDENTIALS',
      },
    });
  });
  await context.route('**/api/auth/me', async (route) =>
    route.fulfill(
      session.credentialVersion === sharedAccount.credentialVersion
        ? discoveryResponse('Employee')
        : discoveryResponse(),
    ),
  );
  await context.route('**/api/auth/recovery/verify', async (route) =>
    route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
      json: { accountHint: hint },
    }),
  );
  await context.route('**/api/auth/recovery/reset', async (route) => {
    const body = route.request().postDataJSON();
    sharedAccount.password = body.password;
    sharedAccount.credentialVersion += 1;
    return route.fulfill({
      status: 204,
      headers: { 'Content-Length': '0', 'Cache-Control': 'no-store' },
    });
  });
}

async function loginWithPassword(page, origin, password) {
  await page.goto(`${origin}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('textbox', { name: 'Логін' }).fill('ira.fixture');
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Увійти' }).click();
}

test('successful reset revokes all pre-reset sessions @dev-only', async ({
  browser,
}, testInfo) => {
  const origin = testInfo.project.metadata.mockDisabledOrigins.false;
  const oldPassword = 'Stariy123!';
  const sharedAccount = { password: oldPassword, credentialVersion: 1 };
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const contextC = await browser.newContext();
  try {
    await stubSharedAccount(contextA, sharedAccount);
    await stubSharedAccount(contextB, sharedAccount);
    await stubSharedAccount(contextC, sharedAccount);
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    const pageC = await contextC.newPage();

    await loginWithPassword(pageA, origin, oldPassword);
    await expect(pageA).toHaveURL(`${origin}/`);
    await expect(
      pageA.getByRole('heading', { name: 'Сьогодні', exact: true }),
    ).toBeVisible();
    await pageA.goto(`${origin}/stock`, { waitUntil: 'domcontentloaded' });
    await expect(pageA.getByRole('heading', { name: 'Склад' })).toBeVisible();

    await loginWithPassword(pageB, origin, oldPassword);
    await expect(pageB).toHaveURL(`${origin}/`);
    await expect(
      pageB.getByRole('heading', { name: 'Сьогодні', exact: true }),
    ).toBeVisible();

    await openResetForm(pageC, origin);
    const resetFields = form(pageC);
    await resetFields.password.fill(acceptedPassword);
    await resetFields.confirmation.fill(acceptedPassword);
    await resetFields.submit.click();
    await expect(pageC).toHaveURL(`${origin}/reset-password/done`);
    await expect(
      pageC.getByRole('heading', { name: 'Пароль змінено' }),
    ).toBeVisible();

    for (const page of [pageA, pageB]) {
      const status = await page.evaluate(async () => {
        const response = await globalThis.fetch('/api/auth/me', {
          credentials: 'include',
        });
        return response.status;
      });
      expect(status).toBe(401);
    }

    await pageA.goto(`${origin}/stock`, { waitUntil: 'domcontentloaded' });
    await expect(pageA).toHaveURL(`${origin}/login`);
    await expect(pageA.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    await expect(pageA.getByRole('heading', { name: 'Склад' })).toHaveCount(0);

    await loginWithPassword(pageA, origin, oldPassword);
    await expect(
      pageA.getByRole('alert').filter({
        hasText: 'Неправильне ім’я користувача або пароль.',
      }),
    ).toBeVisible();
    await expect(pageA).toHaveURL(`${origin}/login`);

    await loginWithPassword(pageA, origin, acceptedPassword);
    await expect(pageA).toHaveURL(`${origin}/`);
    await expect(
      pageA.getByRole('heading', { name: 'Сьогодні', exact: true }),
    ).toBeVisible();
  } finally {
    await contextA.close();
    await contextB.close();
    await contextC.close();
  }
});

test('T030 token and password markers stay out of storage, logs, DOM and evidence after controlled exits @dev-only', async ({
  page,
}, testInfo) => {
  const state = await stubResetEndpoints(page);
  const origin = testInfo.project.metadata.mockDisabledOrigins.false;
  const markers = [token, t030Password, 'auth-recovery-spec-token', t030Canary];
  const requests = [];
  const logs = [];
  const onRequest = (req) =>
    requests.push({
      url: req.url(),
      method: req.method(),
      headers: req.headers(),
      postData: req.postData() ?? '',
    });
  const onConsole = (msg) =>
    logs.push(`${msg.type()}:${msg.text()} @ ${msg.location().url}`);
  const onPageError = (err) => logs.push(`pageerror:${err.message}`);
  page.on('request', onRequest);
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  const assertCleanAfterExit = async (label) => {
    const snap = await persistenceSnapshot(page);
    expect(
      snap.controlled,
      `${label}: page must not be controlled by a service worker`,
    ).toBe(false);
    expect(snap.registrations, `${label}: service worker registrations`).toBe(
      0,
    );
    expectMarkersAbsent(
      `${label} persistence`,
      [
        snap.local,
        snap.session,
        snap.indexedDB,
        snap.caches,
        snap.historyState,
      ],
      markers,
    );
    expectMarkersAbsent(`${label} referrer`, [snap.referrer], markers);
    expectMarkersAbsent(
      `${label} DOM`,
      [
        await page.evaluate(() => document.body?.innerText ?? ''),
        await page.content(),
      ],
      markers,
    );
    expectMarkersAbsent(`${label} logs`, logs, markers);
    expect(page.url()).not.toContain(token);
    expect(page.url()).not.toContain(t030Password);
    const cookies = await page.context().cookies();
    expectMarkersAbsent(
      `${label} cookies`,
      cookies.map((c) => `${c.name}=${c.value}`),
      markers,
    );
  };
  try {
    // Token lifetime: present only while the reset form is legitimately open.
    await openResetForm(page, origin);
    expect(page.url()).toContain(`token=${token}`);
    const fields = form(page);
    await fields.password.fill(t030Password);
    await fields.confirmation.fill(t030Password);
    await fields.submit.click();
    await expect(page).toHaveURL(`${origin}/reset-password/done`);
    await expect(
      page.getByRole('heading', { name: 'Пароль змінено' }),
    ).toBeVisible();
    await assertCleanAfterExit('done');
    // Controlled exit: done -> sign in, then Back must not re-expose the token.
    await page.getByRole('link', { name: 'Увійти' }).click();
    await expect(page).toHaveURL(`${origin}/login`);
    await assertCleanAfterExit('login-after-done');
    await page.goBack();
    expect(page.url()).not.toContain(token);
    expect(
      await page.evaluate(() => document.body?.innerText ?? ''),
    ).not.toContain(token);
    await page.goForward().catch(() => {});
    expect(page.url()).not.toContain(token);
    // Positive control: scanner detects a planted canary, then passes clean.
    await page.evaluate(
      (m) => globalThis.localStorage.setItem('t030-canary', m),
      t030Canary,
    );
    const planted = await persistenceSnapshot(page);
    expect(
      [...planted.local, ...planted.session].join('\n').includes(t030Canary),
    ).toBe(true);
    await page.evaluate(() =>
      globalThis.localStorage.removeItem('t030-canary'),
    );
    expectMarkersAbsent(
      'persistence after clean',
      [(await persistenceSnapshot(page)).local],
      [t030Canary],
    );
    // Invalid-exit path: unusable verify -> controlled exit to /forgot-password.
    state.verifyMode = 'unusable';
    await page.goto(`${origin}/reset-password?token=${token}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(
      page.getByRole('heading', { name: 'Посилання недійсне' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Надіслати нове посилання' }).click();
    await expect(page).toHaveURL(`${origin}/forgot-password`);
    await assertCleanAfterExit('forgot-after-invalid');
    // Request inventory: same-origin only; token/password only in intended bodies.
    expect(requests.length).toBeGreaterThan(0);
    for (const r of requests) {
      expect(new URL(r.url).origin, `external request ${r.url}`).toBe(origin);
      expect(r.url).not.toContain(t030Password);
      if (r.url.includes('token=')) {
        // Navigation to the reset page itself is the legitimate token carrier.
        expect(r.url).toContain('/reset-password');
      }
      if (r.postData.includes(token))
        expect(r.url).toContain('/api/auth/recovery/');
      if (r.postData.includes(t030Password))
        expect(r.url).toContain('/api/auth/recovery/reset');
      const referer = r.headers.referer ?? '';
      if (referer && new URL(referer).origin === origin) {
        // Same-origin referer to the reset page may carry the token; it must
        // never leave the origin (checked by the origin assertion above for
        // every request URL, and external requests are forbidden outright).
        expect(new URL(r.url).origin).toBe(origin);
      }
    }
    const hrefs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a[href]')).map((a) => a.href),
    );
    for (const href of hrefs) {
      const u = new URL(href);
      if (u.protocol === 'mailto:') continue;
      expect(
        ['http:', 'https:', 'blob:', 'data:'].includes(u.protocol),
        `unexpected link scheme ${href}`,
      ).toBe(true);
      expect(u.origin, `external link ${href}`).toBe(origin);
    }
    expect(state.resetCalls.length).toBeGreaterThan(0);
    expect(await scanOutputDir(testInfo, markers)).toEqual([]);
  } finally {
    page.off('request', onRequest);
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }
});
