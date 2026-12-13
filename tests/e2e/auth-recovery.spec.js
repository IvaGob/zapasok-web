import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { URL } from 'node:url';
import { expect, test } from '@playwright/test';
import { discoveryResponse } from '../fixtures/discovery.js';
import { viewports } from './fixtures/viewports.js';

// T030 synthetic-marker helpers (duplicated by design in the auth specs so
// the scans stay local to each covered flow).
const t030Canary = 'T030-RECOVERY-CANARY-9c1e';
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

let sequence = 0;

function uniqueEmail(prefix) {
  sequence += 1;
  return `${prefix}${Date.now()}${sequence}@example.com`;
}

// The dev browser MSW worker only dispatches session routes (see
// src/api/mocks/browser.js) and a controlling service worker never
// reaches page.route, so submissions run on the mock-disabled dev origin
// (VITE_USE_MOCKS=false, metadata.mockDisabledOrigins.false) where the
// worker never starts, like the auth control in login.spec.js. The
// recovery POST is served at the Playwright network layer. This stub
// mirrors the approved recovery contract:
// 202 { retryAfterSeconds } on first admission per address, then 429
// RATE_LIMITED problems with a matching Retry-After during the cooldown.
// State lives in this closure, so it survives page.reload() like a
// server-side wait would. The stub stays in the test layer; it does not
// change application or mock code.
const issuedTokens = [
  'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
  'BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
  'CAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
  'DAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
];

// Accepts a page or a browser context (both expose route()). The returned
// state exposes a mutable logical clock (`now`) replacing Date.now() in
// the handlers, so lifecycle tests can advance server time by exactly
// the cooldown without wall-clock waits. Each accepted admission issues
// the next deterministic token for the address and makes it the only
// currently valid one, superseding its predecessor; verify accepts only
// a currently issued token and otherwise returns the 410 problem.
async function stubRecoveryEndpoint(page) {
  const state = {
    now: Date.now(),
    admissions: new Map(),
    currentTokenByEmail: new Map(),
    issuedCountByEmail: new Map(),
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
  await page.route('**/api/auth/recovery/requests', async (route) => {
    const email = route.request().postDataJSON().email.toLowerCase();
    const admittedAt = state.admissions.get(email);
    if (admittedAt !== undefined && state.now < admittedAt + 60_000) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((admittedAt + 60_000 - state.now) / 1000),
      );
      return route.fulfill({
        status: 429,
        headers: {
          'Content-Type': 'application/problem+json',
          'Retry-After': String(retryAfterSeconds),
        },
        json: {
          type: 'about:blank',
          title: 'Too Many Requests',
          status: 429,
          code: 'RATE_LIMITED',
          retry: { retryAfterSeconds },
        },
      });
    }
    state.admissions.set(email, state.now);
    const issued = state.issuedCountByEmail.get(email) ?? 0;
    state.issuedCountByEmail.set(email, issued + 1);
    state.currentTokenByEmail.set(
      email,
      issuedTokens[issued % issuedTokens.length],
    );
    return route.fulfill({
      status: 202,
      headers: { 'Cache-Control': 'no-store' },
      json: { retryAfterSeconds: 60 },
    });
  });
  await page.route('**/api/auth/recovery/verify', async (route) => {
    const { token } = route.request().postDataJSON();
    const email = [...state.currentTokenByEmail].find(
      ([, current]) => current === token,
    )?.[0];
    if (email === undefined) {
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
    const domain = email.slice(email.indexOf('@') + 1);
    return route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
      json: { accountHint: `${email[0]}•••@${domain}` },
    });
  });
  return state;
}

async function submitRecovery(page, email, origin) {
  const response = page.waitForResponse('**/api/auth/recovery/requests');
  await page.goto(`${origin}/forgot-password`, {
    waitUntil: 'domcontentloaded',
  });
  await page.getByLabel('Електронна пошта').fill(email);
  await page.getByRole('button', { name: 'Надіслати посилання' }).click();
  return response;
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`accepted recovery shows the sent state on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await stubRecoveryEndpoint(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const email = uniqueEmail('iryna');

    const response = await submitRecovery(page, email, origin);
    expect((await response).status()).toBe(202);
    await expect(page).toHaveURL(`${origin}/forgot-password/sent`);
    await expect(
      page.getByRole('heading', { name: 'Перевірте пошту' }),
    ).toBeVisible();
    await expect(page.getByText('i•••@example.com')).toBeVisible();
    await expect(
      page.getByText(
        'Посилання діє 1 годину. Якщо листа немає, перевірте папку «Спам».',
      ),
    ).toBeVisible();
    await expect(page.getByText(/Повторно можна через 1:00/)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Надіслати ще раз' }),
    ).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText('Повернутися до входу')).toBeVisible();
    expect(await page.evaluate(() => globalThis.localStorage.length)).toBe(0);
    expect(await page.evaluate(() => globalThis.sessionStorage.length)).toBe(0);
  });

  test(`sent state links back to the request form and login on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await stubRecoveryEndpoint(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const email = uniqueEmail('ivan');

    const response = await submitRecovery(page, email, origin);
    expect((await response).status()).toBe(202);
    await expect(page).toHaveURL(`${origin}/forgot-password/sent`);

    await page.getByRole('link', { name: 'Назад' }).click();
    await expect(page).toHaveURL(`${origin}/forgot-password`);

    await page.goBack();
    await expect(page).toHaveURL(`${origin}/forgot-password/sent`);
    await page.getByText('Повернутися до входу').click();
    await expect(page).toHaveURL(`${origin}/login`);
  });

  test(`reload falls back without address or resend but keeps the server wait on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await stubRecoveryEndpoint(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const email = uniqueEmail('reload');

    const response = await submitRecovery(page, email, origin);
    expect((await response).status()).toBe(202);
    await expect(page).toHaveURL(`${origin}/forgot-password/sent`);
    await expect(page.getByText('r•••@example.com')).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Перевірте пошту' }),
    ).toBeVisible();
    await expect(page.getByText(/•••@example\.com/)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Надіслати ще раз' }),
    ).toHaveCount(0);
    await expect(page.getByText(/Повторно можна/)).toHaveCount(0);

    await page.getByText('Заповнити форму відновлення').click();
    await expect(page).toHaveURL(`${origin}/forgot-password`);

    const blocked = page.waitForResponse('**/api/auth/recovery/requests');
    await page.getByLabel('Електронна пошта').fill(email);
    await page.getByRole('button', { name: 'Надіслати посилання' }).click();
    expect((await blocked).status()).toBe(429);
    await expect(page.getByRole('alert')).toHaveText(
      /Забагато спроб\. Спробуйте ще раз через \d+ с\./,
    );
    await expect(
      page.getByRole('button', { name: 'Надіслати посилання' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  test(`direct visit uses the fallback actions on ${size} @dev-only`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);

    await page.goto('/forgot-password/sent');
    await expect(
      page.getByRole('heading', { name: 'Перевірте пошту' }),
    ).toBeVisible();
    await expect(page.getByText(/•••@example\.com/)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Надіслати ще раз' }),
    ).toHaveCount(0);

    await page.getByText('Повернутися до входу').click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/forgot-password\/sent$/);
    await page.getByText('Заповнити форму відновлення').click();
    await expect(page).toHaveURL(/\/forgot-password$/);
  });
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`different addresses masking alike get identical sent states on ${size} @dev-only`, async ({
    browser,
  }, testInfo) => {
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    const context = await browser.newContext({ viewport });
    try {
      await stubRecoveryEndpoint(context);
      const pages = [await context.newPage(), await context.newPage()];
      const tuples = [];
      for (const [index, page] of pages.entries()) {
        const email = `${index === 0 ? 'iryna' : 'ivan'}${Date.now()}${index}@example.com`;
        const response = await submitRecovery(page, email, origin);
        expect((await response).status()).toBe(202);
        await expect(
          page.getByRole('heading', { name: 'Перевірте пошту' }),
        ).toBeVisible();
        tuples.push({
          status: (await response).status(),
          url: new globalThis.URL(page.url()).pathname,
          heading: await page
            .getByRole('heading', { name: 'Перевірте пошту' })
            .innerText(),
          hint: await page.getByText('i•••@example.com').innerText(),
          guidance: await page
            .getByText(
              'Посилання діє 1 годину. Якщо листа немає, перевірте папку «Спам».',
            )
            .innerText(),
          countdown: await page.getByText(/Повторно можна через/).innerText(),
          resendDisabled: await page
            .getByRole('button', { name: 'Надіслати ще раз' })
            .getAttribute('aria-disabled'),
          local: await page.evaluate(() => globalThis.localStorage.length),
          session: await page.evaluate(() => globalThis.sessionStorage.length),
        });
      }
      expect(tuples[0]).toEqual(tuples[1]);
    } finally {
      await context.close();
    }
  });

  test(`resend is admitted again after the server cooldown on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const state = await stubRecoveryEndpoint(page);
    const origin = testInfo.project.metadata.mockDisabledOrigins.false;
    await page.clock.install();
    const email = uniqueEmail('resend');
    const response = await submitRecovery(page, email, origin);
    expect((await response).status()).toBe(202);
    await expect(
      page.getByRole('heading', { name: 'Перевірте пошту' }),
    ).toBeVisible();
    await expect(page.getByText(/Повторно можна через 1:00/)).toBeVisible();

    state.now += 61_000;
    await page.clock.fastForward(61_000);
    const resend = page.getByRole('button', { name: 'Надіслати ще раз' });
    await expect(resend).not.toHaveAttribute('aria-disabled', 'true');

    const resent = page.waitForResponse('**/api/auth/recovery/requests');
    await resend.click();
    expect((await resent).status()).toBe(202);
    await expect(page.getByText(/Повторно можна через 1:00/)).toBeVisible();
  });
}

test('accepted admission supersedes the previous token; failed one does not @dev-only', async ({
  browser,
}, testInfo) => {
  const origin = testInfo.project.metadata.mockDisabledOrigins.false;
  const context = await browser.newContext({
    viewport: viewports.desktop,
  });
  try {
    const state = await stubRecoveryEndpoint(context);
    const email = uniqueEmail('supersede').toLowerCase();
    const requester = await context.newPage();
    const opener = await context.newPage();
    await requester.clock.install();
    const response = await submitRecovery(requester, email, origin);
    expect((await response).status()).toBe(202);
    const firstToken = state.currentTokenByEmail.get(email);
    expect(firstToken).toBe(issuedTokens[0]);

    await opener.goto(`${origin}/reset-password?token=${firstToken}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(
      opener.getByRole('heading', { name: 'Новий пароль' }),
    ).toBeVisible();

    state.now += 61_000;
    await requester.clock.fastForward(61_000);
    const resendButton = requester.getByRole('button', {
      name: 'Надіслати ще раз',
    });
    await expect(resendButton).not.toHaveAttribute('aria-disabled', 'true');
    const resent = requester.waitForResponse('**/api/auth/recovery/requests');
    await resendButton.click();
    expect((await resent).status()).toBe(202);
    const secondToken = state.currentTokenByEmail.get(email);
    expect(secondToken).toBe(issuedTokens[1]);

    await opener.goto(`${origin}/reset-password?token=${firstToken}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(
      opener.getByRole('heading', { name: 'Посилання недійсне' }),
    ).toBeVisible();

    await opener.goto(`${origin}/reset-password?token=${secondToken}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(
      opener.getByRole('heading', { name: 'Новий пароль' }),
    ).toBeVisible();

    // Advance only the browser clock: the server still sees the second
    // admission inside its cooldown, so this resend fails with 429 and
    // must not supersede the still-current second token.
    await requester.clock.fastForward(61_000);
    await expect(resendButton).not.toHaveAttribute('aria-disabled', 'true');
    const blocked = requester.waitForResponse('**/api/auth/recovery/requests');
    await resendButton.click();
    expect((await blocked).status()).toBe(429);
    await expect(requester.getByRole('alert')).toHaveText(
      /Забагато спроб\. Спробуйте ще раз через \d+ с\./,
    );
    expect(state.currentTokenByEmail.get(email)).toBe(secondToken);

    await opener.goto(`${origin}/reset-password?token=${secondToken}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(
      opener.getByRole('heading', { name: 'Новий пароль' }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('T030 synthetic markers stay out of storage, logs, DOM, requests and evidence @dev-only', async ({
  page,
}, testInfo) => {
  const state = await stubRecoveryEndpoint(page);
  const origin = testInfo.project.metadata.mockDisabledOrigins.false;
  const email = uniqueEmail('t030canary');
  const markers = [
    email,
    'auth-recovery-spec-token',
    issuedTokens[0],
    t030Canary,
  ];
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
  try {
    const response = await submitRecovery(page, email, origin);
    expect((await response).status()).toBe(202);
    await expect(page).toHaveURL(`${origin}/forgot-password/sent`);
    const issued = state.currentTokenByEmail.get(email.toLowerCase());
    expect(issued).toBe(issuedTokens[0]);
    // Controlled exit: sent -> login.
    await page.getByText('Повернутися до входу').click();
    await expect(page).toHaveURL(`${origin}/login`);
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    const snap = await persistenceSnapshot(page);
    expect(
      snap.controlled,
      'page must not be controlled by a service worker',
    ).toBe(false);
    expect(snap.registrations, 'service worker registrations').toBe(0);
    expectMarkersAbsent(
      'persistence',
      [
        snap.local,
        snap.session,
        snap.indexedDB,
        snap.caches,
        snap.historyState,
      ],
      markers,
    );
    expectMarkersAbsent('document.referrer', [snap.referrer], markers);
    expectMarkersAbsent(
      'rendered DOM',
      [
        await page.evaluate(() => document.body?.innerText ?? ''),
        await page.content(),
      ],
      markers,
    );
    expect(page.url()).not.toContain(email);
    expectMarkersAbsent('logs', logs, markers);
    const cookies = await page.context().cookies();
    expectMarkersAbsent(
      'cookies',
      cookies.map((c) => `${c.name}=${c.value}`),
      markers,
    );
    // Positive control: scanner must detect a planted canary, then pass clean.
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
    // Request inventory: same-origin only; markers only in intended bodies.
    expect(requests.length).toBeGreaterThan(0);
    for (const r of requests) {
      expect(new URL(r.url).origin, `external request ${r.url}`).toBe(origin);
      const referer = r.headers.referer ?? '';
      if (referer) {
        expect(new URL(referer).origin).toBe(origin);
        expectMarkersAbsent(
          'referer',
          [referer],
          markers.filter((m) => m !== t030Canary),
        );
      }
      if (r.postData.includes(email))
        expect(r.url).toContain('/api/auth/recovery/requests');
      if (r.postData.includes(issued))
        expect(r.url).toContain('/api/auth/recovery/');
      // CSRF marker may appear only as a same-origin API header value.
      const headerText = Object.values(r.headers).join(' ');
      if (headerText.includes('auth-recovery-spec-token'))
        expect(new URL(r.url).origin).toBe(origin);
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
    expect(await scanOutputDir(testInfo, markers)).toEqual([]);
  } finally {
    page.off('request', onRequest);
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }
});
