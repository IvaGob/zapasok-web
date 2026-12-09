import { HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { createApiClient } from '../../src/api/client.js';
import {
  createAuthHandlers,
  mockAuthProblem,
} from '../../src/api/mocks/authHandlers.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import { createMockBrowser, server } from '../fixtures/mswServer.js';

const origin = 'https://session-fixture.test';
const start = Date.UTC(2027, 0, 1);
const second = 1_000;
const knownEmail = 'employee.fixture@example.test';
const unknownEmail = 'unknown.fixture@example.test';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup({ overrides } = {}) {
  let time = start;
  let id = 0;
  const scenario = createAuthScenario({
    now: () => time,
    nextId: () => `opaque-fixture-${++id}`,
  });
  server.use(...createAuthHandlers(scenario, { origin, overrides }));

  function client() {
    const browser = createMockBrowser(origin);
    return {
      ...createApiClient({ fetchImpl: browser.fetch }).createAuthEndpoints(),
      send: (path, options) =>
        browser.fetch(path, { ...options, credentials: 'include' }),
    };
  }

  async function sendRecovery(browser, email) {
    const { token } = await browser.acquireCsrfToken();
    return browser.send('/api/auth/recovery/requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-XSRF-TOKEN': token,
      },
      body: JSON.stringify({ email }),
    });
  }

  return {
    scenario,
    client,
    sendRecovery,
    advance(milliseconds) {
      time += milliseconds;
    },
  };
}

async function expectAccepted(response) {
  expect(response.status).toBe(202);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('Content-Type')).toBe('application/json');
  expect(response.headers.get('Retry-After')).toBeNull();
  await expect(response.json()).resolves.toEqual({ retryAfterSeconds: 60 });
}

async function expectThrottled(response, seconds) {
  expect(response.status).toBe(429);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('Content-Type')).toBe('application/problem+json');
  expect(response.headers.get('Retry-After')).toBe(String(seconds));
  await expect(response.json()).resolves.toEqual({
    type: 'about:blank',
    status: 429,
    title: 'Too Many Requests',
    code: 'RATE_LIMITED',
    retry: { retryAfterSeconds: seconds },
  });
}

async function expectProblem(response, status, code) {
  expect(response.status).toBe(status);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  await expect(response.json()).resolves.toMatchObject({ status, code });
  return response;
}

async function sendRaw(browser, body, headers = {}) {
  const { token } = await browser.acquireCsrfToken();
  return browser.send('/api/auth/recovery/requests', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': token,
      ...headers,
    },
    body,
  });
}

it('uses the same endpoint for initial requests and resends with a 60-second minimum', async () => {
  const { client, sendRecovery, advance } = setup();
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  advance(59 * second);
  await expectThrottled(await sendRecovery(browser, knownEmail), 1);
  advance(second);
  await expectAccepted(await sendRecovery(browser, knownEmail));
});

it('returns equal observable outcomes for known and unknown addresses', async () => {
  const { client, sendRecovery } = setup();
  const browser = client();

  const knownAccepted = await browser.send('/api/auth/recovery/requests', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': (await browser.acquireCsrfToken()).token,
    },
    body: JSON.stringify({ email: knownEmail }),
  });
  const unknownAccepted = await sendRecovery(browser, unknownEmail);
  await expectAccepted(knownAccepted);
  await expectAccepted(unknownAccepted);

  await expectThrottled(await sendRecovery(browser, knownEmail), 60);
  await expectThrottled(await sendRecovery(browser, unknownEmail), 60);
});

it('keeps the server countdown continuous across a new browser context', async () => {
  const { client, sendRecovery, advance } = setup();
  const first = client();
  const secondContext = client();

  await expectAccepted(await sendRecovery(first, knownEmail));
  advance(30 * second);
  await expectThrottled(await sendRecovery(secondContext, knownEmail), 30);
  advance(30 * second);
  await expectAccepted(await sendRecovery(secondContext, knownEmail));
});

it('shares one throttle key across case and whitespace variants but not aliases', async () => {
  const { client, sendRecovery } = setup();
  const browser = client();

  await expectAccepted(
    await sendRecovery(browser, '  Employee.Fixture@Example.TEST  '),
  );
  await expectThrottled(await sendRecovery(browser, knownEmail), 60);
  await expectAccepted(
    await sendRecovery(browser, 'employee.fixture+alias@example.test'),
  );
});

it('applies the stricter window limit and maps it through the client endpoint', async () => {
  const { client, sendRecovery, advance } = setup();
  const browser = client();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    await expectAccepted(await sendRecovery(browser, unknownEmail));
    advance(60 * second);
  }

  await expectThrottled(await sendRecovery(browser, unknownEmail), 720);
  await expect(
    browser.requestPasswordRecovery({ email: unknownEmail }),
  ).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfterSeconds: 720 });

  advance(720 * second);
  await expectAccepted(await sendRecovery(browser, unknownEmail));
});

it('maps accepted and throttled receipts through the client endpoint', async () => {
  const { client } = setup();
  const browser = client();

  await expect(
    browser.requestPasswordRecovery({ email: knownEmail }),
  ).resolves.toEqual({ retryAfterSeconds: 60 });
  await expect(
    browser.requestPasswordRecovery({ email: knownEmail }),
  ).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfterSeconds: 60 });
});

it.each([
  ['', 'REQUIRED'],
  ['not-an-email', 'INVALID_FORMAT'],
  ['missing.domain@example', 'INVALID_FORMAT'],
])(
  'rejects malformed address %j without starting a cooldown',
  async (email, code) => {
    const { client, sendRecovery } = setup();
    const browser = client();

    const response = await sendRecovery(browser, email);
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: { email: [code] },
    });
    await expectAccepted(await sendRecovery(browser, knownEmail));
  },
);

it('rejects malformed bodies and media types without starting a cooldown', async () => {
  const { client, sendRecovery } = setup();
  const browser = client();

  await expectProblem(await sendRaw(browser, '{not json'), 400, 'BAD_REQUEST');
  await expectProblem(
    await sendRaw(browser, JSON.stringify({ email: knownEmail, extra: true })),
    400,
    'BAD_REQUEST',
  );
  await expectProblem(
    await sendRaw(browser, JSON.stringify({ email: 'a'.repeat(70 * 1024) })),
    413,
    'REQUEST_TOO_LARGE',
  );
  await expectProblem(
    await sendRaw(browser, JSON.stringify({ email: knownEmail }), {
      'Content-Type': 'text/plain',
    }),
    415,
    'UNSUPPORTED_MEDIA_TYPE',
  );
  await expectAccepted(await sendRecovery(browser, knownEmail));
});

it('rejects a missing CSRF token without starting a cooldown', async () => {
  const { client, sendRecovery } = setup();
  const browser = client();

  const rejected = await browser.send('/api/auth/recovery/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: knownEmail }),
  });
  await expectProblem(rejected, 403, 'CSRF_REJECTED');
  await expectAccepted(await sendRecovery(browser, knownEmail));
});

it('leaves the cooldown untouched after controlled service and network failures', async () => {
  let failure = null;
  const requests = vi.fn(() => {
    if (failure === 'service') return mockAuthProblem('SERVICE_UNAVAILABLE');
    if (failure === 'network') return HttpResponse.error();
    return undefined;
  });
  const { client, sendRecovery } = setup({
    overrides: { requests },
  });
  const browser = client();

  failure = 'service';
  await expect(
    browser.requestPasswordRecovery({ email: knownEmail }),
  ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  failure = 'network';
  await expect(
    browser.requestPasswordRecovery({ email: knownEmail }),
  ).rejects.toMatchObject({ kind: 'transport' });
  failure = null;
  await expectAccepted(await sendRecovery(browser, knownEmail));
  expect(requests).toHaveBeenCalledTimes(3);
});

it('never issues a token or changes the existing password on admission or throttling', async () => {
  const { client, scenario, sendRecovery } = setup();
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  await expectThrottled(await sendRecovery(browser, knownEmail), 60);
  expect(scenario.recovery.tokens.size).toBe(0);
  await expect(
    browser.signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({
    account: { username: 'employee.fixture', role: 'Employee' },
  });
});
