import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { createAuthEndpoints } from '../../src/api/authEndpoints.js';
import { createApiClient } from '../../src/api/client.js';
import { discoveryResponse } from '../fixtures/discovery.js';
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
const absence = discoveryResponse();
const noStore = { 'Cache-Control': 'no-store' };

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
  if (method === 'POST') {
    server.use(
      http.get(origin + '/api/auth/csrf', () =>
        HttpResponse.json({ token: csrfProof }),
      ),
    );
  }
  const endpoints = createAuthEndpoints(
    createApiClient({ fetchImpl, onUnauthorized }),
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
            headers: absence.headers,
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
        ? new HttpResponse(null, {
            status,
            headers: path === '/logout' ? noStore : undefined,
          })
        : HttpResponse.json(result, { status, headers: noStore });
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
      const operationCalls = fetchImpl.mock.calls.filter(
        ([target]) => target === '/api/auth' + path,
      );
      expect(operationCalls[attempt - 1]).toEqual([
        '/api/auth' + path,
        expect.objectContaining({
          credentials: 'include',
          ...(path === '/me' && { cache: 'no-store' }),
          signal:
            path === '/csrf' ? expect.any(globalThis.AbortSignal) : signal,
        }),
      ]);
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
          headers: absence.headers,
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

it.each([
  ['missing', {}],
  ['cacheable', { 'Cache-Control': 'public, max-age=3600' }],
])('rejects discovery success with %s cache policy', async (_name, headers) => {
  const { endpoints, onUnauthorized } = setup('GET', '/me', () =>
    HttpResponse.json(owner, { headers }),
  );

  await expect(endpoints.getCurrentSession()).rejects.toMatchObject({
    kind: 'decode',
    status: 200,
  });
  expect(onUnauthorized).not.toHaveBeenCalled();
});

it.each([
  ['wrong media type', 'Content-Type', 'application/json'],
  ['missing challenge', 'WWW-Authenticate', null],
  ['wrong challenge', 'WWW-Authenticate', 'Basic realm="zapasOk"'],
  ['missing cache policy', 'Cache-Control', null],
])('rejects discovery absence with %s', async (_name, header, value) => {
  const headers = new globalThis.Headers(absence.headers);
  if (value === null) headers.delete(header);
  else headers.set(header, value);
  const { endpoints, onUnauthorized } = setup(
    'GET',
    '/me',
    () => new HttpResponse(absence.body, { status: 401, headers }),
  );

  await expect(endpoints.getCurrentSession()).rejects.toMatchObject({
    kind: 'http',
    status: 401,
    code: undefined,
  });
  expect(onUnauthorized).not.toHaveBeenCalled();
});

it.each(operations)(
  'rejects an undeclared success status for %s',
  async (operation, method, path, body, status, result) => {
    const wrongStatus = status === 200 ? 201 : 200;
    const { endpoints, handle } = setup(method, path, () =>
      result === undefined
        ? new HttpResponse(null, { status: wrongStatus })
        : HttpResponse.json(result, { status: wrongStatus, headers: noStore }),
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
        headers: { ...noStore, 'Content-Type': 'application/json' },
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
          headers: { ...noStore, 'Content-Type': 'application/json' },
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
  const discovery = setup('GET', '/me', () =>
    HttpResponse.json(payload, { headers: noStore }),
  );
  const signIn = setup('POST', '/login', () =>
    HttpResponse.json(payload, { headers: noStore }),
  );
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
          headers: { ...noStore, 'Content-Length': '17' },
        }),
    );
    await expect(invoke(endpoints, operation, body)).rejects.toMatchObject({
      kind: 'decode',
      status: 204,
    });
    expect(handle).toHaveBeenCalledTimes(1);
  },
);

function csrfScenario(...handlers) {
  server.use(...handlers);
  const fetchImpl = vi.fn((target, options) =>
    globalThis.fetch(new globalThis.URL(target, origin), options),
  );
  const request = createApiClient({ fetchImpl });
  return { endpoints: createAuthEndpoints(request), request, fetchImpl };
}

const authUrl = (path) => origin + '/api/auth' + path;
const proofHeader = 'X-XSRF-TOKEN';

function csrfProblem(code, status = 403) {
  return HttpResponse.json(
    { type: 'about:blank', title: 'Request rejected', status, code },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

it.each([
  ['/api/auth/login', 'POST'],
  ['/api/auth/csrf', 'GET'],
  ['/api/auth/me', 'GET'],
  [origin + '/api/auth/me', 'GET'],
  [new globalThis.URL(authUrl('/csrf')), 'GET'],
  [new globalThis.Request(authUrl('/me')), 'GET'],
  ['/api/auth/other', 'POST'],
])('blocks caller CSRF proof on a raw request to %s', async (url, method) => {
  const fetchImpl = vi.fn(async () => HttpResponse.json(employee));
  const getCsrfToken = vi.fn(() => 'configured-proof');
  const request = createApiClient({
    fetchImpl,
    requiresCsrf: () => true,
    getCsrfToken,
  });
  await request(
    url,
    { method, headers: { 'x-xsrf-token': marker } },
    { csrfToken: marker },
    marker,
  );
  expect(fetchImpl.mock.lastCall[1].headers.get(proofHeader)).toBeNull();
  expect(getCsrfToken).not.toHaveBeenCalled();
});

it('keeps configured proof out of auth endpoints and uses acquired proof for login', async () => {
  const fetchImpl = vi.fn(async (url) =>
    HttpResponse.json(url.endsWith('/csrf') ? { token: csrfProof } : employee, {
      headers: noStore,
    }),
  );
  const getCsrfToken = vi.fn(() => 'configured-proof');
  const endpoints = createAuthEndpoints(
    createApiClient({ fetchImpl, requiresCsrf: () => true, getCsrfToken }),
  );

  await endpoints.getCurrentSession();
  await endpoints.signIn(login);

  expect(
    fetchImpl.mock.calls.map(([url, init]) => [
      url,
      init.headers.get(proofHeader),
    ]),
  ).toEqual([
    ['/api/auth/me', null],
    ['/api/auth/csrf', null],
    ['/api/auth/login', csrfProof],
  ]);
  expect(getCsrfToken).not.toHaveBeenCalled();
});

it('shares one credentialed proof acquisition across concurrent endpoint wrappers', async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const bootstrap = vi.fn(async () => {
    started.resolve();
    await release.promise;
    return HttpResponse.json({ token: csrfProof });
  });
  const proofs = [];
  const { endpoints, request, fetchImpl } = csrfScenario(
    http.get(authUrl('/csrf'), bootstrap),
    http.post(authUrl('/recovery/requests'), ({ request }) => {
      proofs.push(request.headers.get(proofHeader));
      return HttpResponse.json({ retryAfterSeconds: 60 }, { status: 202 });
    }),
  );

  const results = Promise.allSettled([
    endpoints.requestPasswordRecovery(recovery),
    createAuthEndpoints(request).requestPasswordRecovery(recovery),
  ]);
  await Promise.race([started.promise, results]);
  const callsWhileWaiting = fetchImpl.mock.calls.length;
  release.resolve();
  expect(await results).toEqual(
    Array.from({ length: 2 }, () => ({
      status: 'fulfilled',
      value: { retryAfterSeconds: 60 },
    })),
  );
  expect(callsWhileWaiting).toBe(1);
  expect(bootstrap).toHaveBeenCalledTimes(1);
  expect(proofs).toEqual([csrfProof, csrfProof]);
  expect(fetchImpl.mock.calls[0][1]).toMatchObject({
    credentials: 'include',
    method: 'GET',
  });
  expect(fetchImpl.mock.calls[0][1].headers.has(proofHeader)).toBe(false);
});

it.each([
  [
    'signIn',
    '/login',
    login,
    () => HttpResponse.json(employee, { headers: noStore }),
  ],
  [
    'signOut',
    '/logout',
    undefined,
    () => new HttpResponse(null, { status: 204, headers: noStore }),
  ],
  [
    'resetPassword',
    '/recovery/reset',
    reset,
    () => new HttpResponse(null, { status: 204 }),
  ],
  [
    'getCurrentSession',
    '/me',
    undefined,
    () => new HttpResponse(absence.body, absence),
  ],
])(
  'renews the proof across wrappers after %s changes the identity context',
  async (operation, path, body, respond) => {
    let acquisitions = 0;
    const proof = (number) => csrfProof + number;
    const { endpoints, request, fetchImpl } = csrfScenario(
      http.get(authUrl('/csrf'), () =>
        HttpResponse.json({ token: proof(++acquisitions) }),
      ),
      http[operation === 'getCurrentSession' ? 'get' : 'post'](
        authUrl(path),
        respond,
      ),
      http.post(authUrl('/recovery/requests'), () =>
        HttpResponse.json({ retryAfterSeconds: 60 }, { status: 202 }),
      ),
    );
    const otherEndpoints = createAuthEndpoints(request);
    await expect(otherEndpoints.acquireCsrfToken()).resolves.toEqual({
      token: proof(1),
    });
    const result = invoke(endpoints, operation, body);
    if (operation === 'getCurrentSession') {
      await expect(result).rejects.toMatchObject({ code: 'SESSION_REQUIRED' });
    } else {
      await result;
    }
    expect(acquisitions).toBe(1);
    await expect(
      otherEndpoints.requestPasswordRecovery(recovery),
    ).resolves.toEqual({
      retryAfterSeconds: 60,
    });
    expect(acquisitions).toBe(2);
    expect(fetchImpl.mock.lastCall[1].headers.get(proofHeader)).toBe(proof(2));
  },
);

it('keeps proof in client memory and ignores caller proof headers', async () => {
  const localStorage = { getItem: vi.fn(), setItem: vi.fn() };
  const sessionStorage = { getItem: vi.fn(), setItem: vi.fn() };
  const cookie = vi.fn();
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('sessionStorage', sessionStorage);
  vi.stubGlobal(
    'document',
    Object.defineProperty({}, 'cookie', { set: cookie }),
  );
  const bootstrap = vi.fn(() => HttpResponse.json({ token: csrfProof }));
  const { endpoints, request, fetchImpl } = csrfScenario(
    http.get(authUrl('/csrf'), bootstrap),
    http.get(authUrl('/me'), () => HttpResponse.json(employee)),
    http.post(authUrl('/other'), () => new HttpResponse(null, { status: 204 })),
    http.post(authUrl('/login'), () =>
      HttpResponse.json(employee, { headers: noStore }),
    ),
  );
  const headers = { 'x-xsrf-token': marker };
  try {
    const exposed = await endpoints.acquireCsrfToken();
    exposed.token = marker;
    await expect(endpoints.acquireCsrfToken()).resolves.toEqual({
      token: csrfProof,
    });
    await expect(
      createAuthEndpoints(request).acquireCsrfToken(),
    ).resolves.toEqual({ token: csrfProof });
    expect(bootstrap).toHaveBeenCalledTimes(1);
    await expect(
      createAuthEndpoints(createApiClient({ fetchImpl })).acquireCsrfToken(),
    ).resolves.toEqual({ token: csrfProof });
    expect(bootstrap).toHaveBeenCalledTimes(2);
    await request('/api/auth/me', { headers }, { csrfToken: marker });
    await request(
      '/api/auth/other',
      { method: 'POST', headers },
      { csrfToken: marker },
    );
    expect(
      fetchImpl.mock.calls
        .slice(-2)
        .map(([, init]) => init.headers.get(proofHeader)),
    ).toEqual([null, null]);
    await endpoints.signIn(login, { headers, csrfToken: marker });
    expect(fetchImpl.mock.lastCall[1].headers.get(proofHeader)).toBe(csrfProof);
    // MSW's logger consults debugLevel through localStorage.
    expect(
      localStorage.getItem.mock.calls.filter(([key]) => key !== 'debugLevel'),
    ).toEqual([]);
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(sessionStorage.getItem).not.toHaveBeenCalled();
    expect(sessionStorage.setItem).not.toHaveBeenCalled();
    expect(cookie).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('discards a late acquisition after identity context is retired', async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const finished = Promise.withResolvers();
  let acquisitions = 0;
  const mutate = vi.fn(() => HttpResponse.json(employee));
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), async () => {
      if (++acquisitions === 1) {
        started.resolve();
        await release.promise;
        finished.resolve();
        return HttpResponse.json({ token: 'retired-proof' });
      }
      return HttpResponse.json({ token: csrfProof });
    }),
    http.post(authUrl('/login'), mutate),
  );
  const obsolete = expect(endpoints.signIn(login)).rejects.toMatchObject({
    name: 'AbortError',
  });
  await started.promise;
  endpoints.invalidateCsrf();
  await obsolete;
  await expect(endpoints.acquireCsrfToken()).resolves.toEqual({
    token: csrfProof,
  });
  release.resolve();
  await finished.promise;
  await expect(endpoints.acquireCsrfToken()).resolves.toEqual({
    token: csrfProof,
  });
  expect(acquisitions).toBe(2);
  expect(mutate).not.toHaveBeenCalled();
});

it('shares one renewal when concurrent responses reject the same old proof', async () => {
  const bothRejected = Promise.withResolvers();
  let acquisitions = 0;
  let rejections = 0;
  const attempts = [];
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), () =>
      HttpResponse.json({ token: 'proof-' + ++acquisitions }),
    ),
    http.post(authUrl('/recovery/requests'), async ({ request }) => {
      const proof = request.headers.get(proofHeader);
      attempts.push([proof, await request.json()]);
      if (proof === 'proof-1') {
        if (++rejections === 2) bothRejected.resolve();
        await bothRejected.promise;
        return csrfProblem('CSRF_REJECTED');
      }
      return HttpResponse.json({ retryAfterSeconds: 60 }, { status: 202 });
    }),
  );

  await Promise.all([
    endpoints.requestPasswordRecovery(recovery),
    endpoints.requestPasswordRecovery(recovery),
  ]);
  expect(acquisitions).toBe(2);
  expect(attempts).toEqual([
    ['proof-1', recovery],
    ['proof-1', recovery],
    ['proof-2', recovery],
    ['proof-2', recovery],
  ]);
});

it('does not retry a rejection delivered after identity rotation', async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const bootstrap = vi.fn(() => HttpResponse.json({ token: csrfProof }));
  const mutate = vi.fn(async () => {
    started.resolve();
    await release.promise;
    return csrfProblem('CSRF_REJECTED');
  });
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), bootstrap),
    http.post(authUrl('/login'), mutate),
    http.post(
      authUrl('/logout'),
      () => new HttpResponse(null, { status: 204, headers: noStore }),
    ),
  );

  const result = expect(endpoints.signIn(login)).rejects.toMatchObject({
    code: 'CSRF_REJECTED',
  });
  await started.promise;
  await endpoints.signOut();
  release.resolve();
  await result;
  expect(bootstrap).toHaveBeenCalledTimes(1);
  expect(mutate).toHaveBeenCalledTimes(1);
});

it.each([
  [
    'second rejection',
    () => csrfProblem('CSRF_REJECTED'),
    { kind: 'http', code: 'CSRF_REJECTED' },
    2,
  ],
  [
    'ordinary forbidden',
    () => csrfProblem('FORBIDDEN'),
    { kind: 'http', code: 'FORBIDDEN' },
    1,
  ],
  ['transport failure', () => HttpResponse.error(), { kind: 'transport' }, 1],
  ['ambiguous success', () => HttpResponse.json({}), { kind: 'decode' }, 1],
  [
    'ambiguous forbidden',
    () =>
      new HttpResponse('{', {
        status: 403,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
    { kind: 'http', code: undefined },
    1,
  ],
  [
    'duplicated decision',
    () =>
      new HttpResponse(
        '{"type":"about:blank","title":"Forbidden","status":403,"code":"FORBIDDEN","code":"CSRF_REJECTED"}',
        {
          status: 403,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    { kind: 'http', code: undefined },
    1,
  ],
  [
    'undeclared rejection media type',
    () =>
      HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Forbidden',
          status: 403,
          code: 'CSRF_REJECTED',
        },
        { status: 403 },
      ),
    { kind: 'http' },
    1,
  ],
])('bounds replay after %s', async (_scenario, respond, error, count) => {
  const bootstrap = vi.fn(() => HttpResponse.json({ token: csrfProof }));
  const mutate = vi.fn(respond);
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), bootstrap),
    http.post(authUrl('/login'), mutate),
  );
  await expect(endpoints.signIn(login)).rejects.toMatchObject(error);
  expect(bootstrap).toHaveBeenCalledTimes(count);
  expect(mutate).toHaveBeenCalledTimes(count);
});

it('an aborted waiter leaves the shared acquisition available to a live waiter', async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const bootstrap = vi.fn(async () => {
    started.resolve();
    await release.promise;
    return HttpResponse.json({ token: csrfProof });
  });
  const mutate = vi.fn(() => HttpResponse.json(employee, { headers: noStore }));
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), bootstrap),
    http.post(authUrl('/login'), mutate),
  );
  const controller = new globalThis.AbortController();
  const aborted = expect(
    endpoints.signIn(login, { signal: controller.signal }),
  ).rejects.toMatchObject({ name: 'AbortError' });
  const live = endpoints.signIn(login);
  await started.promise;
  controller.abort();
  await aborted;
  expect(mutate).not.toHaveBeenCalled();
  release.resolve();
  await expect(live).resolves.toEqual(employee);
  expect(bootstrap).toHaveBeenCalledTimes(1);
  expect(mutate).toHaveBeenCalledTimes(1);
});

it('does not replay when aborted after mutation dispatch', async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const bootstrap = vi.fn(() => HttpResponse.json({ token: csrfProof }));
  const mutate = vi.fn(async () => {
    started.resolve();
    await release.promise;
    return csrfProblem('CSRF_REJECTED');
  });
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), bootstrap),
    http.post(authUrl('/login'), mutate),
  );
  const controller = new globalThis.AbortController();
  const aborted = expect(
    endpoints.signIn(login, { signal: controller.signal }),
  ).rejects.toMatchObject({ name: 'AbortError' });
  await started.promise;
  controller.abort();
  release.resolve();
  await aborted;
  expect(bootstrap).toHaveBeenCalledTimes(1);
  expect(mutate).toHaveBeenCalledTimes(1);
});

it('leaves mutations unsent after failed acquisition and allows manual retry', async () => {
  let acquisitions = 0;
  const mutate = vi.fn(() => HttpResponse.json(employee, { headers: noStore }));
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), () =>
      ++acquisitions === 1
        ? HttpResponse.json({ token: '' })
        : HttpResponse.json({ token: csrfProof }),
    ),
    http.post(authUrl('/login'), mutate),
  );

  await expect(endpoints.signIn(login)).rejects.toMatchObject({
    kind: 'decode',
  });
  expect(mutate).not.toHaveBeenCalled();
  await expect(endpoints.signIn(login)).resolves.toEqual(employee);
  expect(acquisitions).toBe(2);
  expect(mutate).toHaveBeenCalledTimes(1);
});

it('executes an eligible retry at most once and never on the rejected proof', async () => {
  let acquisitions = 0;
  let executions = 0;
  const seenBeforeExecution = [];
  const mutate = vi.fn(({ request }) => {
    seenBeforeExecution.push(executions);
    if (request.headers.get(proofHeader) !== 'fresh-proof') {
      return csrfProblem('CSRF_REJECTED');
    }
    executions += 1;
    return HttpResponse.json(employee, { headers: noStore });
  });
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), () =>
      HttpResponse.json({
        token: ++acquisitions === 1 ? 'stale-proof' : 'fresh-proof',
      }),
    ),
    http.post(authUrl('/login'), mutate),
  );

  await expect(endpoints.signIn(login)).resolves.toEqual(employee);
  expect(seenBeforeExecution).toEqual([0, 0]);
  expect(executions).toBe(1);
  expect(acquisitions).toBe(2);
  expect(mutate).toHaveBeenCalledTimes(2);
});

it('does not dispatch again when proof renewal fails after a rejection', async () => {
  const bootstrap = vi.fn(() => HttpResponse.json({ token: 'proof-1' }));
  let acquisitions = 0;
  const renewingBootstrap = vi.fn(() => {
    acquisitions += 1;
    return acquisitions === 1
      ? bootstrap()
      : csrfProblem('SERVICE_UNAVAILABLE', 500);
  });
  const mutate = vi.fn(() => csrfProblem('CSRF_REJECTED'));
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), renewingBootstrap),
    http.post(authUrl('/login'), mutate),
  );

  await expect(endpoints.signIn(login)).rejects.toMatchObject({
    kind: 'http',
    status: 500,
  });
  expect(renewingBootstrap).toHaveBeenCalledTimes(2);
  expect(mutate).toHaveBeenCalledTimes(1);
});

it('does not retry an authentication server error', async () => {
  const bootstrap = vi.fn(() => HttpResponse.json({ token: csrfProof }));
  const mutate = vi.fn(() => csrfProblem('INTERNAL_ERROR', 500));
  const { endpoints } = csrfScenario(
    http.get(authUrl('/csrf'), bootstrap),
    http.post(authUrl('/login'), mutate),
  );

  await expect(endpoints.signIn(login)).rejects.toMatchObject({
    kind: 'http',
    status: 500,
    code: 'INTERNAL_ERROR',
  });
  expect(bootstrap).toHaveBeenCalledTimes(1);
  expect(mutate).toHaveBeenCalledTimes(1);
});
