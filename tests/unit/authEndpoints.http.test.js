import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { createAuthEndpoints } from '../../src/api/authEndpoints.js';
import { createApiClient } from '../../src/api/client.js';
import { server } from '../fixtures/mswServer.js';

const origin = 'https://frontend-fixture.test';
const expiresAt = '2028-02-29T12:00:00.125Z';
const employee = {
  account: { username: 'Ірина', role: 'Employee' },
  expiresAt,
};
const owner = {
  account: { username: 'iryna.owner', role: 'Owner' },
  expiresAt,
};
const token = 'a'.repeat(42) + 'A';
const login = { username: 'Ірина', password: ' ' };
const reset = {
  token,
  password: ' Exact 🙂 ',
  passwordConfirmation: ' Exact 🙂 ',
};
const recovery = { email: 'iryna+work@example.test' };
const marker = 'synthetic-private-marker';
const csrfProof = 'fixture-proof';
const sessionCookie = '__Host-zapasok-session=synthetic-opaque-id';

const operations = [
  ['acquireCsrfToken', 'GET', '/csrf', undefined, 200, { token: csrfProof }],
  ['signIn', 'POST', '/login', login, 200, employee],
  ['getCurrentSession', 'GET', '/me', undefined, 200, owner],
  ['signOut', 'POST', '/logout', undefined, 204, undefined],
  [
    'requestPasswordRecovery',
    'POST',
    '/recovery/requests',
    recovery,
    202,
    { retryAfterSeconds: 60 },
  ],
  [
    'verifyRecoveryLink',
    'POST',
    '/recovery/verify',
    { token },
    200,
    { accountHint: 'i•••@example.test' },
  ],
  ['resetPassword', 'POST', '/recovery/reset', reset, 204, undefined],
];

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup(method, path, respond, cookie) {
  const url = origin + '/api/auth' + path;
  const onUnauthorized = vi.fn();
  const fetchImpl = vi.fn((target, options) => {
    // Node Fetch has no browser cookie jar. Only the test transport attaches it.
    const headers = new globalThis.Headers(options.headers);
    if (cookie && options.credentials === 'include') {
      headers.set('Cookie', cookie);
    }
    return globalThis.fetch(new globalThis.URL(target, origin), {
      ...options,
      headers,
    });
  });
  const handle = vi.fn(respond);
  server.use(http[method.toLowerCase()](url, handle));
  const endpoints = createAuthEndpoints(
    createApiClient({
      fetchImpl,
      onUnauthorized,
      requiresCsrf: (url, options) =>
        url.startsWith('/api/auth/') && options.method === 'POST',
      getCsrfToken: () => csrfProof,
    }),
  );
  return { endpoints, handle, fetchImpl, onUnauthorized };
}

function invoke(endpoints, operation, body, options) {
  return body === undefined
    ? endpoints[operation](options)
    : endpoints[operation]({ ...body, extra: marker }, options);
}

it.each(operations)(
  'sends the %s contract request',
  async (operation, method, path, body, status, result) => {
    const observed = vi.fn();
    const needsSession = path === '/me' || path === '/logout';
    const respond = async ({ request }) => {
      const cookie = request.headers.get('Cookie');
      if (needsSession && cookie !== sessionCookie) {
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Unauthorized',
            status: 401,
            code: 'SESSION_REQUIRED',
          },
          {
            status: 401,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        );
      }
      observed({
        url: request.url,
        method: request.method,
        type: request.headers.get('Content-Type'),
        csrf: request.headers.get('X-XSRF-TOKEN'),
        cookie,
        body: await request.text(),
      });
      return status === 204
        ? new HttpResponse(null, { status })
        : HttpResponse.json(result, { status });
    };
    const { endpoints, fetchImpl, handle } = setup(
      method,
      path,
      respond,
      needsSession ? sessionCookie : undefined,
    );
    const signal = new globalThis.AbortController().signal;
    const attempts = operation === 'requestPasswordRecovery' ? 2 : 1;

    for (let attempt = 0; attempt < attempts; attempt++) {
      await expect(
        invoke(endpoints, operation, body, { signal }),
      ).resolves.toEqual(result);
    }

    expect(handle).toHaveBeenCalledTimes(attempts);
    expect(observed).toHaveBeenCalledTimes(attempts);
    for (let attempt = 1; attempt <= attempts; attempt++) {
      expect(observed).toHaveBeenNthCalledWith(attempt, {
        url: origin + '/api/auth' + path,
        method,
        type: body === undefined ? null : 'application/json',
        csrf: method === 'POST' ? csrfProof : null,
        cookie: needsSession ? sessionCookie : null,
        body: body === undefined ? '' : JSON.stringify(body),
      });
      expect(fetchImpl).toHaveBeenNthCalledWith(
        attempt,
        '/api/auth' + path,
        expect.objectContaining({ credentials: 'include', signal }),
      );
    }

    if (needsSession) {
      const anonymous = setup(method, path, respond);
      await expect(
        invoke(anonymous.endpoints, operation, body),
      ).rejects.toMatchObject({
        kind: 'http',
        status: 401,
        code: 'SESSION_REQUIRED',
      });
      expect(anonymous.handle).toHaveBeenCalledTimes(1);
      expect(anonymous.onUnauthorized).not.toHaveBeenCalled();
    }
  },
);

it.each(operations)(
  'keeps %s failures in the auth workflow',
  async (operation, method, path, body) => {
    const code =
      operation === 'signIn' ? 'INVALID_CREDENTIALS' : 'SESSION_REQUIRED';
    const { endpoints, onUnauthorized } = setup(method, path, () =>
      HttpResponse.json(
        { type: 'about:blank', status: 401, title: 'Unauthorized', code },
        {
          status: 401,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    );

    await expect(invoke(endpoints, operation, body)).rejects.toMatchObject({
      kind: 'http',
      status: 401,
      code,
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
  },
);

it.each(operations)(
  'rejects an undeclared success status for %s',
  async (operation, method, path, body, status, result) => {
    const wrongStatus = status === 200 ? 201 : 200;
    const { endpoints, handle } = setup(method, path, () =>
      result === undefined
        ? new HttpResponse(null, { status: wrongStatus })
        : HttpResponse.json(result, { status: wrongStatus }),
    );
    await expect(invoke(endpoints, operation, body)).rejects.toMatchObject({
      kind: 'decode',
      status: wrongStatus,
    });
    expect(handle).toHaveBeenCalledTimes(1);
  },
);

const jsonOperations = operations.filter(([, , , , status]) => status !== 204);

it.each([
  ['acquireCsrfToken', '{"token":"hidden","token":"fixture-proof"}'],
  [
    'signIn',
    `{"account":{},"account":${JSON.stringify(employee.account)},"expiresAt":"${expiresAt}"}`,
  ],
  [
    'getCurrentSession',
    String.raw`{"account":{"username":"iryna","role":"Admin","r\u006fle":"Owner"},"expiresAt":"${expiresAt}"}`,
  ],
  [
    'requestPasswordRecovery',
    '{"retryAfterSeconds":59,"retryAfterSeconds":60}',
  ],
  [
    'verifyRecoveryLink',
    '{"accountHint":"iryna@example.test","accountHint":"i•••@example.test"}',
  ],
])('rejects duplicate JSON members for %s', async (operation, wireBody) => {
  const [, method, path, body, status] = jsonOperations.find(
    ([name]) => name === operation,
  );
  const { endpoints, handle } = setup(
    method,
    path,
    () =>
      new HttpResponse(wireBody, {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  await expect(invoke(endpoints, operation, body)).rejects.toMatchObject({
    kind: 'decode',
    status,
  });
  expect(handle).toHaveBeenCalledTimes(1);
});

it('allows JSON punctuation within string values', async () => {
  const result = { token: 'fixture{"token":"proof"}\\' };
  const { endpoints } = setup('GET', '/csrf', () => HttpResponse.json(result));
  await expect(endpoints.acquireCsrfToken()).resolves.toEqual(result);
});

it.each([
  ['signIn', 'POST', '/login', login],
  ['getCurrentSession', 'GET', '/me', undefined],
])(
  'rejects invalid UTF-8 in the %s session response',
  async (operation, method, path, body) => {
    const wireBody = new globalThis.TextEncoder().encode(
      JSON.stringify({
        ...owner,
        account: { ...owner.account, username: 'iryna?' },
      }),
    );
    wireBody[wireBody.indexOf(0x3f)] = 0xff;
    const { endpoints, handle } = setup(
      method,
      path,
      () =>
        new HttpResponse(wireBody, {
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    await expect(invoke(endpoints, operation, body)).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
    expect(handle).toHaveBeenCalledTimes(1);
  },
);

it.each(jsonOperations)(
  'rejects absent, malformed or non-JSON success data for %s',
  async (operation, method, path, body, status, result) => {
    for (const [wireBody, type] of [
      [null, 'application/json'],
      ['{' + marker, 'application/json'],
      [JSON.stringify(result), 'text/plain'],
    ]) {
      const { endpoints, handle } = setup(
        method,
        path,
        () =>
          new HttpResponse(wireBody, {
            status,
            headers: { 'Content-Type': type },
          }),
      );
      const error = await invoke(endpoints, operation, body).catch(
        (failure) => failure,
      );
      expect(error).toMatchObject({ kind: 'decode', status });
      expect(
        JSON.stringify(Object.getOwnPropertyDescriptors(error)),
      ).not.toContain(marker);
      expect(handle).toHaveBeenCalledTimes(1);
    }
  },
);

it.each(
  [
    null,
    [],
    {},
    { expiresAt },
    { account: null, expiresAt },
    { account: employee.account },
    { ...employee, sessionId: marker },
    { ...employee, account: { ...employee.account, email: marker } },
    { ...employee, account: { username: 'Ірина' } },
    { ...employee, account: { role: 'Employee' } },
    ...['', ' \u0085', 15, 'email@example.test'].map((username) => ({
      ...employee,
      account: { ...employee.account, username },
    })),
    ...['owner', 'Admin', null, ['Owner']].map((role) => ({
      ...employee,
      account: { ...employee.account, role },
    })),
    ...[
      null,
      1835438400,
      '2028-02-29',
      '2028-02-29T12:00:00',
      '2028-02-29T12:00:00+01:00',
      '2028-02-29T12:00:00-00:00',
      '2027-02-29T12:00:00Z',
      '2028-04-31T12:00:00Z',
      '2028-02-29T24:00:00Z',
      '2028-02-29T12:00:00Z\n',
    ].map((expiry) => ({ ...employee, expiresAt: expiry })),
  ].map((payload) => [payload]),
)('rejects invalid session data %j on discovery and login', async (payload) => {
  const discovery = setup('GET', '/me', () => HttpResponse.json(payload));
  const signIn = setup('POST', '/login', () => HttpResponse.json(payload));
  await expect(discovery.endpoints.getCurrentSession()).rejects.toMatchObject({
    kind: 'decode',
  });
  await expect(signIn.endpoints.signIn(login)).rejects.toMatchObject({
    kind: 'decode',
  });
});

it.each([
  {},
  { token: '' },
  { token: 42 },
  ...[
    'proof\0',
    'proof\r\nextra',
    'proof\u0001',
    'proof\u007f',
    'proof🙂',
    ' proof',
    'proof\t',
    ' ',
  ].map((token) => ({ token })),
  { token: 'proof', sessionId: marker },
])('rejects invalid CSRF data %j', async (payload) => {
  const { endpoints } = setup('GET', '/csrf', () => HttpResponse.json(payload));
  await expect(endpoints.acquireCsrfToken()).rejects.toMatchObject({
    kind: 'decode',
  });
});

it.each([
  '{}',
  '{"retryAfterSeconds":59}',
  '{"retryAfterSeconds":"60"}',
  '{"retryAfterSeconds":60.0000000000000001}',
  '{"retryAfterSeconds":119.5}',
  '{"retryAfterSeconds":9007199254740992}',
  '{"retryAfterSeconds":120,"accountExists":true}',
])('rejects malformed recovery receipt %s', async (body) => {
  const { endpoints } = setup(
    'POST',
    '/recovery/requests',
    () =>
      new HttpResponse(body, {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  await expect(
    endpoints.requestPasswordRecovery(recovery),
  ).rejects.toMatchObject({ kind: 'decode', status: 202 });
});

it.each([120, Number.MAX_SAFE_INTEGER])(
  'accepts longer recovery delay %i',
  async (retryAfterSeconds) => {
    const { endpoints } = setup('POST', '/recovery/requests', () =>
      HttpResponse.json({ retryAfterSeconds }, { status: 202 }),
    );
    await expect(endpoints.requestPasswordRecovery(recovery)).resolves.toEqual({
      retryAfterSeconds,
    });
  },
);

it('uses the recovery-only fallback for 429 without usable timing', async () => {
  const { endpoints } = setup(
    'POST',
    '/recovery/requests',
    () => new HttpResponse(null, { status: 429 }),
  );
  const verification = setup(
    'POST',
    '/recovery/verify',
    () => new HttpResponse(null, { status: 429 }),
  );
  await expect(
    endpoints.requestPasswordRecovery(recovery),
  ).rejects.toMatchObject({
    kind: 'http',
    status: 429,
    retryAfterSeconds: 60,
  });
  await expect(
    verification.endpoints.verifyRecoveryLink({ token }),
  ).rejects.toMatchObject({
    kind: 'http',
    status: 429,
    retryAfterSeconds: undefined,
  });
});

it.each([
  undefined,
  1,
  '',
  'iryna@example.test',
  '••@example.test',
  'I•••@example.test',
  '•••@Example.test',
  '•••@xn--bcher.test',
  '•••@localhost',
  '•••@-example.test',
  '•••@example.test\n',
  '•••@' +
    ['a'.repeat(63), 'b'.repeat(63), 'c'.repeat(63), 'd'.repeat(61)].join('.'),
])('rejects malformed recovery hint %j', async (accountHint) => {
  const { endpoints } = setup('POST', '/recovery/verify', () =>
    HttpResponse.json({ accountHint }),
  );
  await expect(endpoints.verifyRecoveryLink({ token })).rejects.toMatchObject({
    kind: 'decode',
  });
});

it.each([
  [{ accountHint: '•••@example.test' }, true],
  [{ accountHint: '2•••@example.test' }, true],
  [{ accountHint: 'i•••@example.test', email: marker }, false],
])(
  'enforces the recovery verification response shape %j',
  async (payload, valid) => {
    const { endpoints } = setup('POST', '/recovery/verify', () =>
      HttpResponse.json(payload),
    );
    const result = endpoints.verifyRecoveryLink({ token });
    if (valid) await expect(result).resolves.toEqual(payload);
    else await expect(result).rejects.toMatchObject({ kind: 'decode' });
  },
);

it.each([
  ['signOut', '/logout', undefined],
  ['resetPassword', '/recovery/reset', reset],
])(
  'rejects a body-bearing success response for %s',
  async (operation, path, body) => {
    const { endpoints } = setup('POST', path, () =>
      HttpResponse.json({ token: marker }),
    );
    await expect(invoke(endpoints, operation, body)).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  },
);

it.each([
  ['signOut', '/logout', undefined],
  ['resetPassword', '/recovery/reset', reset],
])(
  'rejects a 204 advertising a nonempty body for %s',
  async (operation, path, body) => {
    const { endpoints, handle } = setup(
      'POST',
      path,
      () =>
        new HttpResponse(null, {
          status: 204,
          headers: { 'Content-Length': '17' },
        }),
    );
    await expect(invoke(endpoints, operation, body)).rejects.toMatchObject({
      kind: 'decode',
      status: 204,
    });
    expect(handle).toHaveBeenCalledTimes(1);
  },
);
