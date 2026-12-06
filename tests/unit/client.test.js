// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from '../../src/api/client.js';

const url = 'https://fixture.invalid/example';

describe('HTTP client', () => {
  it('forwards the target and Fetch options with credentials and preserved headers', async () => {
    const data = { example: true };
    const fetchImpl = vi.fn().mockResolvedValue(globalThis.Response.json(data));
    const request = createApiClient({ fetchImpl });
    const signal = new globalThis.AbortController().signal;
    const headers = new globalThis.Headers({
      'Content-Type': 'application/json',
      'x-XsRf-ToKeN': 'caller-value',
    });
    const body = JSON.stringify(data);

    await expect(
      request(url, {
        method: 'POST',
        body,
        headers,
        credentials: 'omit',
        signal,
      }),
    ).resolves.toEqual(data);

    expect(fetchImpl).toHaveBeenCalledWith(
      url,
      expect.objectContaining({
        method: 'POST',
        body,
        credentials: 'include',
        signal,
      }),
    );
    const sentHeaders = fetchImpl.mock.calls[0][1].headers;
    expect(sentHeaders.get('Content-Type')).toBe('application/json');
    expect(sentHeaders.has('X-XSRF-TOKEN')).toBe(false);
    expect(sentHeaders).not.toBe(headers);
  });

  it.each([
    ['matching with a token', 'POST', 'fixture-token', 'fixture-token', true],
    ['nonmatching', 'GET', 'fixture-token', null, false],
    ['matching without a token', 'POST', undefined, null, true],
  ])(
    'owns the CSRF header for a %s request',
    async (_case, method, token, expected, applicable) => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(new globalThis.Response(null, { status: 204 }));
      const getCsrfToken = vi.fn(() => token);
      const request = createApiClient({
        fetchImpl,
        requiresCsrf: (target, options) =>
          target === url && options.method === 'POST',
        getCsrfToken,
      });
      const headers = [
        ['x-XsRf-ToKeN', 'caller-value'],
        ['Accept', 'application/json'],
      ];

      await request(url, { method, headers });

      const sentHeaders = fetchImpl.mock.calls[0][1].headers;
      expect(sentHeaders.get('X-XSRF-TOKEN')).toBe(expected);
      expect(sentHeaders.get('Accept')).toBe('application/json');
      expect(headers[0]).toEqual(['x-XsRf-ToKeN', 'caller-value']);
      expect(getCsrfToken).toHaveBeenCalledTimes(applicable ? 1 : 0);
    },
  );

  it.each([200, 204, 205])(
    'returns undefined for an empty %s response',
    async (status) => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(
          new globalThis.Response(status === 200 ? '' : null, { status }),
        );
      const decode = vi.fn();

      await expect(
        createApiClient({ fetchImpl })(url, {}, { decode }),
      ).resolves.toBeUndefined();
      expect(decode).not.toHaveBeenCalled();
    },
  );

  it('uses a caller-supplied decoder for successful data', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new globalThis.Response('42'));
    const decode = vi.fn((body) => Number(body) + 1);

    await expect(
      createApiClient({ fetchImpl })(url, {}, { decode }),
    ).resolves.toBe(43);
    expect(decode).toHaveBeenCalledWith('42');
  });

  it.each([401, 403, 500])(
    'retains HTTP status %s even with a non-JSON body',
    async (status) => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(
          new globalThis.Response('fixture error', { status }),
        );

      await expect(
        createApiClient({ fetchImpl })(url, {}, { mapFieldErrors: vi.fn() }),
      ).rejects.toMatchObject({ kind: 'http', status });
    },
  );

  it('exposes caller-mapped local messages for validated JSON field codes', async () => {
    const body = {
      type: 'about:blank',
      title: 'Unprocessable Content',
      status: 422,
      code: 'VALIDATION_FAILED',
      fieldErrors: { username: ['REQUIRED'] },
      detail: 'synthetic-sensitive-payload',
    };
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(globalThis.Response.json(body, { status: 422 }));
    const mapFieldErrors = vi.fn(({ fieldErrors }) =>
      fieldErrors.username.includes('REQUIRED')
        ? { username: ['Вкажіть ім’я користувача.'] }
        : undefined,
    );

    await expect(
      createApiClient({ fetchImpl })(url, {}, { mapFieldErrors }),
    ).rejects.toMatchObject({
      kind: 'http',
      status: 422,
      fieldErrors: { username: ['Вкажіть ім’я користувача.'] },
    });
    expect(mapFieldErrors).toHaveBeenCalledExactlyOnceWith({
      fieldErrors: body.fieldErrors,
    });
  });

  it('distinguishes a transport failure from an HTTP response', async () => {
    const cause = new TypeError('fixture network failure');
    const fetchImpl = vi.fn().mockRejectedValue(cause);
    const result = createApiClient({ fetchImpl })(url);

    await expect(result).rejects.toBeInstanceOf(ApiError);
    await expect(result).rejects.toMatchObject({
      kind: 'transport',
      status: undefined,
    });
    await expect(result).rejects.not.toHaveProperty('cause');
  });

  it('preserves response status on a decoding failure', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new globalThis.Response('{', { status: 201 }));

    const result = createApiClient({ fetchImpl })(url);
    await expect(result).rejects.toMatchObject({
      kind: 'decode',
      status: 201,
    });
    await expect(result).rejects.not.toHaveProperty('cause');
  });

  it('preserves an abort error from Fetch', async () => {
    const cause = new globalThis.DOMException('fixture abort', 'AbortError');
    const fetchImpl = vi.fn().mockRejectedValue(cause);

    await expect(createApiClient({ fetchImpl })(url)).rejects.toBe(cause);
  });

  it('keeps decoder exceptions private even when named AbortError', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(globalThis.Response.json({}));
    const decode = () => {
      throw new globalThis.DOMException(
        'synthetic-sensitive-payload',
        'AbortError',
      );
    };

    await expect(
      createApiClient({ fetchImpl })(url, {}, { decode }),
    ).rejects.toMatchObject({ name: 'ApiError', kind: 'decode', status: 200 });
  });

  it('preserves a custom abort reason during body consumption', async () => {
    const controller = new globalThis.AbortController();
    const reason = new Error('fixture abort');
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      async text() {
        controller.abort(reason);
        controller.signal.throwIfAborted();
      },
    });

    await expect(
      createApiClient({ fetchImpl })(url, { signal: controller.signal }),
    ).rejects.toBe(reason);
  });

  it('stops before reading error details if the unauthorized callback cancels', async () => {
    const controller = new globalThis.AbortController();
    const reason = new globalThis.DOMException('fixture abort', 'AbortError');
    const response = globalThis.Response.json({}, { status: 401 });
    const readBody = vi.spyOn(response, 'text');
    const fetchImpl = vi.fn().mockResolvedValue(response);
    const request = createApiClient({
      fetchImpl,
      onUnauthorized: () => controller.abort(reason),
    });

    await expect(request(url, { signal: controller.signal })).rejects.toBe(
      reason,
    );
    expect(readBody).not.toHaveBeenCalled();
  });

  it.each([{}, { signal: undefined }])(
    'preserves cancellation during body consumption with a Request input and options %j',
    async (options) => {
      const controller = new globalThis.AbortController();
      const request = new globalThis.Request(url, {
        signal: controller.signal,
      });
      const reason = new globalThis.DOMException('fixture abort', 'AbortError');
      const fetchImpl = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        async text() {
          controller.abort(reason);
          request.signal.throwIfAborted();
        },
      });

      await expect(
        createApiClient({ fetchImpl })(request, options),
      ).rejects.toBe(reason);
    },
  );

  it.each([null, new globalThis.AbortController().signal])(
    'lets an explicit options signal (%s) override the Request signal',
    async (signal) => {
      const controller = new globalThis.AbortController();
      const request = new globalThis.Request(url, {
        signal: controller.signal,
      });
      const fetchImpl = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        async text() {
          controller.abort();
          return '{"ok":true}';
        },
      });

      await expect(
        createApiClient({ fetchImpl })(request, { signal }),
      ).resolves.toEqual({ ok: true });
    },
  );
});
