// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../../src/api/client.js';
import { createPurchaseEndpoints } from '../../src/api/purchaseEndpoints.js';

const csvHeader =
  'Постачальник,Телефон,Днів доставки,Продукт,Кількість,Одиниця,Терміново';

const populatedPlan = {
  generatedAt: '2026-12-12T08:30:00+02:00',
  suppliersCount: 2,
  itemsCount: 3,
  suppliers: [
    {
      supplierId: 7,
      supplierName: 'ТОВ «Молочні річки»',
      phone: '+380441234567',
      deliveryDays: 2,
      formattedMessage:
        'Доброго дня! Просимо привезти:\n- Молоко пастеризоване: 12.5 л\n- Сир твердий: 3 кг',
      items: [
        {
          productId: 42,
          productName: 'Молоко пастеризоване',
          quantity: 12.5,
          unit: 'L',
          urgent: true,
        },
        {
          productId: 43,
          productName: 'Сир твердий',
          quantity: 3,
          unit: 'KG',
          urgent: false,
        },
      ],
    },
    {
      supplierId: 11,
      supplierName: 'Пекарня «Духмяна»',
      phone: '+380671234567',
      deliveryDays: 0,
      formattedMessage:
        'Доброго дня! Просимо привезти:\n- Борошно пшеничне: 25 кг',
      items: [
        {
          productId: 9,
          productName: 'Борошно пшеничне',
          quantity: 25,
          unit: 'KG',
          urgent: false,
        },
      ],
    },
  ],
};

const emptyPlan = {
  generatedAt: '2026-12-12T08:30:00.500Z',
  suppliersCount: 0,
  itemsCount: 0,
  suppliers: [],
};

const populatedCsv =
  csvHeader +
  '\nТОВ «Молочні річки»,+380441234567,2,Молоко пастеризоване,12.5,л,Так';

function makeResponse(body, overrides = {}) {
  const {
    status = 200,
    contentType = 'application/json',
    cacheControl = 'no-store',
    extraHeaders = {},
    raw = false,
    bytes = null,
  } = overrides;
  const headers = { ...extraHeaders };
  if (contentType !== null) headers['Content-Type'] = contentType;
  if (cacheControl !== null) headers['Cache-Control'] = cacheControl;
  return new globalThis.Response(bytes ?? (raw ? body : JSON.stringify(body)), {
    status,
    headers,
  });
}

function planResponse(body = populatedPlan, overrides = {}) {
  return makeResponse(body, overrides);
}

function csvResponse(body = populatedCsv, overrides = {}) {
  return makeResponse(body, {
    contentType: 'text/csv',
    extraHeaders: {
      'Content-Disposition': 'attachment; filename="purchase-2026-12-12.csv"',
    },
    raw: true,
    ...overrides,
  });
}

function problemResponse(status, code, extraHeaders = {}) {
  const headers = {
    ...extraHeaders,
  };
  if (status === 401) {
    headers['WWW-Authenticate'] = 'Session realm="zapasOk"';
  }
  return makeResponse(
    { type: 'about:blank', title: code, status, code },
    { status, contentType: 'application/problem+json', extraHeaders: headers },
  );
}

function setup(responder) {
  const calls = [];
  const onUnauthorized = vi.fn();
  const fetchImpl = vi.fn(async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return responder(calls.length);
  });
  const request = createApiClient({ fetchImpl, onUnauthorized });
  const endpoints = createPurchaseEndpoints(request);
  return { calls, fetchImpl, onUnauthorized, endpoints };
}

async function captureError(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected promise to reject');
}

function assertProtectedGet(call, url) {
  expect(call.url).toBe(url);
  expect(call.options.method).toBe('GET');
  expect(call.options.credentials).toBe('include');
  expect(call.options.redirect).toBe('error');
  expect(call.options.cache).toBe('no-store');
  expect(
    new globalThis.Headers(call.options.headers).get('X-XSRF-TOKEN'),
  ).toBeNull();
}

describe('purchase plan endpoint protected read', () => {
  it('returns the populated plan unchanged, preserving supplier and item order', async () => {
    const { endpoints, onUnauthorized } = setup(() => planResponse());
    await expect(endpoints.getPurchasePlan()).resolves.toEqual(populatedPlan);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('returns the valid empty plan with zero totals', async () => {
    const { endpoints } = setup(() => planResponse(emptyPlan));
    await expect(endpoints.getPurchasePlan()).resolves.toEqual(emptyPlan);
  });

  it('sends one credentialed GET without CSRF through the protected path', async () => {
    const { endpoints, calls } = setup(() => planResponse());
    await endpoints.getPurchasePlan();
    expect(calls).toHaveLength(1);
    assertProtectedGet(calls[0], '/api/purchase');
  });

  it('passes the caller abort signal through to fetch', async () => {
    const { endpoints, calls } = setup(() => planResponse());
    const controller = new globalThis.AbortController();
    await endpoints.getPurchasePlan({ signal: controller.signal });
    expect(calls[0].options.signal).toBe(controller.signal);
  });

  it('does not call fetch when the signal is already aborted', async () => {
    const { endpoints, fetchImpl } = setup(() => planResponse());
    const controller = new globalThis.AbortController();
    controller.abort();
    await expect(
      endpoints.getPurchasePlan({ signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects with AbortError when aborted in flight without invalidating', async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener(
          'abort',
          () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          { once: true },
        );
      });
    const request = createApiClient({ fetchImpl, onUnauthorized });
    const { getPurchasePlan } = createPurchaseEndpoints(request);
    const controller = new globalThis.AbortController();
    const promise = getPurchasePlan({ signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('maps 401 SESSION_REQUIRED and triggers central invalidation', async () => {
    const { endpoints, onUnauthorized } = setup(() =>
      problemResponse(401, 'SESSION_REQUIRED'),
    );
    await expect(endpoints.getPurchasePlan()).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_REQUIRED',
    });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('maps 403 FORBIDDEN without unauthorized invalidation', async () => {
    const { endpoints, onUnauthorized } = setup(() =>
      problemResponse(403, 'FORBIDDEN'),
    );
    await expect(endpoints.getPurchasePlan()).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe('purchase plan decode failures', () => {
  it.each([
    [
      'suppliersCount mismatch',
      (body) => {
        body.suppliersCount = 3;
      },
    ],
    [
      'itemsCount mismatch',
      (body) => {
        body.itemsCount = 99;
      },
    ],
    [
      'duplicate supplierId',
      (body) => {
        body.suppliers[1].supplierId = body.suppliers[0].supplierId;
      },
    ],
    [
      'empty supplier items',
      (body) => {
        body.suppliers[0].items = [];
        body.itemsCount = 1;
      },
    ],
    [
      'zero quantity',
      (body) => {
        body.suppliers[0].items[0].quantity = 0;
      },
    ],
    [
      'negative quantity',
      (body) => {
        body.suppliers[0].items[0].quantity = -1;
      },
    ],
    [
      'string quantity',
      (body) => {
        body.suppliers[0].items[0].quantity = '12.5';
      },
    ],
    [
      'unsupported unit',
      (body) => {
        body.suppliers[0].items[0].unit = 'G';
      },
    ],
    [
      'non-boolean urgent',
      (body) => {
        body.suppliers[0].items[0].urgent = 'yes';
      },
    ],
    [
      'blank supplierName',
      (body) => {
        body.suppliers[0].supplierName = '   ';
      },
    ],
    [
      'blank phone',
      (body) => {
        body.suppliers[0].phone = '';
      },
    ],
    [
      'blank formattedMessage',
      (body) => {
        body.suppliers[0].formattedMessage = ' \n ';
      },
    ],
    [
      'blank productName',
      (body) => {
        body.suppliers[0].items[0].productName = '  ';
      },
    ],
    [
      'invalid calendar generatedAt',
      (body) => {
        body.generatedAt = '2026-02-31T08:30:00+02:00';
      },
    ],
    [
      'garbage generatedAt',
      (body) => {
        body.generatedAt = 'not-a-date';
      },
    ],
    [
      'negative deliveryDays',
      (body) => {
        body.suppliers[0].deliveryDays = -1;
      },
    ],
    [
      'negative suppliersCount',
      (body) => {
        body.suppliersCount = -1;
      },
    ],
    [
      'extra plan field',
      (body) => {
        body.unexpected = true;
      },
    ],
    [
      'missing plan field',
      (body) => {
        delete body.itemsCount;
      },
    ],
    [
      'extra supplier field',
      (body) => {
        body.suppliers[0].unexpected = true;
      },
    ],
    [
      'missing supplier field',
      (body) => {
        delete body.suppliers[0].phone;
      },
    ],
    [
      'extra item field',
      (body) => {
        body.suppliers[0].items[0].unexpected = true;
      },
    ],
    [
      'missing item field',
      (body) => {
        delete body.suppliers[0].items[0].urgent;
      },
    ],
    [
      'fractional supplierId',
      (body) => {
        body.suppliers[0].supplierId = 7.5;
      },
    ],
    [
      'fractional productId',
      (body) => {
        body.suppliers[0].items[0].productId = 42.5;
      },
    ],
    [
      'non-array suppliers',
      (body) => {
        body.suppliers = {};
      },
    ],
  ])('rejects %s as a decode error', async (_label, mutate) => {
    const body = globalThis.structuredClone(populatedPlan);
    mutate(body);
    const { endpoints } = setup(() => planResponse(body));
    const error = await captureError(endpoints.getPurchasePlan());
    expect(error).toMatchObject({ kind: 'decode', status: 200 });
  });

  it.each([
    ['non-JSON content type', { contentType: 'text/plain' }],
    ['missing content type', { contentType: null }],
    ['missing Cache-Control', { cacheControl: null }],
    ['wrong Cache-Control', { cacheControl: 'max-age=60' }],
  ])('rejects %s as a decode error', async (_label, overrides) => {
    const { endpoints } = setup(() => planResponse(populatedPlan, overrides));
    const error = await captureError(endpoints.getPurchasePlan());
    expect(error).toMatchObject({ kind: 'decode', status: 200 });
  });

  it('rejects duplicate JSON members and invalid UTF-8 as decode errors', async () => {
    const raw =
      '{"generatedAt":"2026-12-12T08:30:00+02:00","generatedAt":"2026-12-12T08:30:00+02:00",' +
      '"suppliersCount":0,"itemsCount":0,"suppliers":[]}';
    const duplicate = setup(() => planResponse(raw, { raw: true }));
    expect(
      await captureError(duplicate.endpoints.getPurchasePlan()),
    ).toMatchObject({
      kind: 'decode',
      status: 200,
    });

    const invalidUtf8 = setup(() =>
      planResponse(null, { bytes: new Uint8Array([0xff]) }),
    );
    expect(
      await captureError(invalidUtf8.endpoints.getPurchasePlan()),
    ).toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });
});

describe('purchase CSV endpoint protected read', () => {
  it('sends one credentialed GET without CSRF through the protected path', async () => {
    const { endpoints, calls } = setup(() => csvResponse());
    await endpoints.exportPurchaseCsv();
    expect(calls).toHaveLength(1);
    assertProtectedGet(calls[0], '/api/purchase/csv');
  });

  it('returns the original bytes unchanged for a valid populated export', async () => {
    const { endpoints } = setup(() => csvResponse());
    const result = await endpoints.exportPurchaseCsv();
    expect(result).toBeInstanceOf(ArrayBuffer);
    expect(new Uint8Array(result)).toEqual(
      new Uint8Array(new globalThis.TextEncoder().encode(populatedCsv)),
    );
  });

  it.each([
    ['header only without trailing newline', csvHeader],
    ['header only with LF', csvHeader + '\n'],
    ['header only with CRLF', csvHeader + '\r\n'],
  ])('allows %s exports', async (_label, body) => {
    const { endpoints } = setup(() => csvResponse(body));
    const result = await endpoints.exportPurchaseCsv();
    expect(new Uint8Array(result)).toEqual(
      new Uint8Array(new globalThis.TextEncoder().encode(body)),
    );
  });

  it('maps 401 SESSION_REQUIRED and triggers central invalidation', async () => {
    const { endpoints, onUnauthorized } = setup(() =>
      problemResponse(401, 'SESSION_REQUIRED'),
    );
    await expect(endpoints.exportPurchaseCsv()).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_REQUIRED',
    });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('maps 403 FORBIDDEN without unauthorized invalidation', async () => {
    const { endpoints, onUnauthorized } = setup(() =>
      problemResponse(403, 'FORBIDDEN'),
    );
    await expect(endpoints.exportPurchaseCsv()).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('does not call fetch when the signal is already aborted', async () => {
    const { endpoints, fetchImpl } = setup(() => csvResponse());
    const controller = new globalThis.AbortController();
    controller.abort();
    await expect(
      endpoints.exportPurchaseCsv({ signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    [
      'HTTP 200 HTML error page',
      () =>
        csvResponse('<html><body>Error</body></html>', {
          contentType: 'text/html',
        }),
    ],
    [
      'missing Content-Disposition',
      () =>
        csvResponse(populatedCsv, {
          extraHeaders: { 'Content-Disposition': '' },
        }),
    ],
    [
      'inline disposition',
      () =>
        csvResponse(populatedCsv, {
          extraHeaders: {
            'Content-Disposition': 'inline; filename="purchase-2026-12-12.csv"',
          },
        }),
    ],
    [
      'attachment without filename',
      () =>
        csvResponse(populatedCsv, {
          extraHeaders: { 'Content-Disposition': 'attachment' },
        }),
    ],
    [
      'missing Cache-Control',
      () => csvResponse(populatedCsv, { cacheControl: null }),
    ],
    [
      'wrong Cache-Control',
      () => csvResponse(populatedCsv, { cacheControl: 'max-age=60' }),
    ],
    ['wrong header', () => csvResponse('a,b,c\n1,2,3')],
    ['empty body', () => csvResponse('')],
    [
      'invalid UTF-8',
      () =>
        csvResponse(null, {
          bytes: new Uint8Array([
            ...new globalThis.TextEncoder().encode(csvHeader),
            0xff,
          ]),
        }),
    ],
  ])('rejects %s as a decode error', async (_label, respond) => {
    const { endpoints } = setup(respond);
    const error = await captureError(endpoints.exportPurchaseCsv());
    expect(error).toMatchObject({ kind: 'decode', status: 200 });
  });
});
