// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../../src/api/client.js';
import { createReceiptEndpoints } from '../../src/api/receiptEndpoints.js';

const draft = {
  productId: 14,
  quantity: 2.5,
  receivedDate: '2026-12-12',
};

const confirmation = {
  batchId: 101,
  movementId: 202,
  productId: 14,
  newStock: 12.5,
  daysRemaining: 9,
  status: 'OK',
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

function setup({ receiptResponder, csrfResponder, clientOptions = {} } = {}) {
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
    if (receiptResponder) return receiptResponder(calls.length);
    return jsonResponse(confirmation, { status: 201 });
  });
  const onUnauthorized = vi.fn();
  const request = createApiClient({
    fetchImpl,
    onUnauthorized,
    ...clientOptions,
  });
  const endpoints = createReceiptEndpoints(request);
  const receiptPosts = () =>
    calls.filter(
      (c) =>
        c.url.endsWith('/api/receipts') &&
        c.options.method?.toUpperCase() === 'POST',
    );
  const proofGets = () => calls.filter((c) => c.url.endsWith('/api/auth/csrf'));
  return {
    calls,
    request,
    endpoints,
    onUnauthorized,
    receiptPosts,
    proofGets,
    fetchImpl,
  };
}

describe('receipt endpoints protected write', () => {
  it('acquires proof, sends headers/body and returns matching 201 confirmation', async () => {
    const { calls, endpoints, receiptPosts, proofGets } = setup();

    const result = await endpoints.createReceipt(draft);

    expect(result).toEqual(confirmation);
    expect(proofGets()).toHaveLength(1);
    expect(receiptPosts()).toHaveLength(1);
    // proof GET first, without CSRF header
    expect(calls[0].url).toContain('/api/auth/csrf');
    expect(
      new globalThis.Headers(calls[0].options.headers).get('X-XSRF-TOKEN'),
    ).toBeNull();
    const post = calls[1];
    expect(post.url).toContain('/api/receipts');
    expect(post.options.method).toBe('POST');
    expect(post.options.credentials).toBe('include');
    expect(post.options.redirect).toBe('error');
    const headers = new globalThis.Headers(post.options.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-XSRF-TOKEN')).toBe('proof-1');
    expect(JSON.parse(post.options.body)).toEqual(draft);
  });

  it('includes expiryDate when present and omits blank expiryDate', async () => {
    const withExpiry = setup();
    await withExpiry.endpoints.createReceipt({
      ...draft,
      expiryDate: '2027-01-01',
    });
    expect(JSON.parse(withExpiry.receiptPosts()[0].options.body)).toEqual({
      ...draft,
      expiryDate: '2027-01-01',
    });

    for (const blank of ['', '   ', null, undefined]) {
      const s = setup();
      const input = { ...draft };
      if (blank !== undefined) input.expiryDate = blank;
      await s.endpoints.createReceipt(input);
      const body = JSON.parse(s.receiptPosts()[0].options.body);
      expect(body).toEqual(draft);
      expect(Object.hasOwn(body, 'expiryDate')).toBe(false);
    }
  });

  it('does not dispatch POST when proof transport fails', async () => {
    const { endpoints, receiptPosts } = setup({
      csrfResponder: () => Promise.reject(new TypeError('down')),
    });
    const error = await captureError(endpoints.createReceipt(draft));
    expect(error.kind).toBe('transport');
    expect(error.beforeDispatch).toBe(true);
    expect(receiptPosts()).toHaveLength(0);
  });

  it('does not dispatch POST when proof payload is malformed', async () => {
    const { endpoints, receiptPosts } = setup({
      csrfResponder: () => jsonResponse({}),
    });
    const error = await captureError(endpoints.createReceipt(draft));
    expect(error.kind).toBe('decode');
    expect(error.beforeDispatch).toBe(true);
    expect(receiptPosts()).toHaveLength(0);
  });

  it('does not dispatch POST when proof endpoint returns an error', async () => {
    const { endpoints, receiptPosts } = setup({
      csrfResponder: () => problemResponse(500, 'INTERNAL_ERROR'),
    });
    const error = await captureError(endpoints.createReceipt(draft));
    expect(error.status).toBe(500);
    expect(error.beforeDispatch).toBe(true);
    expect(receiptPosts()).toHaveLength(0);
  });

  it.each([
    [
      'missing field',
      {
        batchId: 101,
        movementId: 202,
        productId: 14,
        newStock: 12.5,
        daysRemaining: 9,
      },
    ],
    ['extra field', { ...confirmation, extra: 1 }],
    [
      'restricted recommendedOrderQuantity',
      { ...confirmation, recommendedOrderQuantity: 2 },
    ],
    ['restricted purchaseBanner', { ...confirmation, purchaseBanner: {} }],
    ['fractional batchId', { ...confirmation, batchId: 101.5 }],
    ['string batchId', { ...confirmation, batchId: '101' }],
    ['productId mismatch', { ...confirmation, productId: 15 }],
    ['unknown status', { ...confirmation, status: 'FINE' }],
    ['negative newStock', { ...confirmation, newStock: -1 }],
    ['string newStock', { ...confirmation, newStock: '12.5' }],
    ['null daysRemaining', { ...confirmation, daysRemaining: null }],
    ['string daysRemaining', { ...confirmation, daysRemaining: '9' }],
  ])(
    'rejects malformed confirmation: %s without retry',
    async (_label, body) => {
      const { endpoints, receiptPosts } = setup({
        receiptResponder: () => jsonResponse(body, { status: 201 }),
      });
      const error = await captureError(endpoints.createReceipt(draft));
      expect(error.kind).toBe('decode');
      expect(error.status).toBe(201);
      expect(receiptPosts()).toHaveLength(1);
    },
  );

  it('treats dispatched POST 500 as uncertain without retry', async () => {
    const { endpoints, receiptPosts } = setup({
      receiptResponder: () => problemResponse(500, 'INTERNAL_ERROR'),
    });
    const error = await captureError(endpoints.createReceipt(draft));
    expect(error.status).toBe(500);
    expect(error.code).toBe('INTERNAL_ERROR');
    expect(error.beforeDispatch).toBeFalsy();
    expect(receiptPosts()).toHaveLength(1);
  });

  it('rejects 200 success payload and non-JSON media type as decode errors', async () => {
    const s200 = setup({
      receiptResponder: () => jsonResponse(confirmation, { status: 200 }),
    });
    const e200 = await captureError(s200.endpoints.createReceipt(draft));
    expect(e200.kind).toBe('decode');
    expect(e200.status).toBe(200);
    expect(s200.receiptPosts()).toHaveLength(1);

    const sText = setup({
      receiptResponder: () =>
        jsonResponse(JSON.stringify(confirmation), {
          status: 201,
          contentType: 'text/plain',
          raw: true,
        }),
    });
    const eText = await captureError(sText.endpoints.createReceipt(draft));
    expect(eText.kind).toBe('decode');
    expect(sText.receiptPosts()).toHaveLength(1);
  });

  it('maps 401 SESSION_REQUIRED and triggers unauthorized handling once', async () => {
    const { endpoints, receiptPosts, onUnauthorized } = setup({
      receiptResponder: () => problemResponse(401, 'SESSION_REQUIRED'),
    });
    const error = await captureError(endpoints.createReceipt(draft));
    expect(error.kind).toBe('http');
    expect(error.status).toBe(401);
    expect(error.code).toBe('SESSION_REQUIRED');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(receiptPosts()).toHaveLength(1);
  });

  it('maps 403 FORBIDDEN without discarding proof', async () => {
    let first = true;
    const { endpoints, receiptPosts, proofGets } = setup({
      receiptResponder: () => {
        if (first) {
          first = false;
          return problemResponse(403, 'FORBIDDEN');
        }
        return jsonResponse(confirmation, { status: 201 });
      },
    });
    const error = await captureError(endpoints.createReceipt(draft));
    expect(error.status).toBe(403);
    expect(error.code).toBe('FORBIDDEN');
    expect(error.csrfRejected).toBeFalsy();
    await endpoints.createReceipt(draft);
    expect(proofGets()).toHaveLength(1);
    expect(receiptPosts()).toHaveLength(2);
  });

  it('discards rejected proof after CSRF_REJECTED for a future explicit action, never retries', async () => {
    let first = true;
    const { endpoints, receiptPosts, proofGets, calls } = setup({
      receiptResponder: () => {
        if (first) {
          first = false;
          return problemResponse(403, 'CSRF_REJECTED');
        }
        return jsonResponse(confirmation, { status: 201 });
      },
    });
    const error = await captureError(endpoints.createReceipt(draft));
    expect(error.status).toBe(403);
    expect(error.code).toBe('CSRF_REJECTED');
    expect(error.csrfRejected).toBe(true);
    expect(receiptPosts()).toHaveLength(1);

    await endpoints.createReceipt(draft);
    expect(proofGets()).toHaveLength(2);
    expect(receiptPosts()).toHaveLength(2);
    const secondHeaders = new globalThis.Headers(
      receiptPosts()[1].options.headers,
    );
    expect(secondHeaders.get('X-XSRF-TOKEN')).toBe('proof-2');
    expect(calls).toHaveLength(4);
  });

  it('decodes receipt 422 field codes without relaxing auth filtering', async () => {
    const { endpoints, receiptPosts } = setup({
      receiptResponder: () =>
        problemResponse(422, 'VALIDATION_FAILED', {
          fieldErrors: {
            expiryDate: ['INVALID_FORMAT'],
            quantity: ['REQUIRED'],
          },
        }),
    });
    const error = await captureError(endpoints.createReceipt(draft));
    expect(error.status).toBe(422);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.fieldErrors).toEqual({
      expiryDate: ['Перевірте формат введених даних.'],
      quantity: ['Заповніть це поле.'],
    });
    expect(receiptPosts()).toHaveLength(1);
  });

  it('drops unknown receipt 422 fields/codes to generic mapping', async () => {
    const unknownField = setup({
      receiptResponder: () =>
        problemResponse(422, 'VALIDATION_FAILED', {
          fieldErrors: { supplierId: ['REQUIRED'] },
        }),
    });
    const e1 = await captureError(unknownField.endpoints.createReceipt(draft));
    expect(e1.status).toBe(422);
    expect(e1.code).toBeUndefined();
    expect(e1.fieldErrors).toBeUndefined();

    const unknownCode = setup({
      receiptResponder: () =>
        problemResponse(422, 'VALIDATION_FAILED', {
          fieldErrors: { quantity: ['NOT_A_CODE'] },
        }),
    });
    const e2 = await captureError(unknownCode.endpoints.createReceipt(draft));
    expect(e2.code).toBeUndefined();
    expect(e2.fieldErrors).toBeUndefined();
  });

  it('drops malformed receipt 422 envelopes to generic mapping', async () => {
    const malformedExtras = [
      { status: 400, fieldErrors: { quantity: ['REQUIRED'] } },
      { type: 123, fieldErrors: { quantity: ['REQUIRED'] } },
      { title: 123, fieldErrors: { quantity: ['REQUIRED'] } },
      { detail: 123, fieldErrors: { quantity: ['REQUIRED'] } },
      {
        retry: { retryAfterSeconds: 0 },
        fieldErrors: { quantity: ['REQUIRED'] },
      },
      { retry: {}, fieldErrors: { quantity: ['REQUIRED'] } },
      { retry: 'later', fieldErrors: { quantity: ['REQUIRED'] } },
      {
        retry: { retryAfterSeconds: 10, extra: 1 },
        fieldErrors: { quantity: ['REQUIRED'] },
      },
    ];
    for (const extra of malformedExtras) {
      const { endpoints, receiptPosts } = setup({
        receiptResponder: () =>
          problemResponse(422, 'VALIDATION_FAILED', extra),
      });
      const error = await captureError(endpoints.createReceipt(draft));
      expect(error.status).toBe(422);
      expect(error.code).toBeUndefined();
      expect(error.fieldErrors).toBeUndefined();
      expect(receiptPosts()).toHaveLength(1);
    }
  });

  it('opts in only exact POST /api/receipts', async () => {
    const { request, receiptPosts, proofGets } = setup();
    // Raw POST without opt-in: no proof GET, caller CSRF header stripped.
    await request('/api/receipts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'caller' },
      body: JSON.stringify(draft),
    });
    expect(proofGets()).toHaveLength(0);
    expect(
      new globalThis.Headers(receiptPosts()[0].options.headers).get(
        'X-XSRF-TOKEN',
      ),
    ).toBeNull();

    // GET with opt-in option: no proof.
    await request(
      '/api/receipts',
      { method: 'GET' },
      {
        protectedWrite: true,
        decodeSuccess: (bytes) =>
          JSON.parse(new globalThis.TextDecoder().decode(bytes)),
      },
    ).catch(() => undefined);
    // POST to other path with opt-in: no proof (will 201 via fallback responder mapping receipt path only by endsWith; other path still hits fallback)
    await request(
      '/api/other',
      { method: 'POST' },
      { protectedWrite: true },
    ).catch(() => undefined);
    expect(proofGets()).toHaveLength(0);
  });

  it('protected proof takes precedence over legacy requiresCsrf for receipt POST', async () => {
    const { endpoints, receiptPosts, proofGets } = setup({
      clientOptions: {
        requiresCsrf: () => true,
        getCsrfToken: () => 'legacy-token',
      },
    });
    await endpoints.createReceipt(draft);
    expect(proofGets()).toHaveLength(1);
    expect(
      new globalThis.Headers(receiptPosts()[0].options.headers).get(
        'X-XSRF-TOKEN',
      ),
    ).toBe('proof-1');
  });

  it('does not dispatch when aborted while acquiring proof', async () => {
    const controller = new globalThis.AbortController();
    const { endpoints, receiptPosts } = setup({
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
    const promise = endpoints.createReceipt(draft, {
      signal: controller.signal,
    });
    // Let proof fetch start, then abort.
    await Promise.resolve();
    controller.abort();
    const error = await captureError(promise);
    expect(error.name).toBe('AbortError');
    expect(receiptPosts()).toHaveLength(0);
  });

  it('does not dispatch when CSRF generation is invalidated while acquiring proof', async () => {
    let resolveProof;
    const { request, endpoints, receiptPosts } = setup({
      csrfResponder: () =>
        new Promise((resolve) => {
          resolveProof = resolve;
        }),
    });
    const promise = endpoints.createReceipt(draft);
    await Promise.resolve();
    await Promise.resolve();
    request.createAuthEndpoints().invalidateCsrf();
    // underlying proof fetch uses generation signal; our fake ignores it, so resolve late and expect no POST
    resolveProof(jsonResponse({ token: 'stale-proof' }));
    const error = await captureError(promise);
    expect(receiptPosts()).toHaveLength(0);
    expect(error).toBeTruthy();
  });
});
