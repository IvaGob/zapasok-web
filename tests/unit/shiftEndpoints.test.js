// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../../src/api/client.js';
import { createShiftEndpoints } from '../../src/api/shiftEndpoints.js';

const draft = {
  items: [
    { productId: 14, usedQuantity: 1.5, spoiledQuantity: 0.5 },
    { productId: 15, usedQuantity: 2, spoiledQuantity: 0 },
    { productId: 16, usedQuantity: 0, spoiledQuantity: 0 },
  ],
};

const confirmation = {
  closedAt: '2026-12-12T18:30:00Z',
  performedBy: 'operator1',
  processedItemsCount: 3,
  spoiledItemsCount: 1,
};

function jsonResponse(
  body,
  { status = 200, contentType = 'application/json', raw = false } = {},
) {
  const headers = {};
  if (contentType !== null) headers['Content-Type'] = contentType;
  return new globalThis.Response(raw ? body : JSON.stringify(body), {
    status,
    headers,
  });
}

function problemResponse(status, code, extra = {}) {
  return jsonResponse(
    {
      type: 'about:blank',
      title: code,
      status,
      code,
      ...extra,
    },
    { status, contentType: 'application/problem+json' },
  );
}

async function captureError(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected promise to reject');
}

function setup({ shiftResponder, csrfResponder, clientOptions = {} } = {}) {
  const calls = [];
  let proofCount = 0;
  const fetchImpl = vi.fn(async (url, options = {}) => {
    const target = url instanceof globalThis.Request ? url.url : String(url);
    calls.push({ url: target, options });
    if (target.endsWith('/api/auth/csrf')) {
      if (csrfResponder) return csrfResponder(calls.length);
      proofCount += 1;
      return jsonResponse({ token: `proof-${proofCount}` });
    }
    if (shiftResponder) return shiftResponder(calls.length);
    return jsonResponse(confirmation, { status: 200 });
  });
  const onUnauthorized = vi.fn();
  const request = createApiClient({
    fetchImpl,
    onUnauthorized,
    ...clientOptions,
  });
  const endpoints = createShiftEndpoints(request);
  const shiftPosts = () =>
    calls.filter(
      (c) =>
        c.url.endsWith('/api/shift-close') &&
        c.options.method?.toUpperCase() === 'POST',
    );
  const proofGets = () => calls.filter((c) => c.url.endsWith('/api/auth/csrf'));
  return {
    calls,
    request,
    endpoints,
    onUnauthorized,
    shiftPosts,
    proofGets,
    fetchImpl,
  };
}

describe('shift endpoints protected write', () => {
  it('acquires proof, sends headers/body and returns matching 200 confirmation', async () => {
    const { calls, endpoints, shiftPosts, proofGets } = setup();

    const result = await endpoints.closeShift(draft);

    expect(result).toEqual(confirmation);
    expect(proofGets()).toHaveLength(1);
    expect(shiftPosts()).toHaveLength(1);
    expect(calls[0].url).toContain('/api/auth/csrf');
    expect(
      new globalThis.Headers(calls[0].options.headers).get('X-XSRF-TOKEN'),
    ).toBeNull();
    const post = calls[1];
    expect(post.url).toContain('/api/shift-close');
    expect(post.options.method).toBe('POST');
    expect(post.options.credentials).toBe('include');
    expect(post.options.redirect).toBe('error');
    const headers = new globalThis.Headers(post.options.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-XSRF-TOKEN')).toBe('proof-1');
    expect(JSON.parse(post.options.body)).toEqual(draft);
  });

  it('does not dispatch POST when proof transport fails', async () => {
    const { endpoints, shiftPosts } = setup({
      csrfResponder: () => Promise.reject(new TypeError('down')),
    });
    const error = await captureError(endpoints.closeShift(draft));
    expect(error.kind).toBe('transport');
    expect(error.beforeDispatch).toBe(true);
    expect(shiftPosts()).toHaveLength(0);
  });

  it('does not dispatch POST when proof payload is malformed', async () => {
    const { endpoints, shiftPosts } = setup({
      csrfResponder: () => jsonResponse({}),
    });
    const error = await captureError(endpoints.closeShift(draft));
    expect(error.kind).toBe('decode');
    expect(error.beforeDispatch).toBe(true);
    expect(shiftPosts()).toHaveLength(0);
  });

  it('does not dispatch POST when proof endpoint returns an error', async () => {
    const { endpoints, shiftPosts } = setup({
      csrfResponder: () => problemResponse(500, 'INTERNAL_ERROR'),
    });
    const error = await captureError(endpoints.closeShift(draft));
    expect(error.status).toBe(500);
    expect(error.beforeDispatch).toBe(true);
    expect(shiftPosts()).toHaveLength(0);
  });

  it.each([
    [
      'missing field',
      {
        closedAt: confirmation.closedAt,
        performedBy: 'operator1',
        processedItemsCount: 3,
      },
    ],
    ['extra field', { ...confirmation, extra: 1 }],
    [
      'restricted recommendedOrderQuantity',
      { ...confirmation, recommendedOrderQuantity: 2 },
    ],
    ['restricted purchaseBanner', { ...confirmation, purchaseBanner: {} }],
    [
      'fractional processedItemsCount',
      { ...confirmation, processedItemsCount: 2.5 },
    ],
    [
      'string processedItemsCount',
      { ...confirmation, processedItemsCount: '3' },
    ],
    [
      'negative processedItemsCount',
      { ...confirmation, processedItemsCount: -1 },
    ],
    [
      'fractional spoiledItemsCount',
      { ...confirmation, spoiledItemsCount: 0.5 },
    ],
    ['string spoiledItemsCount', { ...confirmation, spoiledItemsCount: '1' }],
    ['negative spoiledItemsCount', { ...confirmation, spoiledItemsCount: -1 }],
    [
      'processedItemsCount mismatch',
      { ...confirmation, processedItemsCount: 2 },
    ],
    ['spoiledItemsCount mismatch', { ...confirmation, spoiledItemsCount: 2 }],
    [
      'spoiledItemsCount zero mismatch',
      { ...confirmation, spoiledItemsCount: 0 },
    ],
    ['empty performedBy', { ...confirmation, performedBy: '' }],
    ['non-string performedBy', { ...confirmation, performedBy: 42 }],
    ['date-only closedAt', { ...confirmation, closedAt: '2026-12-12' }],
    [
      'closedAt without timezone',
      { ...confirmation, closedAt: '2026-12-12T18:30:00' },
    ],
    [
      'invalid calendar date',
      { ...confirmation, closedAt: '2026-02-30T18:30:00Z' },
    ],
  ])(
    'rejects malformed confirmation: %s without retry',
    async (_label, body) => {
      const { endpoints, shiftPosts } = setup({
        shiftResponder: () => jsonResponse(body, { status: 200 }),
      });
      const error = await captureError(endpoints.closeShift(draft));
      expect(error.kind).toBe('decode');
      expect(error.status).toBe(200);
      expect(shiftPosts()).toHaveLength(1);
    },
  );

  it('treats dispatched POST 500 as uncertain without retry', async () => {
    const { endpoints, shiftPosts } = setup({
      shiftResponder: () => problemResponse(500, 'INTERNAL_ERROR'),
    });
    const error = await captureError(endpoints.closeShift(draft));
    expect(error.status).toBe(500);
    expect(error.code).toBe('INTERNAL_ERROR');
    expect(error.beforeDispatch).toBeFalsy();
    expect(shiftPosts()).toHaveLength(1);
  });

  it('rejects non-200 success, non-JSON media type and malformed JSON as decode errors', async () => {
    const s201 = setup({
      shiftResponder: () => jsonResponse(confirmation, { status: 201 }),
    });
    const e201 = await captureError(s201.endpoints.closeShift(draft));
    expect(e201.kind).toBe('decode');
    expect(e201.status).toBe(201);
    expect(s201.shiftPosts()).toHaveLength(1);

    const sText = setup({
      shiftResponder: () =>
        jsonResponse(JSON.stringify(confirmation), {
          status: 200,
          contentType: 'text/plain',
          raw: true,
        }),
    });
    const eText = await captureError(sText.endpoints.closeShift(draft));
    expect(eText.kind).toBe('decode');
    expect(sText.shiftPosts()).toHaveLength(1);

    const sBad = setup({
      shiftResponder: () =>
        jsonResponse('{not json', { status: 200, raw: true }),
    });
    const eBad = await captureError(sBad.endpoints.closeShift(draft));
    expect(eBad.kind).toBe('decode');
    expect(sBad.shiftPosts()).toHaveLength(1);
  });

  it('rejects lone-surrogate performedBy and duplicate JSON members', async () => {
    const lone = setup({
      shiftResponder: () =>
        jsonResponse(
          '{"closedAt":"2026-12-12T18:30:00Z","performedBy":"\\ud800","processedItemsCount":3,"spoiledItemsCount":1}',
          { status: 200, raw: true },
        ),
    });
    const eLone = await captureError(lone.endpoints.closeShift(draft));
    expect(eLone.kind).toBe('decode');
    expect(lone.shiftPosts()).toHaveLength(1);

    const dup = setup({
      shiftResponder: () =>
        jsonResponse(
          '{"closedAt":"2026-12-12T18:30:00Z","performedBy":"operator1","performedBy":"operator1","processedItemsCount":3,"spoiledItemsCount":1}',
          { status: 200, raw: true },
        ),
    });
    const eDup = await captureError(dup.endpoints.closeShift(draft));
    expect(eDup.kind).toBe('decode');
    expect(dup.shiftPosts()).toHaveLength(1);
  });

  it('maps 401 SESSION_REQUIRED and triggers unauthorized handling once', async () => {
    const { endpoints, shiftPosts, onUnauthorized } = setup({
      shiftResponder: () => problemResponse(401, 'SESSION_REQUIRED'),
    });
    const error = await captureError(endpoints.closeShift(draft));
    expect(error.kind).toBe('http');
    expect(error.status).toBe(401);
    expect(error.code).toBe('SESSION_REQUIRED');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(shiftPosts()).toHaveLength(1);
  });

  it('maps 403 FORBIDDEN without discarding proof', async () => {
    let first = true;
    const { endpoints, shiftPosts, proofGets } = setup({
      shiftResponder: () => {
        if (first) {
          first = false;
          return problemResponse(403, 'FORBIDDEN');
        }
        return jsonResponse(confirmation, { status: 200 });
      },
    });
    const error = await captureError(endpoints.closeShift(draft));
    expect(error.status).toBe(403);
    expect(error.code).toBe('FORBIDDEN');
    expect(error.csrfRejected).toBeFalsy();
    await endpoints.closeShift(draft);
    expect(proofGets()).toHaveLength(1);
    expect(shiftPosts()).toHaveLength(2);
  });

  it('discards rejected proof after CSRF_REJECTED for a future explicit action, never retries', async () => {
    let first = true;
    const { endpoints, shiftPosts, proofGets, calls } = setup({
      shiftResponder: () => {
        if (first) {
          first = false;
          return problemResponse(403, 'CSRF_REJECTED');
        }
        return jsonResponse(confirmation, { status: 200 });
      },
    });
    const error = await captureError(endpoints.closeShift(draft));
    expect(error.status).toBe(403);
    expect(error.code).toBe('CSRF_REJECTED');
    expect(error.csrfRejected).toBe(true);
    expect(shiftPosts()).toHaveLength(1);

    await endpoints.closeShift(draft);
    expect(proofGets()).toHaveLength(2);
    expect(shiftPosts()).toHaveLength(2);
    const secondHeaders = new globalThis.Headers(
      shiftPosts()[1].options.headers,
    );
    expect(secondHeaders.get('X-XSRF-TOKEN')).toBe('proof-2');
    expect(calls).toHaveLength(4);
  });

  it('decodes shift 422 indexed field codes', async () => {
    const { endpoints, shiftPosts } = setup({
      shiftResponder: () =>
        problemResponse(422, 'VALIDATION_FAILED', {
          fieldErrors: {
            items: ['REQUIRED'],
            'items[0].productId': ['REQUIRED'],
            'items[1].usedQuantity': ['INVALID_FORMAT'],
            'items[1].spoiledQuantity': ['INVALID_FORMAT'],
          },
        }),
    });
    const error = await captureError(endpoints.closeShift(draft));
    expect(error.status).toBe(422);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.fieldErrors).toEqual({
      items: ['Заповніть це поле.'],
      'items[0].productId': ['Заповніть це поле.'],
      'items[1].usedQuantity': ['Перевірте формат введених даних.'],
      'items[1].spoiledQuantity': ['Перевірте формат введених даних.'],
    });
    expect(shiftPosts()).toHaveLength(1);
  });

  it('drops unknown shift 422 fields/codes to generic mapping', async () => {
    const cases = [
      { supplierId: ['REQUIRED'] },
      { 'items[0].quantity': ['REQUIRED'] },
      { 'items[9].usedQuantity': ['INVALID_FORMAT'] },
      { 'items[01].usedQuantity': ['INVALID_FORMAT'] },
      { 'items[0].usedQuantity': ['NOT_A_CODE'] },
      { 'items[0].usedQuantity': [] },
      { 'items[0].usedQuantity': ['REQUIRED', 'REQUIRED'] },
      { quantity: ['REQUIRED'] },
    ];
    for (const fieldErrors of cases) {
      const s = setup({
        shiftResponder: () =>
          problemResponse(422, 'VALIDATION_FAILED', { fieldErrors }),
      });
      const error = await captureError(s.endpoints.closeShift(draft));
      expect(error.status).toBe(422);
      expect(error.code).toBeUndefined();
      expect(error.fieldErrors).toBeUndefined();
      expect(s.shiftPosts()).toHaveLength(1);
    }
  });

  it('drops malformed shift 422 envelopes to generic mapping', async () => {
    const malformedExtras = [
      { status: 400, fieldErrors: { 'items[0].usedQuantity': ['REQUIRED'] } },
      { type: 123, fieldErrors: { 'items[0].usedQuantity': ['REQUIRED'] } },
      { title: 123, fieldErrors: { 'items[0].usedQuantity': ['REQUIRED'] } },
      { detail: 123, fieldErrors: { 'items[0].usedQuantity': ['REQUIRED'] } },
      {
        retry: { retryAfterSeconds: 0 },
        fieldErrors: { 'items[0].usedQuantity': ['REQUIRED'] },
      },
      { retry: {}, fieldErrors: { 'items[0].usedQuantity': ['REQUIRED'] } },
      {
        retry: 'later',
        fieldErrors: { 'items[0].usedQuantity': ['REQUIRED'] },
      },
      {
        retry: { retryAfterSeconds: 10, extra: 1 },
        fieldErrors: { 'items[0].usedQuantity': ['REQUIRED'] },
      },
    ];
    for (const extra of malformedExtras) {
      const { endpoints, shiftPosts } = setup({
        shiftResponder: () => problemResponse(422, 'VALIDATION_FAILED', extra),
      });
      const error = await captureError(endpoints.closeShift(draft));
      expect(error.status).toBe(422);
      expect(error.code).toBeUndefined();
      expect(error.fieldErrors).toBeUndefined();
      expect(shiftPosts()).toHaveLength(1);
    }
  });

  it('opts in only exact POST /api/shift-close', async () => {
    const { request, shiftPosts, proofGets } = setup();
    await request('/api/shift-close', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'caller' },
      body: JSON.stringify(draft),
    });
    expect(proofGets()).toHaveLength(0);
    expect(
      new globalThis.Headers(shiftPosts()[0].options.headers).get(
        'X-XSRF-TOKEN',
      ),
    ).toBeNull();

    await request(
      '/api/shift-close',
      { method: 'GET' },
      {
        protectedWrite: true,
        decodeSuccess: (bytes) =>
          JSON.parse(new globalThis.TextDecoder().decode(bytes)),
      },
    ).catch(() => undefined);
    await request(
      '/api/shift-close/extra',
      { method: 'POST' },
      { protectedWrite: true },
    ).catch(() => undefined);
    await request(
      '/api/other',
      { method: 'POST' },
      { protectedWrite: true },
    ).catch(() => undefined);
    expect(proofGets()).toHaveLength(0);
  });

  it('protected proof takes precedence over legacy requiresCsrf for shift POST', async () => {
    const { endpoints, shiftPosts, proofGets } = setup({
      clientOptions: {
        requiresCsrf: () => true,
        getCsrfToken: () => 'legacy-token',
      },
    });
    await endpoints.closeShift(draft);
    expect(proofGets()).toHaveLength(1);
    expect(
      new globalThis.Headers(shiftPosts()[0].options.headers).get(
        'X-XSRF-TOKEN',
      ),
    ).toBe('proof-1');
  });

  it('does not dispatch when aborted while acquiring proof', async () => {
    const controller = new globalThis.AbortController();
    const { endpoints, shiftPosts } = setup({
      csrfResponder: () =>
        new Promise((_resolve, reject) => {
          controller.signal.addEventListener(
            'abort',
            () => {
              const err = new Error('aborted');
              err.name = 'AbortError';
              reject(err);
            },
            { once: true },
          );
        }),
    });
    const promise = endpoints.closeShift(draft, { signal: controller.signal });
    await Promise.resolve();
    controller.abort();
    const error = await captureError(promise);
    expect(error.name).toBe('AbortError');
    expect(shiftPosts()).toHaveLength(0);
  });

  it('does not dispatch when CSRF generation is invalidated while acquiring proof', async () => {
    let resolveProof;
    const { request, endpoints, shiftPosts } = setup({
      csrfResponder: () =>
        new Promise((resolve) => {
          resolveProof = resolve;
        }),
    });
    const promise = endpoints.closeShift(draft);
    await Promise.resolve();
    await Promise.resolve();
    request.createAuthEndpoints().invalidateCsrf();
    resolveProof(jsonResponse({ token: 'stale-proof' }));
    const error = await captureError(promise);
    expect(shiftPosts()).toHaveLength(0);
    expect(error).toBeTruthy();
  });
});
