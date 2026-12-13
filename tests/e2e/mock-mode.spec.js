import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { URL } from 'node:url';
import process from 'node:process';
import { expect, test } from '@playwright/test';
import { discoveryPath } from '../fixtures/discovery.js';
import {
  getBackendTargetState,
  resetBackendTarget,
  setBackendTargetMode,
} from '../fixtures/backendTargets.js';

const fixturePage = '/tests/fixtures/browser-mock.html';
const fixtureRequest = '/__fixtures__/browser-interception';

test(
  'the development worker intercepts a shared client request',
  { tag: '@dev-only' },
  async ({ page }, testInfo) => {
    const [response] = await Promise.all([
      page.waitForResponse(`**${fixtureRequest}`),
      page.goto(fixturePage),
    ]);

    expect(response.fromServiceWorker()).toBe(true);
    expect(response.ok()).toBe(true);
    await expect(page.getByRole('status')).toHaveText('Запит перехоплено');
    await testInfo.attach('browser-interception', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  },
);

for (const flag of ['absent', 'false']) {
  test(
    `the development worker stays inactive when the flag is ${flag}`,
    { tag: '@dev-only' },
    async ({ page }, testInfo) => {
      const origin = testInfo.project.metadata.mockDisabledOrigins[flag];
      const expectNoWorker = async () => {
        const workerState = await page.evaluate(async () => {
          const serviceWorker = globalThis.navigator.serviceWorker;
          return {
            controlled: serviceWorker.controller !== null,
            registrations: (await serviceWorker.getRegistrations()).length,
          };
        });
        expect(workerState).toEqual({ controlled: false, registrations: 0 });
      };

      const targetA = testInfo.project.metadata.backendTargetOrigins.A;
      const targetB = testInfo.project.metadata.backendTargetOrigins.B;
      await resetBackendTarget(targetA);
      await resetBackendTarget(targetB);
      await page.goto(`${origin}/login`);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      await expectNoWorker();
      const stateA = await getBackendTargetState(targetA);
      const stateB = await getBackendTargetState(targetB);
      expect(
        stateA.requests.filter(
          (request) =>
            request.method === 'GET' && request.path === '/api/auth/me',
        ),
      ).toHaveLength(1);
      expect(stateB.requests).toEqual([]);
      const bridge = await page.request.get(
        `${origin}/__fixtures__/auth-session/api/auth/me`,
        { headers: { 'X-Zapasok-Mock': '1' } },
      );
      expect(bridge.headers()['content-type']).not.toContain(
        'application/problem+json',
      );
      expect(bridge.headers()['set-cookie']).toBeUndefined();

      const initialize = await page.request.post(
        `${origin}/__fixtures__/auth-session/initialize`,
        { headers: { 'X-Zapasok-Mock': '1' } },
      );
      expect(initialize.status()).toBe(404);
      expect(initialize.headers()['set-cookie']).toBeUndefined();

      const [response] = await Promise.all([
        page.waitForResponse(`${origin}${fixtureRequest}`),
        page.goto(`${origin}${fixturePage}`),
      ]);

      expect(response.fromServiceWorker()).toBe(false);
      // Without the fixture handler, Vite serves its HTML fallback.
      expect(response.headers()['content-type']).toContain('text/html');
      await expectNoWorker();
    },
  );
}

test(
  'the application starts with an active mock worker',
  { tag: '@dev-only' },
  async ({ page, baseURL }) => {
    await page.addInitScript(() => {
      const observer = new globalThis.MutationObserver(() => {
        if (!document.getElementById('root')?.firstElementChild) return;
        observer.disconnect();
        globalThis.workerAtFirstRender =
          globalThis.navigator.serviceWorker.controller?.scriptURL ?? null;
      });
      observer.observe(document, { childList: true, subtree: true });
    });
    const [discovery] = await Promise.all([
      page.waitForResponse(baseURL + discoveryPath),
      page.goto('/login'),
    ]);
    expect(discovery.fromServiceWorker()).toBe(true);
    expect(discovery.status()).toBe(401);
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    const controller = await page.evaluate(
      () => globalThis.workerAtFirstRender,
    );
    expect(controller).toBe(`${baseURL}/mockServiceWorker.js`);
  },
);

async function authRequest(page, operation, { token, credentials } = {}) {
  const path = `/api/auth/${operation}`;
  const [intercepted, result] = await Promise.all([
    page.waitForResponse(
      (response) => new URL(response.url()).pathname === path,
    ),
    page.evaluate(
      async ({ path, operation, token, credentials }) => {
        const response = await globalThis.fetch(path, {
          credentials: 'include',
          method: operation === 'me' || operation === 'csrf' ? 'GET' : 'POST',
          headers: {
            ...(token && { 'X-XSRF-TOKEN': token }),
            ...(credentials && { 'Content-Type': 'application/json' }),
          },
          body: credentials && JSON.stringify(credentials),
        });
        return {
          status: response.status,
          data: response.status === 204 ? null : await response.json(),
        };
      },
      { path, operation, token, credentials },
    ),
  ]);
  expect(intercepted.fromServiceWorker()).toBe(true);
  return result;
}

async function expectAnonymous(page) {
  expect(await authRequest(page, 'me')).toMatchObject({
    status: 401,
    data: { code: 'SESSION_REQUIRED' },
  });
}

test(
  'concurrent first requests and tabs use one default partition',
  { tag: '@dev-only' },
  async ({ page, context }, testInfo) => {
    const { ownerUrl } = testInfo.project.metadata;
    const peer = await context.newPage();
    await Promise.all([
      page.goto(`${ownerUrl}/login`),
      peer.goto(`${ownerUrl}/login`),
    ]);
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    await expect(peer.getByRole('heading', { name: 'Вхід' })).toBeVisible();

    const [session, proof, peerSession] = await Promise.all([
      authRequest(page, 'me'),
      authRequest(page, 'csrf'),
      authRequest(peer, 'me'),
    ]);
    const fixtureCookies = await context.cookies(
      `${ownerUrl}/__fixtures__/auth-session/initialize`,
    );
    expect(
      fixtureCookies.map(({ name, httpOnly }) => ({ name, httpOnly })),
    ).toEqual(
      expect.arrayContaining([
        {
          name: expect.stringMatching(/^zapasok-mock-partition\./),
          httpOnly: true,
        },
        {
          name: expect.stringMatching(/^mock-zapasok-session\./),
          httpOnly: true,
        },
      ]),
    );

    expect(session).toMatchObject({
      status: 200,
      data: { account: { role: 'Owner' } },
    });
    expect(peerSession).toEqual(session);
    expect(proof.status).toBe(200);
    expect(
      await authRequest(page, 'logout', { token: proof.data.token }),
    ).toEqual({ status: 204, data: null });

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    await expectAnonymous(page);
    await expectAnonymous(peer);
    await testInfo.attach('default-partition-after-logout', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  },
);

test(
  'contract dispatch shares a partition across clients with separate sessions',
  { tag: '@dev-only' },
  async ({ browser }, testInfo) => {
    const { ownerUrl } = testInfo.project.metadata;
    const partition = randomUUID();
    const owner = await browser.newContext();
    const second = await browser.newContext();
    const isolated = await browser.newContext();
    const open = async (context, selector) => {
      await context.addInitScript((selector) => {
        if (globalThis.location.protocol === 'http:') {
          globalThis.sessionStorage.setItem('zapasok-mock-partition', selector);
        }
      }, selector);
      const page = await context.newPage();
      await page.goto(`${ownerUrl}/login`);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      return page;
    };

    try {
      const first = await open(owner, partition);
      const initial = await authRequest(first, 'me');
      expect(initial).toMatchObject({
        status: 200,
        data: { account: { role: 'Owner' } },
      });
      await first.reload();
      await expect(first.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      expect(await authRequest(first, 'me')).toEqual(initial);

      const peer = await open(second, partition);
      await expectAnonymous(peer);
      const separate = await open(isolated, randomUUID());
      expect(await authRequest(separate, 'me')).toMatchObject({ status: 200 });

      const credentials = {
        username: 'owner.fixture',
        password: ' Owner fixture ',
      };
      const anonymousProof = (await authRequest(peer, 'csrf')).data.token;
      expect(
        await authRequest(peer, 'login', {
          credentials: {
            ...credentials,
            password: credentials.password.trim(),
          },
          token: anonymousProof,
        }),
      ).toMatchObject({ status: 401, data: { code: 'INVALID_CREDENTIALS' } });
      expect(
        await authRequest(peer, 'login', {
          credentials,
          token: anonymousProof,
        }),
      ).toMatchObject({ status: 200, data: { account: initial.data.account } });
      await peer.reload();
      await expect(peer.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      expect(await authRequest(peer, 'me')).toMatchObject({ status: 200 });

      const ownerProof = (await authRequest(first, 'csrf')).data.token;
      expect(
        await authRequest(first, 'logout', { token: anonymousProof }),
      ).toMatchObject({ status: 403, data: { code: 'CSRF_REJECTED' } });
      expect(await authRequest(first, 'logout', { token: ownerProof })).toEqual(
        { status: 204, data: null },
      );
      await first.reload();
      await expect(first.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      await expectAnonymous(first);
      expect(await authRequest(peer, 'me')).toMatchObject({ status: 200 });

      const expire = (page) =>
        page.evaluate(() =>
          globalThis.sessionStorage.setItem(
            'zapasok-mock-elapsed',
            String(30 * 60 * 1000),
          ),
        );
      await expire(peer);
      await expectAnonymous(peer);
      await peer.reload();
      await expect(peer.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      await expectAnonymous(peer);
      expect(await authRequest(separate, 'me')).toMatchObject({ status: 200 });
      await expire(separate);
      await expectAnonymous(separate);
      await separate.reload();
      await expect(
        separate.getByRole('heading', { name: 'Вхід' }),
      ).toBeVisible();
      await expectAnonymous(separate);

      await testInfo.attach('session-dispatch', {
        body: await peer.screenshot(),
        contentType: 'image/png',
      });
    } finally {
      await Promise.all([owner.close(), second.close(), isolated.close()]);
    }
  },
);

test(
  'tabs selecting different partitions keep independent session and CSRF cookies',
  { tag: '@dev-only' },
  async ({ page, context }, testInfo) => {
    const { ownerUrl } = testInfo.project.metadata;
    const other = await context.newPage();
    for (const tab of [page, other]) {
      await tab.addInitScript((selector) => {
        globalThis.sessionStorage.setItem('zapasok-mock-partition', selector);
      }, randomUUID());
      await tab.goto(`${ownerUrl}/login`);
      await expect(tab.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    }

    const firstProof = (await authRequest(page, 'csrf')).data.token;
    const secondProof = (await authRequest(other, 'csrf')).data.token;
    expect(firstProof).not.toBe(secondProof);
    const secondSession = await authRequest(other, 'me');
    expect(secondSession).toMatchObject({ status: 200 });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    expect(await authRequest(page, 'me')).toMatchObject({ status: 200 });
    expect(
      await authRequest(page, 'logout', { token: secondProof }),
    ).toMatchObject({ status: 403, data: { code: 'CSRF_REJECTED' } });
    expect(await authRequest(page, 'logout', { token: firstProof })).toEqual({
      status: 204,
      data: null,
    });

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    await expectAnonymous(page);
    await other.reload();
    await expect(other.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    expect(await authRequest(other, 'me')).toEqual(secondSession);
    expect(await authRequest(other, 'csrf')).toMatchObject({
      status: 200,
      data: { token: secondProof },
    });
    await testInfo.attach('independent-tab-partitions', {
      body: await other.screenshot(),
      contentType: 'image/png',
    });
  },
);

test(
  'owner and employee origins keep independent sessions in one browser context',
  { tag: '@dev-only' },
  async ({ page, context }, testInfo) => {
    const { ownerUrl, employeeUrl } = testInfo.project.metadata;
    const employee = await context.newPage();
    const waitForWorker = (tab) =>
      expect(tab.getByRole('heading', { name: 'Вхід' })).toBeVisible();

    await page.goto(`${ownerUrl}/login`);
    await waitForWorker(page);
    const ownerSession = await authRequest(page, 'me');
    expect(ownerSession).toMatchObject({
      status: 200,
      data: { account: { role: 'Owner' } },
    });

    await employee.goto(`${employeeUrl}/login`);
    await waitForWorker(employee);
    const employeeSession = await authRequest(employee, 'me');
    expect(employeeSession).toMatchObject({
      status: 200,
      data: { account: { role: 'Employee' } },
    });

    await page.reload();
    await waitForWorker(page);
    expect(await authRequest(page, 'me')).toEqual(ownerSession);
    await employee.reload();
    await waitForWorker(employee);
    expect(await authRequest(employee, 'me')).toEqual(employeeSession);

    const ownerProof = (await authRequest(page, 'csrf')).data.token;
    const employeeProof = (await authRequest(employee, 'csrf')).data.token;
    expect(await authRequest(page, 'logout', { token: ownerProof })).toEqual({
      status: 204,
      data: null,
    });
    await page.reload();
    await waitForWorker(page);
    await expectAnonymous(page);
    await employee.reload();
    await waitForWorker(employee);
    expect(await authRequest(employee, 'me')).toEqual(employeeSession);
    expect(await authRequest(employee, 'csrf')).toMatchObject({
      status: 200,
      data: { token: employeeProof },
    });
    const anonymousProof = (await authRequest(page, 'csrf')).data.token;
    expect(
      await authRequest(page, 'login', {
        token: anonymousProof,
        credentials: {
          username: 'owner.fixture',
          password: ' Owner fixture ',
        },
      }),
    ).toMatchObject({
      status: 200,
      data: { account: ownerSession.data.account },
    });
    const restoredOwner = await authRequest(page, 'me');

    expect(
      await authRequest(employee, 'logout', { token: employeeProof }),
    ).toEqual({ status: 204, data: null });
    await employee.reload();
    await waitForWorker(employee);
    await expectAnonymous(employee);
    await page.reload();
    await waitForWorker(page);
    expect(await authRequest(page, 'me')).toEqual(restoredOwner);
    await testInfo.attach('role-origins-after-logout', {
      body: await employee.screenshot(),
      contentType: 'image/png',
    });
  },
);

test(
  'unmatched mock API requests do not fall through to the network',
  { tag: '@dev-only' },
  async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
    const result = await page.evaluate(async () => {
      const response = await globalThis.fetch('/api/definitely-not-a-route', {
        credentials: 'include',
      });
      return {
        status: response.status,
        contentType: response.headers.get('content-type'),
        body: await response.text(),
      };
    });
    expect(result.status).toBe(404);
    expect(result.contentType).toContain('application/problem+json');
    expect(JSON.parse(result.body)).toMatchObject({ code: 'NOT_FOUND' });
    expect(result.body).not.toContain('<!doctype');
  },
);

function viteOutputTail(child) {
  const text = (child.__viteOutput ?? []).join('').trim();
  if (!text) return '';
  const head = text.slice(0, 1500);
  const tail = text.length > 2000 ? text.slice(-500) : '';
  return `\nVite output:\n${head}${tail ? `\n…\n${tail}` : ''}`;
}

async function waitForVite(origin, child) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `Vite exited early with code ${child.exitCode}${viteOutputTail(child)}`,
      );
    }
    try {
      const response = await globalThis.fetch(`${origin}/login`);
      if (response.ok) return;
    } catch {
      // Server not ready yet.
    }
    await setTimeout(250);
  }
  throw new Error(`Vite did not become ready${viteOutputTail(child)}`);
}

async function stopVite(child) {
  if (!child || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
  await Promise.race([
    new Promise((resolve) => child.once('exit', resolve)),
    setTimeout(5_000),
  ]);
  if (child.exitCode === null) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
    await new Promise((resolve) => child.once('exit', resolve));
  }
}

function startVite(extraEnv) {
  const env = { ...process.env };
  delete env.BACKEND_TARGET;
  delete env.VITE_MOCK_ROLE;
  Object.assign(env, extraEnv);
  const child = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      '--host',
      '127.0.0.1',
      '--port',
      '5194',
      '--strictPort',
      '--bypass-lock',
    ],
    { detached: true, env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  child.__viteOutput = [];
  child.stdout?.on('data', (chunk) => {
    child.__viteOutput.push(String(chunk));
  });
  child.stderr?.on('data', (chunk) => {
    child.__viteOutput.push(String(chunk));
  });
  return child;
}

async function rawFetch(page, path, { method = 'GET', token, body } = {}) {
  return page.evaluate(
    async ({ path, method, token, body }) => {
      const response = await globalThis.fetch(path, {
        credentials: 'include',
        method,
        headers: {
          ...(token && { 'X-XSRF-TOKEN': token }),
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        // Non-JSON bodies stay unparsed.
      }
      return {
        status: response.status,
        contentType: response.headers.get('content-type'),
        text,
        data,
      };
    },
    { path, method, token, body },
  );
}

function countRequests(state, method, path) {
  return state.requests.filter(
    (request) => request.method === method && request.path === path,
  ).length;
}

test(
  'one browser origin restarts mock to live A to live B and back without fallback',
  { tag: '@dev-only' },
  async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    const origin = 'http://127.0.0.1:5194';
    const targetA = testInfo.project.metadata.backendTargetOrigins.A;
    const targetB = testInfo.project.metadata.backendTargetOrigins.B;
    let child;

    try {
      // --- Mock phase: shared fixture state for both roles ---
      child = startVite({
        VITE_USE_MOCKS: 'true',
        VITE_MOCK_ROLE: 'anonymous',
      });
      await waitForVite(origin, child);
      await page.goto(`${origin}/login`);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
      const mockController = await page.evaluate(
        () => globalThis.navigator.serviceWorker.controller?.scriptURL ?? null,
      );
      expect(mockController).toBe(`${origin}/mockServiceWorker.js`);
      const anonymous = await authRequest(page, 'me');
      expect(anonymous).toMatchObject({
        status: 401,
        data: { code: 'SESSION_REQUIRED' },
      });

      const signIn = async (credentials) => {
        await page.goto(`${origin}/login`);
        await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
        await page
          .getByRole('textbox', { name: 'Логін' })
          .fill(credentials.username);
        await page
          .getByLabel('Пароль', { exact: true })
          .fill(credentials.password);
        await page.getByRole('button', { name: 'Увійти' }).click();
        await expect(page).toHaveURL(new RegExp(`${origin}/$`));
      };
      const credentialsFor = (username, password) => ({ username, password });

      await signIn(credentialsFor('owner.fixture', ' Owner fixture '));
      const ownerToken = (await authRequest(page, 'csrf')).data.token;
      const receipt = await rawFetch(page, '/api/receipts', {
        method: 'POST',
        token: ownerToken,
        body: { productId: 14, quantity: 30, receivedDate: '2026-12-11' },
      });
      expect(receipt.status).toBe(201);
      await page.goto(`${origin}/stock`);
      await expect(page.getByRole('cell', { name: '50 кг' })).toBeVisible();
      const ownerLogoutToken = (await authRequest(page, 'csrf')).data.token;
      expect(
        await authRequest(page, 'logout', { token: ownerLogoutToken }),
      ).toEqual({ status: 204, data: null });

      await signIn(credentialsFor('employee.fixture', ' Employee fixture '));
      await page.goto(`${origin}/stock`);
      await expect(page.getByRole('cell', { name: '50 кг' })).toBeVisible();
      const employeeLogoutToken = (await authRequest(page, 'csrf')).data.token;
      expect(
        await authRequest(page, 'logout', { token: employeeLogoutToken }),
      ).toEqual({ status: 204, data: null });
      await stopVite(child);
      child = undefined;

      // --- Live A phase on the same tab/origin ---
      await resetBackendTarget(targetA);
      await resetBackendTarget(targetB);
      child = startVite({
        VITE_USE_MOCKS: 'false',
        BACKEND_TARGET: targetA,
      });
      await waitForVite(origin, child);
      await page.goto(`${origin}/login`);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible({
        timeout: 15_000,
      });
      const liveState = await page.evaluate(async () => ({
        controlled: globalThis.navigator.serviceWorker.controller !== null,
        scripts: (
          await globalThis.navigator.serviceWorker.getRegistrations()
        ).map((registration) => registration.active?.scriptURL ?? null),
      }));
      expect(liveState.controlled).toBe(false);
      expect(
        liveState.scripts.some((url) => url?.endsWith('/mockServiceWorker.js')),
      ).toBe(false);
      let stateA = await getBackendTargetState(targetA);
      let stateB = await getBackendTargetState(targetB);
      expect(countRequests(stateA, 'GET', '/api/auth/me')).toBe(1);
      expect(stateB.requests).toEqual([]);
      const writeA = await rawFetch(page, '/api/receipts', {
        method: 'POST',
        body: { productId: 14, quantity: 1 },
      });
      expect(writeA.status).toBe(201);
      expect(writeA.data).toEqual({ id: 1 });
      const csvA = await rawFetch(page, '/api/purchase/csv');
      expect(csvA.status).toBe(200);
      expect(csvA.contentType).toContain('text/csv');
      expect(csvA.text).toContain('id,name');
      stateA = await getBackendTargetState(targetA);
      stateB = await getBackendTargetState(targetB);
      expect(countRequests(stateA, 'POST', '/api/receipts')).toBe(1);
      expect(countRequests(stateA, 'GET', '/api/purchase/csv')).toBe(1);
      expect(stateB.requests).toEqual([]);
      const aSnapshot = stateA.requests.length;
      await stopVite(child);
      child = undefined;

      // --- Live B phase ---
      child = startVite({
        VITE_USE_MOCKS: 'false',
        BACKEND_TARGET: targetB,
      });
      await waitForVite(origin, child);
      await page.goto(`${origin}/login`);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible({
        timeout: 15_000,
      });
      const writeB = await rawFetch(page, '/api/receipts', {
        method: 'POST',
        body: { productId: 14, quantity: 1 },
      });
      expect(writeB.status).toBe(201);
      const csvB = await rawFetch(page, '/api/purchase/csv');
      expect(csvB.status).toBe(200);
      stateA = await getBackendTargetState(targetA);
      stateB = await getBackendTargetState(targetB);
      expect(countRequests(stateB, 'GET', '/api/auth/me')).toBe(1);
      expect(countRequests(stateB, 'POST', '/api/receipts')).toBe(1);
      expect(countRequests(stateB, 'GET', '/api/purchase/csv')).toBe(1);
      expect(stateA.requests).toHaveLength(aSnapshot);

      // --- Misbehavior on B: no fallback, no HTML SPA leakage ---
      await setBackendTargetMode(targetB, 'down');
      const down = await rawFetch(page, '/api/auth/me');
      expect(down.status).toBe(502);
      expect(down.contentType).toContain('application/problem+json');
      expect(down.data).toMatchObject({ code: 'BACKEND_UNAVAILABLE' });
      expect(down.text).not.toContain('ira.fixture');
      await setBackendTargetMode(targetB, 'html');
      const html = await rawFetch(page, '/api/auth/me');
      expect(html.status).toBe(200);
      expect(html.contentType).toContain('text/html');
      expect(html.text).toContain('HTML backend');
      await setBackendTargetMode(targetB, 'malformed');
      const malformed = await rawFetch(page, '/api/auth/me');
      expect(malformed.status).toBe(200);
      expect(malformed.text).toBe('{not-json');
      await setBackendTargetMode(targetB, 'ok');
      await resetBackendTarget(targetB);
      await stopVite(child);
      child = undefined;

      // --- Back to mock: controlled plain targets stay untouched ---
      stateA = await getBackendTargetState(targetA);
      stateB = await getBackendTargetState(targetB);
      const aBeforeMock = stateA.requests.length;
      const bBeforeMock = stateB.requests.length;
      child = startVite({
        VITE_USE_MOCKS: 'true',
        VITE_MOCK_ROLE: 'anonymous',
      });
      await waitForVite(origin, child);
      await page.goto(`${origin}/login`);
      await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible({
        timeout: 15_000,
      });
      const mockControllerAgain = await page.evaluate(
        () => globalThis.navigator.serviceWorker.controller?.scriptURL ?? null,
      );
      expect(mockControllerAgain).toBe(`${origin}/mockServiceWorker.js`);
      const backToMock = await authRequest(page, 'me');
      expect(backToMock).toMatchObject({
        status: 401,
        data: { code: 'SESSION_REQUIRED' },
      });
      stateA = await getBackendTargetState(targetA);
      stateB = await getBackendTargetState(targetB);
      expect(stateA.requests).toHaveLength(aBeforeMock);
      expect(stateB.requests).toHaveLength(bBeforeMock);
    } finally {
      await stopVite(child);
    }
  },
);
