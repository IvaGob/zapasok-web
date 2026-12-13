import { HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import vectors from '../../docs/api/authentication-validation.json';
import { createApiClient } from '../../src/api/client.js';
import {
  createAuthHandlers,
  mockAuthProblem,
  sessionCookieName,
} from '../../src/api/mocks/authHandlers.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import { createMockBrowser, server } from '../fixtures/mswServer.js';

const origin = 'https://session-fixture.test';
const start = Date.UTC(2027, 0, 1);
const minute = 60_000;
const employee = { username: 'employee.fixture', role: 'Employee' };
const owner = { username: 'owner.fixture', role: 'Owner' };
const credentials = {
  username: employee.username,
  password: ' Employee fixture ',
};
const csrfPath = '/api/auth/csrf';
const businessPath = '/fixture/business';
const ownerPath = '/fixture/owner';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup({
  accounts,
  overrides,
  recovery,
  respond = () => new HttpResponse(null, { status: 204 }),
} = {}) {
  let time = start;
  let id = 0;
  const scenario = createAuthScenario({
    accounts,
    now: () => time,
    nextId: () => `opaque-fixture-${++id}`,
  });
  server.use(
    ...createAuthHandlers(scenario, {
      origin,
      overrides,
      recovery,
      business: [
        { path: businessPath, respond },
        { path: ownerPath, ownerOnly: true, respond },
      ],
    }),
  );

  function client(cookies = {}) {
    const browser = createMockBrowser(origin, cookies);
    return {
      ...createApiClient({ fetchImpl: browser.fetch }).createAuthEndpoints(),
      cookies: browser.snapshotCookies,
      send: (path, options) =>
        browser.fetch(path, { ...options, credentials: 'include' }),
    };
  }

  return {
    scenario,
    client,
    open(role = null) {
      const sessionId = scenario.initialize(role);
      return client(sessionId ? { [sessionCookieName]: sessionId } : {});
    },
    minute(value) {
      time = start + value * minute;
    },
  };
}

it('initializes anonymous browsers without an authenticated session', async () => {
  const browser = setup().open();
  const response = await browser.send('/api/auth/me');
  expect(response.status).toBe(401);
  expect(response.headers.get('Set-Cookie')).toBeNull();
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  await expect(response.json()).resolves.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  await expect(browser.acquireCsrfToken()).resolves.toEqual({
    token: expect.any(String),
  });
  await expect(browser.getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  expect(browser.cookies()).not.toHaveProperty(sessionCookieName);
});

it.each([employee, owner])(
  'initializes and restores $role from its own cookie',
  async (account) => {
    const { client, open } = setup();
    const browser = open(account.role);
    const restored = client(browser.cookies());
    await expect(restored.getCurrentSession()).resolves.toEqual({
      account,
      expiresAt: '2027-01-01T12:00:00.000Z',
    });
    expect((await restored.send(businessPath)).status).toBe(204);
    expect((await restored.send(ownerPath)).status).toBe(
      account.role === 'Owner' ? 204 : 403,
    );
  },
);

it('rejects an unsupported synthetic role before issuing a session', () => {
  expect(() =>
    createAuthScenario({ accounts: [{ ...credentials, role: 'Admin' }] }),
  ).toThrow('Expected a synthetic account role of Employee or Owner');
});

it.each(vectors.username)(
  'matches the approved username vector %# over HTTP',
  async ({ input, key }) => {
    const accounts = [
      ...new Set(vectors.username.map((row) => row.key).filter(Boolean)),
    ].map((username) => ({ username, role: 'Employee', password: ' ' }));
    const browser = setup({ accounts }).open();
    const attempt = browser.signIn({ username: input, password: ' ' });
    if (key === null) {
      await expect(attempt).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
      expect(browser.cookies()).not.toHaveProperty(sessionCookieName);
    } else {
      await expect(attempt).resolves.toMatchObject({
        account: { username: key, role: 'Employee' },
      });
    }
  },
);

it.each([
  { password: ' employee fixture ' },
  { password: 'Employee fixture' },
  { password: ' Employee fixture' },
  { password: ' Employee fixture  ' },
  { username: 'unknown.fixture' },
  { username: '\uFEFFemployee.fixture' },
  { username: 'employee.fixture\u200B' },
])(
  'rejects a changed credential without changing the existing session %#',
  async (change) => {
    const browser = setup().open('Owner');
    const session = browser.cookies()[sessionCookieName];
    await expect(
      browser.signIn({ ...credentials, ...change }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    });
    expect(browser.cookies()[sessionCookieName]).toBe(session);
    await expect(browser.getCurrentSession()).resolves.toMatchObject({
      account: owner,
    });
  },
);

it('keeps Unicode 15.1 identities and legacy passwords exact', async () => {
  const browser = setup({
    accounts: [{ username: '\u1C89', role: 'Employee', password: 'café' }],
  }).open();

  await expect(
    browser.signIn({ username: '\u1C8A', password: 'café' }),
  ).rejects.toMatchObject({
    code: 'INVALID_CREDENTIALS',
  });
  await expect(
    browser.signIn({ username: '\u1C89', password: 'cafe\u0301' }),
  ).rejects.toMatchObject({
    code: 'INVALID_CREDENTIALS',
  });
  await expect(
    browser.signIn({ username: '\u1C89', password: 'café' }),
  ).resolves.toMatchObject({
    account: { username: '\u1C89', role: 'Employee' },
  });
});

function rawPost(browser, path, body, token, mediaType = 'application/json') {
  return browser.send(path, {
    method: 'POST',
    headers: { 'Content-Type': mediaType, 'X-XSRF-TOKEN': token },
    body,
  });
}

it.each([
  ['{', 'application/json', 400, 'BAD_REQUEST'],
  ['{"username":"x","password":42}', 'application/json', 400, 'BAD_REQUEST'],
  [
    '{"username":"x","password":"x","extra":true}',
    'application/json',
    400,
    'BAD_REQUEST',
  ],
  [
    '{"username":"x","password":""}',
    'application/json',
    422,
    'VALIDATION_FAILED',
  ],
  ['{}', 'text/plain', 415, 'UNSUPPORTED_MEDIA_TYPE'],
  [' '.repeat(65_537), 'application/json', 413, 'REQUEST_TOO_LARGE'],
])(
  'rejects invalid login requests with their declared HTTP problem %#',
  async (body, mediaType, status, code) => {
    const browser = setup().open();
    const { token } = await browser.acquireCsrfToken();
    const response = await rawPost(
      browser,
      '/api/auth/login',
      body,
      token,
      mediaType,
    );
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toMatchObject({ code });
    expect(browser.cookies()).not.toHaveProperty(sessionCookieName);
  },
);

it('rotates the cookie and CSRF proof on successful sign-in, revoking the presented session', async () => {
  const { open, client } = setup();
  const browser = open('Owner');
  const proof = await browser.acquireCsrfToken();
  const before = browser.cookies();

  const other = open('Employee');
  const otherProof = await other.acquireCsrfToken();
  const foreign = await rawPost(
    browser,
    '/api/auth/login',
    JSON.stringify(credentials),
    otherProof.token,
  );
  expect(foreign.status).toBe(403);
  await expect(foreign.json()).resolves.toMatchObject({
    code: 'CSRF_REJECTED',
  });

  const response = await rawPost(
    browser,
    '/api/auth/login',
    JSON.stringify(credentials),
    proof.token,
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('Set-Cookie')).toMatch(
    /; Path=\/; Secure; HttpOnly; SameSite=Lax$/,
  );
  await expect(response.json()).resolves.toEqual({
    account: employee,
    expiresAt: '2027-01-01T12:00:00.000Z',
  });
  expect(browser.cookies()[sessionCookieName]).not.toBe(
    before[sessionCookieName],
  );
  await expect(client(before).getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  await expect(
    client(browser.cookies()).getCurrentSession(),
  ).resolves.toMatchObject({ account: employee });
  await expect(other.getCurrentSession()).resolves.toMatchObject({
    account: employee,
  });

  const stale = await browser.send('/api/auth/logout', {
    method: 'POST',
    headers: { 'X-XSRF-TOKEN': proof.token },
  });
  expect(stale.status).toBe(403);
  await expect(stale.json()).resolves.toMatchObject({ code: 'CSRF_REJECTED' });
  await expect(browser.getCurrentSession()).resolves.toMatchObject({
    account: employee,
  });
  const renewed = await browser.send(csrfPath);
  await expect(renewed.json()).resolves.not.toEqual(proof);
});

it.each([
  {
    route: 'requests',
    operation: 'requestPasswordRecovery',
    body: { email: 'employee@example.test' },
    status: 202,
    payload: { retryAfterSeconds: 60 },
  },
  {
    route: 'verify',
    operation: 'verifyRecoveryLink',
    body: { token: 'a'.repeat(42) + 'A' },
    status: 200,
    payload: { accountHint: 'e•••@example.test' },
  },
])(
  'preserves the original idle deadline after recovery $route',
  async ({ route, operation, body, status, payload }) => {
    const respond = vi.fn(({ sessionId }) => {
      expect(sessionId).toBe(browser.cookies()[sessionCookieName]);
      return HttpResponse.json(payload, {
        status,
        headers: { 'Cache-Control': 'no-store' },
      });
    });
    const { open, minute: advance } = setup({ recovery: { [route]: respond } });
    const browser = open('Employee');
    advance(29);
    const rejected = await browser.send(`/api/auth/recovery/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(rejected.status).toBe(403);
    await expect(rejected.json()).resolves.toMatchObject({
      code: 'CSRF_REJECTED',
    });
    expect(respond).not.toHaveBeenCalled();
    await expect(browser[operation](body)).resolves.toMatchObject(payload);
    expect(respond).toHaveBeenCalledTimes(1);

    advance(30 - 1 / minute);
    await expect(browser.getCurrentSession()).resolves.toMatchObject({
      account: employee,
    });
    advance(30);
    await expect(browser.getCurrentSession()).rejects.toMatchObject({
      code: 'SESSION_REQUIRED',
    });
  },
);

it.each([
  'discovery',
  'CSRF acquisition',
  'forbidden',
  'service failure',
  'network failure',
])('expires precisely at 30 idle minutes after %s', async (activity) => {
  const { open, minute: advance } = setup({
    respond: () =>
      activity === 'network failure'
        ? HttpResponse.error()
        : mockAuthProblem('SERVICE_UNAVAILABLE'),
  });
  const browser = open('Employee');
  advance(29);
  switch (activity) {
    case 'discovery':
      await expect(browser.getCurrentSession()).resolves.toMatchObject({
        account: employee,
      });
      break;
    case 'CSRF acquisition':
      expect((await browser.send(csrfPath)).status).toBe(200);
      break;
    case 'forbidden':
      expect((await browser.send(ownerPath)).status).toBe(403);
      break;
    case 'service failure':
      expect((await browser.send(businessPath)).status).toBe(503);
      break;
    case 'network failure':
      await expect(browser.send(businessPath)).rejects.toThrow();
      break;
  }

  advance(30 - 1 / minute);
  await expect(browser.getCurrentSession()).resolves.toMatchObject({
    account: employee,
  });
  advance(30);
  const expired = await browser.send('/api/auth/me');
  expect(expired.status).toBe(401);
  expect(expired.headers.get('Set-Cookie')).toBeNull();
  await expect(expired.json()).resolves.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  expect(
    (await browser.send('/api/auth/logout', { method: 'POST' })).status,
  ).toBe(401);
  expect((await browser.send(businessPath)).status).toBe(401);
});

it('successful business activity refreshes only its own session without extending the 12-hour deadline', async () => {
  const { open, minute: advance } = setup();
  const active = open('Employee');
  const idle = open('Employee');

  advance(29);
  expect((await active.send(businessPath)).status).toBe(204);
  advance(30);
  await expect(idle.getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  for (let time = 58; time < 720; time += 29) {
    advance(time);
    expect((await active.send(businessPath)).status).toBe(204);
  }
  advance(720 - 1 / minute);
  expect((await active.send(businessPath)).status).toBe(204);
  await expect(active.getCurrentSession()).resolves.toMatchObject({
    expiresAt: '2027-01-01T12:00:00.000Z',
  });

  advance(720);
  await expect(active.getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  expect((await active.send(businessPath)).status).toBe(401);
});

it('an anonymous business request cannot keep a different browser signed in', async () => {
  const { open, minute: advance } = setup();
  const anonymous = open();
  const active = open('Owner');
  advance(29);
  expect((await anonymous.send(businessPath)).status).toBe(401);
  advance(30);
  await expect(active.getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
});

it('logout errors preserve the session, then success clears and revokes only the presented cookie', async () => {
  const logout = vi
    .fn()
    .mockImplementationOnce(() => mockAuthProblem('SERVICE_UNAVAILABLE'))
    .mockImplementationOnce(() => HttpResponse.error());
  const { open, client } = setup({ overrides: { logout } });
  const first = open('Employee');
  const second = open('Employee');
  const unrelated = open('Owner');
  const oldCookies = first.cookies();

  await expect(first.signOut()).rejects.toMatchObject({
    code: 'SERVICE_UNAVAILABLE',
  });
  await expect(first.getCurrentSession()).resolves.toMatchObject({
    account: employee,
  });
  await expect(first.signOut()).rejects.toMatchObject({ kind: 'transport' });
  await expect(first.getCurrentSession()).resolves.toMatchObject({
    account: employee,
  });
  expect(first.cookies()[sessionCookieName]).toBe(
    oldCookies[sessionCookieName],
  );
  expect(logout).toHaveBeenCalledTimes(2);

  const { token } = await first.acquireCsrfToken();
  const confirmed = await first.send('/api/auth/logout', {
    method: 'POST',
    headers: { 'X-XSRF-TOKEN': token },
  });
  expect(confirmed.status).toBe(204);
  expect(confirmed.headers.get('Set-Cookie')).toBe(
    `${sessionCookieName}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`,
  );
  await expect(confirmed.text()).resolves.toBe('');
  expect(first.cookies()).not.toHaveProperty(sessionCookieName);
  await expect(client(oldCookies).getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  await expect(second.getCurrentSession()).resolves.toMatchObject({
    account: employee,
  });
  await expect(unrelated.getCurrentSession()).resolves.toMatchObject({
    account: owner,
  });
  await expect(first.signOut()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
});

it('scopes delayed and unauthorized HTTP responses without altering other operations or sessions', async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const me = vi.fn().mockImplementationOnce(async () => {
    started.resolve();
    await release.promise;
    return mockAuthProblem('SESSION_REQUIRED');
  });
  const { open } = setup({ overrides: { me } });
  const first = open('Employee');
  const second = open('Owner');
  const pending = first.getCurrentSession();
  const rejected = expect(pending).rejects.toMatchObject({
    status: 401,
    code: 'SESSION_REQUIRED',
  });

  try {
    await started.promise;
    await expect(second.getCurrentSession()).resolves.toMatchObject({
      account: owner,
    });
    expect((await first.send(businessPath)).status).toBe(204);
  } finally {
    release.resolve();
    await rejected;
  }
  await expect(first.getCurrentSession()).resolves.toMatchObject({
    account: employee,
  });
});
