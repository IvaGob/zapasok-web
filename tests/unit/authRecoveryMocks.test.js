import { HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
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
const second = 1_000;
const knownEmail = 'employee.fixture@example.test';
const ownerEmail = 'owner.fixture@example.test';
const unknownEmail = 'unknown.fixture@example.test';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup({
  overrides,
  randomBytes,
  deliverRecoveryToken,
  recovery,
} = {}) {
  let time = start;
  let id = 0;
  const scenario = createAuthScenario({
    now: () => time,
    nextId: () => `opaque-fixture-${++id}`,
    randomBytes,
    deliverRecoveryToken,
  });
  server.use(...createAuthHandlers(scenario, { origin, overrides, recovery }));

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

  async function sendVerify(browser, token) {
    const { token: csrfToken } = await browser.acquireCsrfToken();
    return browser.send('/api/auth/recovery/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-XSRF-TOKEN': csrfToken,
      },
      body: JSON.stringify({ token }),
    });
  }

  async function sendVerifyRaw(browser, body, headers = {}) {
    const { token } = await browser.acquireCsrfToken();
    return browser.send('/api/auth/recovery/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-XSRF-TOKEN': token,
        ...headers,
      },
      body,
    });
  }

  async function sendReset(browser, bodyObject) {
    const { token: csrfToken } = await browser.acquireCsrfToken();
    return browser.send('/api/auth/recovery/reset', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-XSRF-TOKEN': csrfToken,
      },
      body: JSON.stringify(bodyObject),
    });
  }

  async function sendResetRaw(browser, body, headers = {}) {
    const { token } = await browser.acquireCsrfToken();
    return browser.send('/api/auth/recovery/reset', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-XSRF-TOKEN': token,
        ...headers,
      },
      body,
    });
  }

  return {
    scenario,
    client,
    sendRecovery,
    sendVerify,
    sendVerifyRaw,
    sendReset,
    sendResetRaw,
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

it('issues one active token on admission and preserves the existing password', async () => {
  const { client, scenario, sendRecovery } = setup();
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  await expectThrottled(await sendRecovery(browser, knownEmail), 60);
  expect(activeRecords(scenario)).toHaveLength(1);
  expect(scenario.recovery.outbox).toHaveLength(1);
  await expect(
    browser.signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({
    account: { username: 'employee.fixture', role: 'Employee' },
  });
});

// Recovery token.random secret: issuance sources 32 random bytes and stores
// only a server-side digest. The canonical 43-character encoding leaves four
// meaningful bits in the final sextet, restricting its alphabet index to a
// multiple of four.
const canonicalTokenPattern = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const rangeBytes32 = Uint8Array.from({ length: 32 }, (_, index) => index);
const rangeToken = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const unknownCanonicalToken = 'A'.repeat(43);
const expectedHint = 'e•••@example.test';
const unusableDetail = 'The token is invalid, expired, used or superseded.';

// Deterministic provider: every issuance gets a distinct fixed byte string.
function sequentialBytes() {
  let issued = 0;
  return () => {
    issued += 1;
    return Uint8Array.from(rangeBytes32, (byte) => byte ^ issued);
  };
}

function decodeRecoveryToken(token) {
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes = [];
  for (let index = 0; index < token.length; index += 4) {
    const chunk = token.slice(index, index + 4);
    const values = [...chunk].map((character) => alphabet.indexOf(character));
    const packed =
      (values[0] << 18) |
      (values[1] << 12) |
      ((values[2] ?? 0) << 6) |
      (values[3] ?? 0);
    bytes.push((packed >> 16) & 255);
    if (chunk.length > 2) bytes.push((packed >> 8) & 255);
    if (chunk.length > 3) bytes.push(packed & 255);
  }
  return Uint8Array.from(bytes);
}

function activeRecords(scenario) {
  return [...scenario.recovery.tokens.values()].filter(
    (record) => record.disposition === 'active',
  );
}

async function expectHint(response, hint = expectedHint) {
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('Content-Type')).toBe('application/json');
  const text = await response.text();
  expect(text).not.toContain(hint === expectedHint ? knownEmail : ownerEmail);
  expect(JSON.parse(text)).toEqual({ accountHint: hint });
}

async function expectUnusable(response) {
  expect(response.status).toBe(410);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('Content-Type')).toBe('application/problem+json');
  const body = await response.json();
  expect(body).toEqual({
    type: 'about:blank',
    status: 410,
    title: 'Gone',
    code: 'RECOVERY_LINK_UNUSABLE',
    detail: unusableDetail,
  });
  expect(JSON.stringify(body)).not.toContain(knownEmail);
  return body;
}

async function expectReset(response) {
  expect(response.status).toBe(204);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  await expect(response.text()).resolves.toBe('');
}

async function expectValidation(response, fieldErrors) {
  expect(response.status).toBe(422);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('Content-Type')).toBe('application/problem+json');
  await expect(response.json()).resolves.toEqual({
    type: 'about:blank',
    status: 422,
    title: 'Unprocessable Content',
    code: 'VALIDATION_FAILED',
    detail: 'Input failed validation.',
    fieldErrors,
  });
}

it('derives a canonical token only from the injected random bytes', async () => {
  const { client, scenario, sendRecovery, sendVerify } = setup({
    randomBytes: () => Uint8Array.from(rangeBytes32),
  });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  expect(scenario.recovery.outbox).toHaveLength(1);
  const { token, sequence } = scenario.recovery.outbox[0];
  expect(token).toBe(rangeToken);
  expect(token).toMatch(canonicalTokenPattern);
  expect(decodeRecoveryToken(token)).toEqual(rangeBytes32);
  expect(sequence).toBe(1);

  // Recovery token.server-side digest: the raw secret is never a store key,
  // and stored records expose neither it nor the full account address.
  expect(scenario.recovery.tokens.has(token)).toBe(false);
  const records = [...scenario.recovery.tokens.values()];
  expect(records).toHaveLength(1);
  const [record] = records;
  expect(scenario.recovery.tokens.has(record.tokenDigest)).toBe(true);
  expect(record.tokenDigest).not.toBe(token);
  expect(record).toMatchObject({
    sequence: 1,
    disposition: 'active',
    committedAt: start,
    expiresAt: start + 60 * 60 * second,
  });
  expect(JSON.stringify(record)).not.toContain(token);
  expect(JSON.stringify(record)).not.toContain(knownEmail);
  await expectHint(await sendVerify(browser, token));
});

it('returns the strict masked hint only for a valid link', async () => {
  const { client, scenario, sendRecovery, sendVerify } = setup();
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);
  expect(token).toMatch(canonicalTokenPattern);

  const response = await sendVerify(browser, token);
  const text = await response.clone().text();
  expect(text).not.toContain(token);
  expect(text).not.toContain(knownEmail);
  await expectHint(response);
  await expect(browser.verifyRecoveryLink({ token })).resolves.toEqual({
    accountHint: expectedHint,
  });
});

it('masks the owner address when the owner token verifies', async () => {
  const { client, scenario, sendRecovery, sendVerify } = setup();
  const browser = client();

  await expectAccepted(await sendRecovery(browser, ownerEmail));
  const { token } = scenario.recovery.outbox.at(-1);
  await expectHint(await sendVerify(browser, token), 'o•••@example.test');
  await expect(browser.verifyRecoveryLink({ token })).resolves.toEqual({
    accountHint: 'o•••@example.test',
  });
});

it('verifies repeatedly without consuming, extending, or touching the session', async () => {
  const { client, scenario, sendRecovery, sendVerify, advance } = setup();
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);
  const [record] = activeRecords(scenario);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { disposition, expiresAt } = record;
    await expectHint(await sendVerify(browser, token));
    expect(record).toMatchObject({ disposition, expiresAt });
    expect(activeRecords(scenario)).toEqual([record]);
  }

  await expect(
    browser.signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({
    account: { username: 'employee.fixture', role: 'Employee' },
  });
  advance(29 * 60 * second);
  await expectHint(await sendVerify(browser, token));
  advance(60 * second);
  await expect(browser.getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
});

it('rejects malformed verification bodies and gates before token lookup', async () => {
  const { client, scenario, sendRecovery, sendVerifyRaw, sendVerify } = setup();
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);

  await expectProblem(
    await sendVerifyRaw(browser, '{not json'),
    400,
    'BAD_REQUEST',
  );
  await expectProblem(
    await sendVerifyRaw(browser, JSON.stringify({})),
    400,
    'BAD_REQUEST',
  );
  for (const malformed of [42, null, true, [], {}]) {
    await expectProblem(
      await sendVerifyRaw(browser, JSON.stringify({ token: malformed })),
      400,
      'BAD_REQUEST',
    );
  }
  await expectProblem(
    await sendVerifyRaw(browser, JSON.stringify({ token, extra: true })),
    400,
    'BAD_REQUEST',
  );
  await expectProblem(
    await sendVerifyRaw(browser, JSON.stringify({ token }), {
      'Content-Type': 'text/plain',
    }),
    415,
    'UNSUPPORTED_MEDIA_TYPE',
  );
  await expectProblem(
    await sendVerifyRaw(
      browser,
      JSON.stringify({ token: 'x'.repeat(70 * 1024) }),
    ),
    413,
    'REQUEST_TOO_LARGE',
  );

  const missingCsrf = await browser.send('/api/auth/recovery/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  await expectProblem(missingCsrf, 403, 'CSRF_REJECTED');

  await expectHint(await sendVerify(browser, token));
});

it('maps every unusable token string to the same 410 problem', async () => {
  const { client, scenario, sendRecovery, sendVerify, advance } = setup({
    randomBytes: sequentialBytes(),
  });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const first = scenario.recovery.outbox.at(-1).token;
  advance(60 * second);
  await expectAccepted(await sendRecovery(browser, knownEmail));
  const secondToken = scenario.recovery.outbox.at(-1).token;
  expect(secondToken).not.toBe(first);

  const unusable = [
    '',
    'short-token',
    `${secondToken}AAAA`,
    `${secondToken}=`,
    secondToken.replace('A', '+'),
    secondToken.replace('A', '/'),
    secondToken.replace('A', ' '),
    `${secondToken.slice(0, -1)}B`,
    unknownCanonicalToken,
    first,
  ];
  for (const candidate of unusable) {
    const response = await sendVerify(browser, candidate);
    const body = await expectUnusable(response);
    expect(JSON.stringify(body)).not.toContain(candidate || 'unused');
    await expect(
      browser.verifyRecoveryLink({ token: candidate }),
    ).rejects.toMatchObject({ code: 'RECOVERY_LINK_UNUSABLE' });
  }
  await expectHint(await sendVerify(browser, secondToken));

  advance(60 * 60 * second);
  await expectUnusable(await sendVerify(client(), secondToken));
});

it('expires sixty minutes after activation, not after request admission', async () => {
  let releaseDelivery;
  const captured = [];
  const deliverRecoveryToken = vi.fn(({ token }) => {
    captured.push(token);
    return new Promise((resolve) => {
      releaseDelivery = () => resolve(true);
    });
  });
  const { client, scenario, sendVerify, advance } = setup({
    randomBytes: sequentialBytes(),
    deliverRecoveryToken,
  });
  const browser = client();

  const pending = browser.requestPasswordRecovery({ email: knownEmail });
  await vi.waitFor(() => expect(deliverRecoveryToken).toHaveBeenCalledTimes(1));
  const token = captured.at(-1);
  expect(token).toMatch(canonicalTokenPattern);
  expect(scenario.recovery.tokens.size).toBe(0);

  advance(30 * 60 * second);
  releaseDelivery();
  await expect(pending).resolves.toEqual({ retryAfterSeconds: 60 });
  const [record] = activeRecords(scenario);
  expect(record).toMatchObject({
    committedAt: start + 30 * 60 * second,
    expiresAt: start + 90 * 60 * second,
  });

  advance(59 * 60 * second + 59 * second);
  await expectHint(await sendVerify(client(), token));
  advance(second);
  await expectUnusable(await sendVerify(client(), token));
});

it('preserves throttling and acceptance parity for unknown addresses', async () => {
  const delivered = [];
  const deliverRecoveryToken = vi.fn((delivery) => {
    delivered.push(delivery);
    return true;
  });
  const { client, scenario, sendRecovery } = setup({
    deliverRecoveryToken,
  });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, unknownEmail));
  expect(deliverRecoveryToken).not.toHaveBeenCalled();
  expect(delivered).toEqual([]);
  expect(scenario.recovery.outbox).toEqual([]);
  expect(scenario.recovery.tokens.size).toBe(0);
  await expectThrottled(await sendRecovery(browser, unknownEmail), 60);
  expect(deliverRecoveryToken).not.toHaveBeenCalled();
  expect(delivered).toEqual([]);
});

it('supersedes the previous token when a newer issuance activates', async () => {
  let deferNext = false;
  let releaseDelivery;
  const deliverRecoveryToken = vi.fn(({ token, sequence, accountId }) => {
    scenario.recovery.outbox.push({ token, sequence, accountId });
    if (!deferNext) return true;
    return new Promise((resolve) => {
      releaseDelivery = () => resolve(true);
    });
  });
  const { client, scenario, sendRecovery, sendVerify, advance } = setup({
    randomBytes: sequentialBytes(),
    deliverRecoveryToken,
  });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const first = scenario.recovery.outbox.at(-1);
  expect(first.sequence).toBe(1);
  await expectHint(await sendVerify(browser, first.token));

  deferNext = true;
  advance(60 * second);
  const pending = browser.requestPasswordRecovery({ email: knownEmail });
  await vi.waitFor(() => expect(deliverRecoveryToken).toHaveBeenCalledTimes(2));
  await expectHint(await sendVerify(browser, first.token));

  releaseDelivery();
  await expect(pending).resolves.toEqual({ retryAfterSeconds: 60 });

  const records = [...scenario.recovery.tokens.values()];
  expect(records).toHaveLength(2);
  expect(records.find((record) => record.sequence === 1)?.disposition).toBe(
    'superseded',
  );
  expect(records.find((record) => record.sequence === 2)?.disposition).toBe(
    'active',
  );
  await expectUnusable(await sendVerify(browser, first.token));
});

it('preserves the current token after throttling', async () => {
  const { client, scenario, sendRecovery, sendVerify } = setup({
    randomBytes: sequentialBytes(),
  });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);
  await expectHint(await sendVerify(browser, token));

  await expectThrottled(await sendRecovery(browser, knownEmail), 60);
  expect(activeRecords(scenario)).toHaveLength(1);
  await expectHint(await sendVerify(browser, token));
});

it('preserves the current token after unsuccessful provider issuance', async () => {
  let providerOutcome = 'accept';
  const delivered = [];
  const deliverRecoveryToken = vi.fn(({ token, sequence, accountId }) => {
    delivered.push({ token, sequence, accountId });
    if (providerOutcome === 'reject') {
      return Promise.reject(new Error('provider unavailable'));
    }
    if (providerOutcome === 'refuse') return false;
    return true;
  });
  const { client, scenario, sendRecovery, sendVerify, advance } = setup({
    randomBytes: sequentialBytes(),
    deliverRecoveryToken,
  });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const first = delivered.at(-1);
  await expectHint(await sendVerify(browser, first.token));

  providerOutcome = 'reject';
  advance(60 * second);
  await expectAccepted(await sendRecovery(browser, knownEmail));
  expect(activeRecords(scenario)).toHaveLength(1);
  await expectHint(await sendVerify(browser, first.token));

  providerOutcome = 'refuse';
  advance(60 * second);
  await expectAccepted(await sendRecovery(browser, knownEmail));
  expect(activeRecords(scenario)).toHaveLength(1);
  await expectHint(await sendVerify(browser, first.token));

  providerOutcome = 'accept';
  advance(16 * 60 * second);
  await expectAccepted(await sendRecovery(browser, knownEmail));
  expect(activeRecords(scenario)).toHaveLength(1);
  await expectUnusable(await sendVerify(browser, first.token));
});

it('discards a stale issuance when a newer sequence commits first', async () => {
  let releaseFirst;
  let calls = 0;
  const delivered = [];
  const deliverRecoveryToken = vi.fn(({ token, sequence, accountId }) => {
    calls += 1;
    delivered.push({ token, sequence, accountId });
    if (calls === 1) {
      return new Promise((resolve) => {
        releaseFirst = () => resolve(true);
      });
    }
    return true;
  });
  const { client, scenario, sendRecovery, sendVerify, advance } = setup({
    randomBytes: sequentialBytes(),
    deliverRecoveryToken,
  });
  const browser = client();

  const firstRequest = browser.requestPasswordRecovery({
    email: knownEmail,
  });
  await vi.waitFor(() => expect(deliverRecoveryToken).toHaveBeenCalledTimes(1));
  const firstToken = delivered.at(-1).token;

  advance(60 * second);
  await expectAccepted(await sendRecovery(browser, knownEmail));
  const secondToken = delivered.at(-1).token;
  expect(secondToken).not.toBe(firstToken);
  await expectHint(await sendVerify(browser, secondToken));

  releaseFirst();
  await expect(firstRequest).resolves.toEqual({ retryAfterSeconds: 60 });
  expect(activeRecords(scenario)).toHaveLength(1);
  await expectUnusable(await sendVerify(browser, firstToken));
  await expectHint(await sendVerify(browser, secondToken));
});

it('resets to the exact new password, consumes the token and rejects the old password', async () => {
  const { client, scenario, sendRecovery, sendVerify, sendReset } = setup({
    randomBytes: sequentialBytes(),
  });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);
  await expectHint(await sendVerify(browser, token));

  const exact = '  Синтетичний пароль 👍  ';
  await expect(
    browser.resetPassword({
      token,
      password: exact,
      passwordConfirmation: exact,
    }),
  ).resolves.toBeUndefined();

  const [record] = [...scenario.recovery.tokens.values()];
  expect(record.disposition).toBe('consumed');
  expect(activeRecords(scenario)).toHaveLength(0);
  await expectUnusable(await sendVerify(browser, token));
  await expectUnusable(
    await sendReset(browser, {
      token,
      password: 'Another valid 💪',
      passwordConfirmation: 'Another valid 💪',
    }),
  );

  await expect(
    browser.signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  await expect(
    browser.signIn({
      username: 'employee.fixture',
      password: exact.trim(),
    }),
  ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  await expect(
    browser.signIn({
      username: 'employee.fixture',
      password: exact.toUpperCase(),
    }),
  ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  await expect(
    browser.signIn({ username: 'employee.fixture', password: exact }),
  ).resolves.toMatchObject({
    account: { username: 'employee.fixture', role: 'Employee' },
  });
});

it('returns 410 before new-password validation for every unusable token string', async () => {
  const { client, scenario, sendRecovery, sendReset, advance } = setup({
    randomBytes: sequentialBytes(),
  });
  const browser = client();
  const invalidPassword = { password: 'short', passwordConfirmation: 'nope' };

  await expectUnusable(
    await sendReset(browser, {
      token: unknownCanonicalToken,
      ...invalidPassword,
    }),
  );

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const first = scenario.recovery.outbox.at(-1).token;
  advance(60 * second);
  await expectAccepted(await sendRecovery(browser, knownEmail));
  const secondToken = scenario.recovery.outbox.at(-1).token;

  await expectUnusable(
    await sendReset(browser, { token: '', ...invalidPassword }),
  );
  await expectUnusable(
    await sendReset(browser, { token: first, ...invalidPassword }),
  );
  // The expired token is unusable too, still before field validation. A
  // fresh context avoids the idle CSRF lifetime of the original browser.
  advance(60 * 60 * second);
  await expectUnusable(
    await sendReset(client(), { token: secondToken, ...invalidPassword }),
  );
});

it('rejects malformed reset bodies and gates before token lookup', async () => {
  const { client, scenario, sendRecovery, sendVerify, sendResetRaw } = setup();
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);
  const valid = {
    token,
    password: 'A valid password',
    passwordConfirmation: 'A valid password',
  };

  // Security gate first: a missing CSRF token wins over an unusable token.
  const missingCsrf = await browser.send('/api/auth/recovery/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: unknownCanonicalToken,
      password: 'short',
      passwordConfirmation: 'nope',
    }),
  });
  await expectProblem(missingCsrf, 403, 'CSRF_REJECTED');

  await expectProblem(
    await sendResetRaw(browser, '{not json'),
    400,
    'BAD_REQUEST',
  );
  await expectProblem(await sendResetRaw(browser, 'null'), 400, 'BAD_REQUEST');
  await expectProblem(
    await sendResetRaw(
      browser,
      JSON.stringify({
        password: valid.password,
        passwordConfirmation: valid.passwordConfirmation,
      }),
    ),
    400,
    'BAD_REQUEST',
  );
  await expectProblem(
    await sendResetRaw(browser, JSON.stringify({ ...valid, token: 42 })),
    400,
    'BAD_REQUEST',
  );
  await expectProblem(
    await sendResetRaw(browser, JSON.stringify({ ...valid, password: 42 })),
    400,
    'BAD_REQUEST',
  );
  await expectProblem(
    await sendResetRaw(
      browser,
      JSON.stringify({ ...valid, passwordConfirmation: 42 }),
    ),
    400,
    'BAD_REQUEST',
  );
  await expectProblem(
    await sendResetRaw(browser, JSON.stringify({ ...valid, extra: true })),
    400,
    'BAD_REQUEST',
  );
  await expectProblem(
    await sendResetRaw(browser, JSON.stringify(valid), {
      'Content-Type': 'text/plain',
    }),
    415,
    'UNSUPPORTED_MEDIA_TYPE',
  );
  await expectProblem(
    await sendResetRaw(
      browser,
      JSON.stringify({ ...valid, token: 'x'.repeat(70 * 1024) }),
    ),
    413,
    'REQUEST_TOO_LARGE',
  );

  await expectHint(await sendVerify(browser, token));
  expect(activeRecords(scenario)).toHaveLength(1);
});

it('maps exact reset validation errors and preserves the token and prior state', async () => {
  const { client, scenario, sendRecovery, sendVerify, sendReset } = setup({
    randomBytes: sequentialBytes(),
  });
  const browser = client();
  const sessionClient = client();

  await expect(
    sessionClient.signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({ account: { username: 'employee.fixture' } });

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);

  const cases = [
    [
      { password: 'short1', passwordConfirmation: 'short1' },
      { password: ['TOO_SHORT'] },
    ],
    [
      { password: '😀'.repeat(129), passwordConfirmation: '😀'.repeat(129) },
      { password: ['TOO_LONG'] },
    ],
    [
      { password: '12345678', passwordConfirmation: '12345678' },
      { password: ['ALL_DECIMAL_DIGITS'] },
    ],
    [
      { password: '١٢٣٤٥٦٧٨', passwordConfirmation: '١٢٣٤٥٦٧٨' },
      { password: ['ALL_DECIMAL_DIGITS'] },
    ],
    [
      { password: '        ', passwordConfirmation: '        ' },
      { password: ['ALL_WHITESPACE'] },
    ],
    [
      { password: 'abcd\rEFGH', passwordConfirmation: 'abcd\rEFGH' },
      { password: ['INVALID_FORMAT'] },
    ],
    [
      {
        password: 'A valid password',
        passwordConfirmation: 'A valid password!',
      },
      { passwordConfirmation: ['MISMATCH'] },
    ],
    [
      { password: 'abcdefg\ud800', passwordConfirmation: 'abcdefg\ud800' },
      {
        password: ['INVALID_UNICODE'],
        passwordConfirmation: ['INVALID_UNICODE'],
      },
    ],
    [
      {
        password: 'A valid password',
        passwordConfirmation: 'A valid passwor\ud800',
      },
      { passwordConfirmation: ['INVALID_UNICODE'] },
    ],
    [
      { password: 'abcdefg\ud800', passwordConfirmation: 'A valid password' },
      { password: ['INVALID_UNICODE'] },
    ],
  ];

  for (const [fields, fieldErrors] of cases) {
    await expectValidation(
      await sendReset(browser, { token, ...fields }),
      fieldErrors,
    );
    const [record] = activeRecords(scenario);
    expect(record.disposition).toBe('active');
    await expectHint(await sendVerify(browser, token));
  }

  expect(scenario.recovery.tokens.size).toBe(1);
  await expect(sessionClient.getCurrentSession()).resolves.toMatchObject({
    account: { username: 'employee.fixture' },
  });
  await expect(
    client().signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({ account: { username: 'employee.fixture' } });
});

it('revalidates supersession at commit time after a successful verification', async () => {
  const { client, scenario, sendRecovery, sendVerify, sendReset, advance } =
    setup({ randomBytes: sequentialBytes() });
  const browser = client();
  const replacement = {
    password: 'Replacement password',
    passwordConfirmation: 'Replacement password',
  };

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const first = scenario.recovery.outbox.at(-1).token;
  await expectHint(await sendVerify(browser, first));

  advance(60 * second);
  await expectAccepted(await sendRecovery(browser, knownEmail));
  const secondToken = scenario.recovery.outbox.at(-1).token;
  await expectHint(await sendVerify(browser, secondToken));

  await expectUnusable(
    await sendReset(browser, { token: first, ...replacement }),
  );
  await expectReset(
    await sendReset(browser, { token: secondToken, ...replacement }),
  );
  await expect(
    client().signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  await expect(
    client().signIn({
      username: 'employee.fixture',
      password: 'Replacement password',
    }),
  ).resolves.toMatchObject({ account: { username: 'employee.fixture' } });
});

it('rejects commit at the sixty-minute expiry boundary', async () => {
  const { client, scenario, sendRecovery, sendVerify, sendReset, advance } =
    setup({ randomBytes: sequentialBytes() });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);

  advance(60 * 60 * second - second);
  await expectHint(await sendVerify(client(), token));
  advance(second);
  await expectUnusable(
    await sendReset(client(), {
      token,
      password: 'Replacement password',
      passwordConfirmation: 'Replacement password',
    }),
  );
  await expect(
    client().signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({ account: { username: 'employee.fixture' } });
});

it('allows exactly one concurrent reset winner for the same token', async () => {
  const { client, scenario, sendRecovery, sendReset } = setup({
    randomBytes: sequentialBytes(),
  });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);

  const firstPassword = 'First winner password';
  const secondPassword = 'Second winner password';
  const [first, second] = await Promise.all([
    sendReset(client(), {
      token,
      password: firstPassword,
      passwordConfirmation: firstPassword,
    }),
    sendReset(client(), {
      token,
      password: secondPassword,
      passwordConfirmation: secondPassword,
    }),
  ]);
  expect([first.status, second.status].sort()).toEqual([204, 410]);

  const winner =
    first.status === 204
      ? { response: first, password: firstPassword }
      : { response: second, password: secondPassword };
  const loser =
    winner.response === first
      ? { response: second, password: secondPassword }
      : { response: first, password: firstPassword };
  await expectReset(winner.response);
  await expectUnusable(loser.response);

  await expect(
    client().signIn({
      username: 'employee.fixture',
      password: winner.password,
    }),
  ).resolves.toMatchObject({ account: { username: 'employee.fixture' } });
  await expect(
    client().signIn({ username: 'employee.fixture', password: loser.password }),
  ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
});

it('revokes every session for the reset account and preserves unrelated sessions', async () => {
  const { client, scenario, sendRecovery, sendReset } = setup({
    randomBytes: sequentialBytes(),
  });
  const employeeA = client();
  const employeeB = client();
  const owner = client();
  const anonymous = client();

  await expect(
    employeeA.signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({ account: { username: 'employee.fixture' } });
  await expect(
    employeeB.signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({ account: { username: 'employee.fixture' } });
  await expect(
    owner.signIn({ username: 'owner.fixture', password: ' Owner fixture ' }),
  ).resolves.toMatchObject({
    account: { username: 'owner.fixture', role: 'Owner' },
  });

  await expectAccepted(await sendRecovery(anonymous, knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);
  const response = await sendReset(anonymous, {
    token,
    password: 'Replacement password',
    passwordConfirmation: 'Replacement password',
  });
  await expectReset(response);
  expect(response.headers.get('Set-Cookie')).toBeNull();

  await expect(employeeA.getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  await expect(employeeB.getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  await expect(owner.getCurrentSession()).resolves.toMatchObject({
    account: { username: 'owner.fixture', role: 'Owner' },
  });
});

it('clears the presented cookie only when it belongs to the reset account', async () => {
  const { client, scenario, sendRecovery, sendReset } = setup({
    randomBytes: sequentialBytes(),
  });
  const employee = client();
  const owner = client();

  await expect(
    employee.signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({ account: { username: 'employee.fixture' } });
  await expect(
    owner.signIn({ username: 'owner.fixture', password: ' Owner fixture ' }),
  ).resolves.toMatchObject({
    account: { username: 'owner.fixture', role: 'Owner' },
  });

  await expectAccepted(await sendRecovery(client(), knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);
  const response = await sendReset(employee, {
    token,
    password: 'Replacement password',
    passwordConfirmation: 'Replacement password',
  });
  await expectReset(response);
  expect(response.headers.get('Set-Cookie')).toBe(
    `${sessionCookieName}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`,
  );
  await expect(employee.getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
  await expect(owner.getCurrentSession()).resolves.toMatchObject({
    account: { username: 'owner.fixture', role: 'Owner' },
  });
});

it('does not clear an unrelated presented session cookie on reset', async () => {
  const { client, scenario, sendRecovery, sendReset } = setup({
    randomBytes: sequentialBytes(),
  });
  const employee = client();
  const owner = client();

  await expect(
    employee.signIn({
      username: 'employee.fixture',
      password: ' Employee fixture ',
    }),
  ).resolves.toMatchObject({ account: { username: 'employee.fixture' } });
  await expect(
    owner.signIn({ username: 'owner.fixture', password: ' Owner fixture ' }),
  ).resolves.toMatchObject({
    account: { username: 'owner.fixture', role: 'Owner' },
  });

  await expectAccepted(await sendRecovery(client(), knownEmail));
  const { token } = scenario.recovery.outbox.at(-1);
  const response = await sendReset(owner, {
    token,
    password: 'Replacement password',
    passwordConfirmation: 'Replacement password',
  });
  await expectReset(response);
  expect(response.headers.get('Set-Cookie')).toBeNull();
  await expect(owner.getCurrentSession()).resolves.toMatchObject({
    account: { username: 'owner.fixture', role: 'Owner' },
  });
  await expect(employee.getCurrentSession()).rejects.toMatchObject({
    code: 'SESSION_REQUIRED',
  });
});

it('discards a token issued before a committed reset even if delivery finishes later', async () => {
  const delivered = [];
  let releaseSecond;
  const deliverRecoveryToken = vi.fn(({ token, sequence, accountId }) => {
    delivered.push({ token, sequence, accountId });
    if (delivered.length === 2) {
      return new Promise((resolve) => {
        releaseSecond = () => resolve(true);
      });
    }
    return true;
  });
  const { client, scenario, sendRecovery, sendVerify, sendReset, advance } =
    setup({ randomBytes: sequentialBytes(), deliverRecoveryToken });
  const browser = client();

  await expectAccepted(await sendRecovery(browser, knownEmail));
  const firstToken = delivered.at(-1).token;
  await expectHint(await sendVerify(browser, firstToken));

  advance(60 * second);
  const pending = browser.requestPasswordRecovery({ email: knownEmail });
  await vi.waitFor(() => expect(deliverRecoveryToken).toHaveBeenCalledTimes(2));
  const staleToken = delivered.at(-1).token;
  expect(staleToken).not.toBe(firstToken);

  await expectReset(
    await sendReset(browser, {
      token: firstToken,
      password: 'Replacement password',
      passwordConfirmation: 'Replacement password',
    }),
  );
  const [firstRecord] = [...scenario.recovery.tokens.values()];
  expect(firstRecord.disposition).toBe('consumed');

  releaseSecond();
  await expect(pending).resolves.toEqual({ retryAfterSeconds: 60 });
  await expectUnusable(await sendVerify(browser, staleToken));
  expect(scenario.recovery.tokens.size).toBe(1);
  expect(activeRecords(scenario)).toHaveLength(0);

  advance(60 * second);
  await expectAccepted(await sendRecovery(browser, knownEmail));
  const thirdToken = delivered.at(-1).token;
  expect(thirdToken).not.toBe(staleToken);
  await expectHint(await sendVerify(browser, thirdToken));
});
