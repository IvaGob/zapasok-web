import { http, HttpResponse } from 'msw';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createApiClient } from '../../src/api/client.js';
import { controlledResponse } from '../fixtures/httpHandlers.js';
import { server } from '../fixtures/mswServer.js';

const url = 'https://frontend-fixture.test/controlled-response';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('API client over HTTP', () => {
  it('decodes a successful JSON response for the matching method and path', async () => {
    const body = { result: 'fixture' };
    server.use(
      controlledResponse({ method: 'GET', url, status: 500 }),
      controlledResponse({ method: 'POST', url: url + '/other', status: 500 }),
      controlledResponse({ method: 'POST', url, status: 201, body }),
    );

    await expect(createApiClient()(url, { method: 'POST' })).resolves.toEqual(
      body,
    );
  });

  it('returns undefined for an empty response', async () => {
    server.use(controlledResponse({ method: 'GET', url, status: 204 }));

    await expect(createApiClient()(url)).resolves.toBeUndefined();
  });

  it('rejects unrecognized JSON field-error shapes without exposing raw text', async () => {
    const marker = 'synthetic-sensitive-payload';
    server.use(
      controlledResponse({
        method: 'POST',
        url,
        status: 422,
        body: { field: marker, message: marker },
      }),
    );
    const mapFieldErrors = vi.fn(({ field, message }) => ({
      [field]: message,
    }));
    const error = await createApiClient()(
      url,
      { method: 'POST' },
      { mapFieldErrors },
    ).catch((failure) => failure);

    expect(error).toMatchObject({
      kind: 'http',
      status: 422,
      fieldErrors: undefined,
      message: 'Не вдалося виконати запит. Спробуйте ще раз.',
    });
    expect(mapFieldErrors).not.toHaveBeenCalled();
    expect(
      JSON.stringify(Object.getOwnPropertyDescriptors(error)),
    ).not.toContain(marker);
  });

  it.each([
    [401, 1],
    [403, 0],
    [500, 0],
  ])(
    'preserves HTTP %i and signals unauthorized only for 401',
    async (status, signals) => {
      server.use(controlledResponse({ method: 'GET', url, status }));
      const onUnauthorized = vi.fn();

      const error = await createApiClient({ onUnauthorized })(url).catch(
        (failure) => failure,
      );
      expect(error).toMatchObject({
        kind: 'http',
        status,
      });
      expect(onUnauthorized).toHaveBeenCalledTimes(signals);
    },
  );

  it('distinguishes network failure from an HTTP error', async () => {
    const onTransportFailure = vi.fn();
    server.use(
      controlledResponse({
        method: 'GET',
        url,
        transportFailure: true,
        onTransportFailure,
      }),
    );

    await expect(createApiClient()(url)).rejects.toMatchObject({
      kind: 'transport',
      status: undefined,
    });
    expect(onTransportFailure).toHaveBeenCalledTimes(1);
  });
});

const sensitiveMarker = 'synthetic-sensitive-payload';

function respondWithProblem(
  status,
  code,
  extensions = {},
  retryAfter,
  contentType = 'application/problem+json; charset=utf-8',
) {
  const headers = { 'Content-Type': contentType };
  if (retryAfter !== undefined) headers['Retry-After'] = retryAfter;
  server.use(
    http.get(url, () =>
      HttpResponse.json(
        {
          type: 'about:blank',
          title: sensitiveMarker,
          detail: sensitiveMarker,
          status,
          code,
          ...extensions,
        },
        { status, headers },
      ),
    ),
  );
}

describe('authentication errors over HTTP', () => {
  it.each([
    [401, 'INVALID_CREDENTIALS', {}, { code: 'INVALID_CREDENTIALS' }],
    [
      422,
      'VALIDATION_FAILED',
      { fieldErrors: { username: ['REQUIRED'] } },
      {
        code: 'VALIDATION_FAILED',
        fieldErrors: { username: ['Заповніть це поле.'] },
      },
    ],
    [
      429,
      'RATE_LIMITED',
      { retry: { retryAfterSeconds: 120 } },
      {
        code: 'RATE_LIMITED',
        retryAfterSeconds: 120,
        retryInconsistent: false,
      },
    ],
  ])(
    'maps HTTP %i when JSON revivers receive only two arguments',
    async (status, code, extensions, expected) => {
      respondWithProblem(status, code, {
        type: 'https://[::1]/problem',
        ...extensions,
      });
      const parse = JSON.parse;
      const legacyParse = vi
        .spyOn(JSON, 'parse')
        .mockImplementation((body, reviver) =>
          parse(
            body,
            typeof reviver === 'function'
              ? function (key, value) {
                  return reviver.call(this, key, value);
                }
              : undefined,
          ),
        );
      try {
        await expect(
          createApiClient()(url, {}, { recoveryRequest: true }),
        ).rejects.toMatchObject({ kind: 'http', status, ...expected });
      } finally {
        legacyParse.mockRestore();
      }
    },
  );

  it('keeps an ambiguous mutation failure private and sends the mutation once', async () => {
    const handle = vi.fn(() =>
      HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Service Unavailable',
          status: 503,
          code: 'SERVICE_UNAVAILABLE',
          detail: sensitiveMarker,
        },
        {
          status: 503,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    );
    server.use(http.post(url, handle));
    const errorLog = vi.spyOn(globalThis.console, 'error');
    const warningLog = vi.spyOn(globalThis.console, 'warn');
    try {
      const error = await createApiClient()(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: sensitiveMarker }),
      }).catch((failure) => failure);

      expect(error).toMatchObject({
        kind: 'http',
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Сервіс тимчасово недоступний. Спробуйте пізніше.',
      });
      expect(
        JSON.stringify(Object.getOwnPropertyDescriptors(error)),
      ).not.toContain(sensitiveMarker);
      expect(errorLog).not.toHaveBeenCalled();
      expect(warningLog).not.toHaveBeenCalled();
      expect(handle).toHaveBeenCalledTimes(1);
    } finally {
      errorLog.mockRestore();
      warningLog.mockRestore();
    }
  });

  it('falls back to local field messages when a field mapper fails', async () => {
    respondWithProblem(422, 'VALIDATION_FAILED', {
      fieldErrors: { username: ['REQUIRED'] },
    });
    const mapFieldErrors = async () => {
      throw new globalThis.DOMException(sensitiveMarker, 'AbortError');
    };
    const result = createApiClient()(url, {}, { mapFieldErrors });

    await expect(result).rejects.toMatchObject({
      name: 'ApiError',
      kind: 'http',
      status: 422,
      fieldErrors: { username: ['Заповніть це поле.'] },
    });
    await expect(result).rejects.not.toHaveProperty('cause');
  });

  it.each([
    ['Вкажіть ім’я користувача.', 'Вкажіть ім’я користувача.'],
    [undefined, 'Заповніть це поле.'],
  ])(
    'preserves the caller field mapper for Problem Details with result %s',
    async (message, expected) => {
      const fieldErrors = { username: ['REQUIRED'] };
      respondWithProblem(422, 'VALIDATION_FAILED', { fieldErrors });
      const mapFieldErrors = vi.fn(async (body) =>
        body.fieldErrors.username.includes('REQUIRED') && message
          ? { username: [message] }
          : undefined,
      );

      await expect(
        createApiClient()(url, {}, { mapFieldErrors }),
      ).rejects.toMatchObject({
        kind: 'http',
        status: 422,
        code: 'VALIDATION_FAILED',
        fieldErrors: { username: [expected] },
      });
      expect(mapFieldErrors).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ fieldErrors }),
      );
    },
  );

  it('only passes approved field codes to the Problem Details mapper', async () => {
    const fieldErrors = { username: ['REQUIRED'] };
    respondWithProblem(422, 'VALIDATION_FAILED', {
      type: `/${sensitiveMarker}`,
      fieldErrors: { ...fieldErrors, [sensitiveMarker]: ['REQUIRED'] },
      instance: `/${sensitiveMarker}`,
      extension: sensitiveMarker,
    });
    const mapFieldErrors = vi.fn((body) => ({
      username: [body.detail ?? 'Вкажіть ім’я користувача.'],
    }));
    const result = createApiClient()(url, {}, { mapFieldErrors });

    await expect(result).rejects.toMatchObject({
      fieldErrors: { username: ['Вкажіть ім’я користувача.'] },
    });
    await expect(result).rejects.not.toHaveProperty('cause');
    expect(mapFieldErrors).toHaveBeenCalledExactlyOnceWith({ fieldErrors });
  });

  describe.each(['application/json', 'application/problem+json'])(
    'sanitized error mapping for %s',
    (contentType) => {
      it.each([true, false])(
        'uses only safe codes (custom mapper: %s)',
        async (custom) => {
          const fieldErrors = { username: ['REQUIRED'] };
          respondWithProblem(
            422,
            'VALIDATION_FAILED',
            {
              fieldErrors: { ...fieldErrors, [sensitiveMarker]: ['REQUIRED'] },
              extension: sensitiveMarker,
            },
            undefined,
            contentType,
          );
          const mapFieldErrors = vi.fn((body) => {
            if (!custom) return undefined;
            return {
              username: [body.detail ?? 'Вкажіть ім’я користувача.'],
            };
          });
          const error = await createApiClient()(
            url,
            {},
            { mapFieldErrors },
          ).catch((failure) => failure);
          expect(mapFieldErrors).toHaveBeenCalledExactlyOnceWith({
            fieldErrors,
          });
          expect(error.fieldErrors).toEqual({
            username: [
              custom ? 'Вкажіть ім’я користувача.' : 'Заповніть це поле.',
            ],
          });
          expect(
            JSON.stringify(Object.getOwnPropertyDescriptors(error)),
          ).not.toContain(sensitiveMarker);
        },
      );

      it('does not call the mapper with unrecognized field codes', async () => {
        respondWithProblem(
          422,
          'VALIDATION_FAILED',
          { fieldErrors: { username: [sensitiveMarker] } },
          undefined,
          contentType,
        );
        const mapFieldErrors = vi.fn((body) => body.fieldErrors);
        await expect(
          createApiClient()(url, {}, { mapFieldErrors }),
        ).rejects.toMatchObject({
          kind: 'http',
          status: 422,
          code: undefined,
          fieldErrors: undefined,
        });
        expect(mapFieldErrors).not.toHaveBeenCalled();
      });

      it.each([
        [{ retryAfterSeconds: 240 }, '120', 240, true],
        [
          { retryAfterSeconds: 240, extension: sensitiveMarker },
          '120',
          120,
          false,
        ],
        [null, undefined, 60, false],
      ])(
        'validates retry metadata independently: %j',
        async (retry, header, expected, inconsistent) => {
          respondWithProblem(
            429,
            'RATE_LIMITED',
            { retry },
            header,
            contentType,
          );
          await expect(
            createApiClient()(url, {}, { recoveryRequest: true }),
          ).rejects.toMatchObject({
            kind: 'http',
            status: 429,
            retryAfterSeconds: expected,
            retryInconsistent: inconsistent,
          });
        },
      );
    },
  );

  it('sends credentialed requests through Fetch', async () => {
    server.use(
      controlledResponse({
        method: 'GET',
        url,
        status: 200,
        body: { ok: true },
      }),
    );
    // MSW reconstructs the handler request, losing its original credentials mode.
    const fetchImpl = vi.fn((target, options) =>
      globalThis.fetch(target, options),
    );
    await expect(
      createApiClient({ fetchImpl })(url, { credentials: 'omit' }),
    ).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('scopes concurrent unauthorized responses and preserves the legacy callback', async () => {
    respondWithProblem(401, 'SESSION_REQUIRED');
    const onUnauthorized = vi.fn();
    const request = createApiClient({ onUnauthorized });
    const context = { generation: 3 };
    const results = await Promise.allSettled([
      request(url, {}, { unauthorizedContext: null }),
      request(url, {}, { unauthorizedContext: context }),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({
        status: 'rejected',
        reason: { kind: 'http', status: 401, code: 'SESSION_REQUIRED' },
      });
    }
    expect(onUnauthorized.mock.calls).toEqual([[context]]);
    await expect(request(url)).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized.mock.calls).toEqual([[context], []]);
  });

  it.each([
    [400, 'BAD_REQUEST'],
    [401, 'INVALID_CREDENTIALS'],
    [401, 'SESSION_REQUIRED'],
    [403, 'CSRF_REJECTED'],
    [403, 'FORBIDDEN'],
    [410, 'RECOVERY_LINK_UNUSABLE'],
    [413, 'REQUEST_TOO_LARGE'],
    [415, 'UNSUPPORTED_MEDIA_TYPE'],
    [429, 'RATE_LIMITED'],
    [500, 'INTERNAL_ERROR'],
    [503, 'SERVICE_UNAVAILABLE'],
  ])(
    'maps %i %s to local feedback without retaining server text',
    async (status, code) => {
      const extensions =
        status === 429 ? { retry: { retryAfterSeconds: 120 } } : {};
      respondWithProblem(status, code, extensions);
      const onUnauthorized = vi.fn();

      const error = await createApiClient({ onUnauthorized })(url).catch(
        (failure) => failure,
      );
      expect(error).toMatchObject({
        kind: 'http',
        status,
        code,
        message: expect.stringMatching(/[А-Яа-яІіЇїЄє]/u),
      });
      expect(error).not.toHaveProperty('cause');
      expect(error.message).not.toContain(sensitiveMarker);
      if (status === 403) expect(onUnauthorized).not.toHaveBeenCalled();
    },
  );

  it('allows only recognized fields and validation codes and discards raw details', async () => {
    respondWithProblem(422, 'VALIDATION_FAILED', {
      fieldErrors: {
        username: ['REQUIRED'],
        email: ['INVALID_FORMAT'],
        password: [
          'TOO_SHORT',
          'TOO_LONG',
          'ALL_DECIMAL_DIGITS',
          'ALL_WHITESPACE',
          'INVALID_UNICODE',
        ],
        passwordConfirmation: ['MISMATCH'],
        [sensitiveMarker]: ['REQUIRED'],
      },
      token: sensitiveMarker,
    });

    const error = await createApiClient()(url).catch((failure) => failure);
    expect(error).toMatchObject({
      status: 422,
      code: 'VALIDATION_FAILED',
      fieldErrors: {
        username: ['Заповніть це поле.'],
        email: ['Перевірте формат введених даних.'],
        password: [
          'Значення закоротке.',
          'Значення задовге.',
          'Пароль не може складатися лише з цифр.',
          'Пароль не може складатися лише з пробільних символів.',
          'Введіть коректні символи.',
        ],
        passwordConfirmation: ['Паролі не збігаються.'],
      },
    });
    expect(Object.keys(error.fieldErrors)).toHaveLength(4);
    expect(
      JSON.stringify(Object.getOwnPropertyDescriptors(error)),
    ).not.toContain(sensitiveMarker);
  });

  it.each([
    [400, sensitiveMarker, {}],
    [400, 'RECOVERY_LINK_UNUSABLE', {}],
    [410, 'RECOVERY_LINK_UNUSABLE', { status: 400 }],
    [410, 'RECOVERY_LINK_UNUSABLE', { type: 'not a URI' }],
    [410, 'RECOVERY_LINK_UNUSABLE', { type: '/problems/bad%escape' }],
    [410, 'RECOVERY_LINK_UNUSABLE', { type: 'https://[broken]/problem' }],
    [403, 'CSRF_REJECTED', { retry: { retryAfterSeconds: 0 } }],
    [403, 'CSRF_REJECTED', { retry: null }],
    [403, 'CSRF_REJECTED', { retry: {} }],
    [
      403,
      'CSRF_REJECTED',
      { retry: { retryAfterSeconds: 120, token: sensitiveMarker } },
    ],
    [
      422,
      'VALIDATION_FAILED',
      { fieldErrors: { password: ['TOO_SHORT', 'TOO_SHORT'] } },
    ],
    [
      422,
      'VALIDATION_FAILED',
      { fieldErrors: { password: ['TOO_SHORT', sensitiveMarker] } },
    ],
    [400, 'BAD_REQUEST', { title: null }],
    [410, 'RECOVERY_LINK_UNUSABLE', { detail: { value: sensitiveMarker } }],
    [422, 'VALIDATION_FAILED', { fieldErrors: { password: sensitiveMarker } }],
    [
      422,
      'VALIDATION_FAILED',
      { fieldErrors: { password: ['TOO_SHORT'], email: sensitiveMarker } },
    ],
    [
      422,
      'VALIDATION_FAILED',
      { fieldErrors: { password: ['TOO_SHORT'], email: [] } },
    ],
    [
      422,
      'VALIDATION_FAILED',
      { fieldErrors: { password: ['TOO_SHORT', { value: sensitiveMarker }] } },
    ],
  ])(
    'falls back for an unrecognized or malformed %i problem',
    async (status, code, extensions) => {
      respondWithProblem(status, code, extensions);
      await expect(createApiClient()(url)).rejects.toMatchObject({
        kind: 'http',
        status,
        code: undefined,
        fieldErrors: undefined,
        message: 'Не вдалося виконати запит. Спробуйте ще раз.',
      });
    },
  );

  it.each([
    'urn:zapasok:recovery-link-unusable',
    '../problems/recovery-link-unusable#expired',
    '//api.example.test/problems/recovery-link-unusable',
  ])('recognizes a valid Problem Details type reference %s', async (type) => {
    respondWithProblem(410, 'RECOVERY_LINK_UNUSABLE', { type });

    await expect(createApiClient()(url)).rejects.toMatchObject({
      status: 410,
      code: 'RECOVERY_LINK_UNUSABLE',
    });
  });

  it.each([
    ['120', true],
    [undefined, false],
  ])(
    'honors valid retry body timing in an incomplete problem with header %s',
    async (header, inconsistent) => {
      respondWithProblem(
        429,
        'RATE_LIMITED',
        { title: undefined, retry: { retryAfterSeconds: 240 } },
        header,
      );

      await expect(createApiClient()(url)).rejects.toMatchObject({
        kind: 'http',
        status: 429,
        code: undefined,
        retryAfterSeconds: 240,
        retryInconsistent: inconsistent,
      });
    },
  );

  it.each([
    ['120', 120],
    [undefined, 60],
  ])(
    'ignores malformed retry objects with header %s',
    async (header, expected) => {
      respondWithProblem(
        429,
        'RATE_LIMITED',
        { retry: { retryAfterSeconds: 240, extension: sensitiveMarker } },
        header,
      );

      await expect(
        createApiClient()(url, {}, { recoveryRequest: true }),
      ).rejects.toMatchObject({
        kind: 'http',
        status: 429,
        code: undefined,
        retryAfterSeconds: expected,
        retryInconsistent: false,
      });
    },
  );

  it.each([
    ['120', 120, false, 120, false],
    ['120', 240, false, 240, true],
    ['240', 120, false, 240, true],
    [undefined, 120, false, 120, false],
    ['120', undefined, false, 120, false],
    ['Wed, 21 Oct 2015 07:28:00 GMT', 120, false, 120, false],
    ['120', '240', false, 120, false],
    ['9007199254740992', 120, false, 120, false],
    ['120', 9007199254740992, false, 120, false],
    [
      '9007199254740991',
      9007199254740991,
      false,
      Number.MAX_SAFE_INTEGER,
      false,
    ],
    ['0', -1, true, 60, false],
    ['1e2', 1.5, true, 60, false],
    ['120, 240', null, true, 60, false],
    [undefined, undefined, false, undefined, false],
    [undefined, undefined, true, 60, false],
  ])(
    'maps 429 retry header %s and body %s (recovery %s)',
    async (header, seconds, recoveryRequest, expected, inconsistent) => {
      respondWithProblem(
        429,
        'RATE_LIMITED',
        { retry: { retryAfterSeconds: seconds } },
        header,
      );
      await expect(
        createApiClient()(url, {}, { recoveryRequest }),
      ).rejects.toMatchObject({
        kind: 'http',
        status: 429,
        code:
          Number.isSafeInteger(seconds) && seconds > 0
            ? 'RATE_LIMITED'
            : undefined,
        retryAfterSeconds: expected,
        retryInconsistent: inconsistent,
      });
    },
  );

  it.each([
    ['9007199254740990.5', '120', 120, undefined],
    ['9007199254740990.5', undefined, 60, undefined],
    ['1.20000000000000001e2', undefined, 60, undefined],
    ['1.20e2', undefined, 120, 'RATE_LIMITED'],
    ['9007199254740991.0', undefined, Number.MAX_SAFE_INTEGER, 'RATE_LIMITED'],
  ])(
    'validates exact retry seconds from raw JSON %s with header %s',
    async (seconds, header, expected, code) => {
      const headers = { 'Content-Type': 'application/problem+json' };
      if (header !== undefined) headers['Retry-After'] = header;
      server.use(
        http.get(
          url,
          () =>
            new HttpResponse(
              String.raw`{"type":"about:blank","title":"Rate limited","detail":"\"retryAfterSeconds\": 9007199254740990.5,","st\u0061tus":429,"code":"RATE_LIMITED","retry":{"retryAfterSecon\u0064s":${seconds}}}`,
              { status: 429, headers },
            ),
        ),
      );

      await expect(
        createApiClient()(url, {}, { recoveryRequest: true }),
      ).rejects.toMatchObject({
        kind: 'http',
        status: 429,
        code,
        retryAfterSeconds: expected,
        retryInconsistent: false,
      });
    },
  );

  it.each([200, 429, 503])(
    'classifies malformed response text at HTTP %s without exposing it',
    async (status) => {
      server.use(
        http.get(
          url,
          () =>
            new HttpResponse('[' + sensitiveMarker, {
              status,
              headers: {
                'Content-Type': 'application/problem+json',
                'Retry-After': '90',
              },
            }),
        ),
      );
      const error = await createApiClient()(url).catch((failure) => failure);
      expect(error).toMatchObject({
        status,
        kind: status === 200 ? 'decode' : 'http',
        code: undefined,
        retryAfterSeconds: status === 429 ? 90 : undefined,
      });
      expect(
        Object.values(Object.getOwnPropertyDescriptors(error))
          .map(({ value }) => String(value))
          .join(' '),
      ).not.toContain(sensitiveMarker);
    },
  );

  it('preserves cancellation during a pending HTTP request', async () => {
    const controller = new globalThis.AbortController();
    let reachedHandler;
    const started = new Promise((resolve) => {
      reachedHandler = resolve;
    });
    server.use(
      http.get(url, async ({ request }) => {
        const aborted = new Promise((resolve) =>
          request.signal.addEventListener('abort', resolve, { once: true }),
        );
        reachedHandler();
        await aborted;
        return new HttpResponse(null, { status: 401 });
      }),
    );
    const onUnauthorized = vi.fn();
    const pending = createApiClient({ onUnauthorized })(url, {
      signal: controller.signal,
    });
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await started;
    controller.abort();
    await rejected;
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
  it.each([
    ['POST', '/api/receipts'],
    ['POST', '/api/shift-close'],
    ['POST', '/api/products'],
    ['POST', '/api/suppliers'],
    ['PUT', '/api/products/7'],
    ['DELETE', '/api/products/7'],
    ['PUT', '/api/suppliers/7'],
    ['DELETE', '/api/suppliers/7'],
  ])(
    'never retries a protected %s write rejected with CSRF_REJECTED on %s',
    async (method, path) => {
      const protectedOrigin = 'https://frontend-fixture.test';
      const bootstrap = vi.fn(() =>
        HttpResponse.json({ token: 'protected-proof' }),
      );
      const mutate = vi.fn(
        () =>
          new HttpResponse(
            JSON.stringify({
              type: 'about:blank',
              title: 'Request rejected',
              status: 403,
              code: 'CSRF_REJECTED',
            }),
            {
              status: 403,
              headers: { 'Content-Type': 'application/problem+json' },
            },
          ),
      );
      server.use(
        http.get(`${protectedOrigin}/api/auth/csrf`, bootstrap),
        http[method.toLowerCase()](`${protectedOrigin}${path}`, mutate),
      );
      const fetchImpl = vi.fn((target, options) =>
        globalThis.fetch(new globalThis.URL(target, protectedOrigin), options),
      );
      const request = createApiClient({ fetchImpl });

      await expect(
        request(path, { method }, { protectedWrite: true }),
      ).rejects.toMatchObject({
        kind: 'http',
        status: 403,
        code: 'CSRF_REJECTED',
      });
      expect(bootstrap).toHaveBeenCalledTimes(1);
      expect(mutate).toHaveBeenCalledTimes(1);
    },
  );

  it('does not dispatch a protected write when proof acquisition fails', async () => {
    const protectedOrigin = 'https://frontend-fixture.test';
    const bootstrap = vi.fn(
      () =>
        new HttpResponse(
          JSON.stringify({
            type: 'about:blank',
            title: 'Request rejected',
            status: 500,
            code: 'INTERNAL_ERROR',
          }),
          {
            status: 500,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        ),
    );
    const mutate = vi.fn(() => HttpResponse.json({ ok: true }));
    server.use(
      http.get(`${protectedOrigin}/api/auth/csrf`, bootstrap),
      http.post(`${protectedOrigin}/api/receipts`, mutate),
    );
    const fetchImpl = vi.fn((target, options) =>
      globalThis.fetch(new globalThis.URL(target, protectedOrigin), options),
    );
    const request = createApiClient({ fetchImpl });

    const error = await request(
      '/api/receipts',
      { method: 'POST' },
      { protectedWrite: true },
    ).catch((failure) => failure);
    expect(error).toMatchObject({
      kind: 'http',
      status: 500,
      beforeDispatch: true,
    });
    expect(bootstrap).toHaveBeenCalledTimes(1);
    expect(mutate).not.toHaveBeenCalled();
  });
});
