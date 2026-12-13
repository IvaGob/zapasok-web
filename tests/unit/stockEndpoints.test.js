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
import { sessionCookieName } from '../../src/api/mocks/authHandlers.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import {
  createStockHandlers,
  emptyProductList,
  populatedProductList,
  productDetails,
} from '../../src/api/mocks/stockHandlers.js';
import { createStockEndpoints } from '../../src/api/stockEndpoints.js';
import { createMockBrowser, server } from '../fixtures/mswServer.js';

const origin = 'https://stock-fixture.test';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup({ response, serviceErrorFailures } = {}) {
  let time = Date.UTC(2026, 11, 11);
  let id = 0;
  const scenario = createAuthScenario({
    now: () => time,
    nextId: () => `opaque-fixture-${++id}`,
  });
  server.use(
    ...createStockHandlers(scenario, {
      origin,
      response,
      serviceErrorFailures,
    }),
  );
  const onUnauthorized = vi.fn();
  function endpoints(browser) {
    const request = createApiClient({
      fetchImpl: browser.fetch,
      onUnauthorized,
    });
    return createStockEndpoints(request);
  }
  function open(role = 'Owner') {
    const sessionId = scenario.initialize(role);
    const jar = createMockBrowser(origin, { [sessionCookieName]: sessionId });
    return endpoints(jar);
  }
  function unauthenticated() {
    return endpoints(createMockBrowser(origin));
  }
  return { scenario, open, unauthenticated, onUnauthorized };
}

function successResponse(body, overrides = {}) {
  const {
    status = 200,
    contentType = 'application/json',
    cacheControl = 'no-store',
    raw = false,
  } = overrides;
  const headers = {};
  if (contentType !== null) headers['Content-Type'] = contentType;
  if (cacheControl !== null) headers['Cache-Control'] = cacheControl;
  return new globalThis.Response(raw ? body : JSON.stringify(body), {
    status,
    headers,
  });
}

function validListResponse(body = populatedProductList) {
  return successResponse(body);
}

function validDetailResponse(body = productDetails[42]) {
  return successResponse(body);
}

async function captureError(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected promise to reject');
}

describe('stock endpoints over MSW', () => {
  it('returns the owner populated list unchanged, preserving backend order', async () => {
    const { open, onUnauthorized } = setup();
    const payload = await open('Owner').listProducts();
    expect(payload).toEqual(populatedProductList);
    expect(payload.items.map((item) => item.id)).toEqual([
      42, 11, 12, 13, 14, 15,
    ]);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('returns the same populated list for an employee without stripping fields', async () => {
    const { open } = setup();
    await expect(open('Employee').listProducts()).resolves.toEqual(
      populatedProductList,
    );
  });

  it('returns the empty list for an owner', async () => {
    const { open } = setup({ response: 'empty' });
    await expect(open('Owner').listProducts()).resolves.toEqual(
      emptyProductList,
    );
  });

  it('filters by trimmed case-insensitive search only', async () => {
    const { open } = setup();
    const payload = await open('Owner').listProducts({
      search: '  МОЛОКО  ',
    });
    expect(payload.items.map((item) => item.id)).toEqual([42]);
    expect(payload.totalCount).toBe(populatedProductList.totalCount);
    expect(payload.attentionCount).toBe(populatedProductList.attentionCount);
  });

  it('filters by category only and retains global counts', async () => {
    const { open } = setup();
    const payload = await open('Owner').listProducts({ category: 'DAIRY' });
    expect(payload.items.map((item) => item.id)).toEqual([42, 11, 12]);
    expect(payload.totalCount).toBe(6);
    expect(payload.attentionCount).toBe(4);
  });

  it('combines search and category filtering', async () => {
    const { open } = setup();
    const payload = await open('Owner').listProducts({
      search: 'сир',
      category: 'DAIRY',
    });
    expect(payload.items.map((item) => item.id)).toEqual([11]);
  });

  it('returns no items but global counts when search and category do not match', async () => {
    const { open } = setup();
    const payload = await open('Owner').listProducts({
      search: 'сир',
      category: 'COFFEE',
    });
    expect(payload.items).toEqual([]);
    expect(payload.totalCount).toBe(6);
    expect(payload.attentionCount).toBe(4);
  });

  it('retains search when category is omitted', async () => {
    const { open } = setup();
    const payload = await open('Owner').listProducts({ search: 'кава' });
    expect(payload.items.map((item) => item.id)).toEqual([13]);
  });

  it('retains search when category is the literal Усі', async () => {
    const { open } = setup();
    const payload = await open('Owner').listProducts({
      search: 'кава',
      category: 'Усі',
    });
    expect(payload.items.map((item) => item.id)).toEqual([13]);
  });

  it('returns product 42 detail unchanged for an owner', async () => {
    const { open, onUnauthorized } = setup();
    await expect(open('Owner').getProduct(42)).resolves.toEqual(
      productDetails[42],
    );
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('returns product 42 detail unchanged for an employee', async () => {
    const { open } = setup();
    await expect(open('Employee').getProduct(42)).resolves.toEqual(
      productDetails[42],
    );
  });

  it('returns 404 status for an unknown product without a recognized code', async () => {
    const { open, onUnauthorized } = setup();
    const error = await captureError(open('Owner').getProduct(999));
    expect(error).toMatchObject({ status: 404, kind: 'http' });
    expect(error.code).toBeUndefined();
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('returns 404 for product detail in empty mode', async () => {
    const { open } = setup({ response: 'empty' });
    const error = await captureError(open('Owner').getProduct(42));
    expect(error).toMatchObject({ status: 404, kind: 'http' });
  });

  it('returns 400 BAD_REQUEST for an invalid category', async () => {
    const { open, onUnauthorized } = setup();
    await expect(
      open('Owner').listProducts({ category: 'INVALID' }),
    ).rejects.toMatchObject({ status: 400, code: 'BAD_REQUEST' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('returns 400 BAD_REQUEST for a malformed product id', async () => {
    const { open } = setup();
    await expect(open('Owner').getProduct('abc')).rejects.toMatchObject({
      status: 400,
      code: 'BAD_REQUEST',
    });
  });

  it('returns 401 SESSION_REQUIRED and invalidates unauthenticated list requests', async () => {
    const { unauthenticated, onUnauthorized } = setup();
    await expect(unauthenticated().listProducts()).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_REQUIRED',
    });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('returns 401 SESSION_REQUIRED and invalidates unauthenticated detail requests', async () => {
    const { unauthenticated, onUnauthorized } = setup();
    await expect(unauthenticated().getProduct(42)).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_REQUIRED',
    });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('returns 403 FORBIDDEN without unauthorized invalidation', async () => {
    const { open, onUnauthorized } = setup({ response: 'forbidden' });
    await expect(open('Owner').listProducts()).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    await expect(open('Owner').getProduct(42)).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('recovers after a service error on retry with a fresh list request', async () => {
    const { open } = setup({ serviceErrorFailures: 1 });
    const stock = open('Owner');
    await expect(stock.listProducts()).rejects.toMatchObject({
      status: 500,
      code: 'INTERNAL_ERROR',
    });
    await expect(stock.listProducts()).resolves.toEqual(populatedProductList);
  });

  it('recovers after a service error on retry with a fresh detail request', async () => {
    const { open } = setup({ serviceErrorFailures: 1 });
    const stock = open('Owner');
    await expect(stock.getProduct(42)).rejects.toMatchObject({
      status: 500,
      code: 'INTERNAL_ERROR',
    });
    await expect(stock.getProduct(42)).resolves.toEqual(productDetails[42]);
  });
});

describe('stock request shape and cancellation', () => {
  it('sends one credentialed list GET without CSRF and without query', async () => {
    const calls = [];
    const fetchImpl = async (url, options) => {
      calls.push({ url, options });
      return validListResponse();
    };
    const request = createApiClient({ fetchImpl, onUnauthorized: vi.fn() });
    const { listProducts } = createStockEndpoints(request);
    await expect(listProducts()).resolves.toEqual(populatedProductList);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/products');
    expect(calls[0].options.method).toBe('GET');
    expect(calls[0].options.credentials).toBe('include');
    expect(
      new globalThis.Headers(calls[0].options.headers).get('X-XSRF-TOKEN'),
    ).toBeNull();
  });

  it('trims search and encodes search plus category in the query', async () => {
    const calls = [];
    const fetchImpl = async (url, options) => {
      calls.push({ url, options });
      return validListResponse();
    };
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await listProducts({ search: '  молоко  ', category: 'DAIRY' });
    expect(calls).toHaveLength(1);
    const parsed = new globalThis.URL(calls[0].url, 'https://client.test');
    expect(parsed.pathname).toBe('/api/products');
    expect(parsed.searchParams.get('search')).toBe('молоко');
    expect(parsed.searchParams.get('category')).toBe('DAIRY');
    expect(calls[0].options.method).toBe('GET');
    expect(calls[0].options.credentials).toBe('include');
    expect(
      new globalThis.Headers(calls[0].options.headers).get('X-XSRF-TOKEN'),
    ).toBeNull();
  });

  it('omits blank search and omitted, empty or Усі category', async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      return validListResponse();
    };
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await listProducts({ search: '   ' });
    await listProducts({ search: '', category: '' });
    await listProducts({ category: 'Усі' });
    await listProducts({ search: null, category: null });
    await listProducts({});
    expect(calls).toEqual([
      '/api/products',
      '/api/products',
      '/api/products',
      '/api/products',
      '/api/products',
    ]);
  });

  it('passes an invalid category through to the server', async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      return validListResponse();
    };
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await listProducts({ category: 'INVALID' });
    const parsed = new globalThis.URL(calls[0], 'https://client.test');
    expect(parsed.searchParams.get('category')).toBe('INVALID');
  });

  it('sends one credentialed detail GET for product 42 with caller signal and no CSRF', async () => {
    const calls = [];
    const fetchImpl = async (url, options) => {
      calls.push({ url, options });
      return validDetailResponse();
    };
    const request = createApiClient({ fetchImpl, onUnauthorized: vi.fn() });
    const { getProduct } = createStockEndpoints(request);
    const controller = new globalThis.AbortController();
    await expect(
      getProduct(42, { signal: controller.signal }),
    ).resolves.toEqual(productDetails[42]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/products/42');
    expect(calls[0].options.method).toBe('GET');
    expect(calls[0].options.credentials).toBe('include');
    expect(calls[0].options.signal).toBe(controller.signal);
    expect(
      new globalThis.Headers(calls[0].options.headers).get('X-XSRF-TOKEN'),
    ).toBeNull();
  });

  it('passes the caller signal through for list requests', async () => {
    const calls = [];
    const fetchImpl = async (_url, options) => {
      calls.push(options);
      return validListResponse();
    };
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    const controller = new globalThis.AbortController();
    await listProducts({ signal: controller.signal });
    expect(calls[0].signal).toBe(controller.signal);
  });

  it('does not call fetch when the list signal is already aborted', async () => {
    const fetchImpl = vi.fn(async () => validListResponse());
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    const controller = new globalThis.AbortController();
    controller.abort();
    await expect(
      listProducts({ signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('does not call fetch when the detail signal is already aborted', async () => {
    const fetchImpl = vi.fn(async () => validDetailResponse());
    const request = createApiClient({ fetchImpl });
    const { getProduct } = createStockEndpoints(request);
    const controller = new globalThis.AbortController();
    controller.abort();
    await expect(
      getProduct(42, { signal: controller.signal }),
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
    const { listProducts } = createStockEndpoints(request);
    const controller = new globalThis.AbortController();
    const promise = listProducts({ signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('rejects detail with AbortError when aborted in flight without invalidating', async () => {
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
    const { getProduct } = createStockEndpoints(request);
    const controller = new globalThis.AbortController();
    const promise = getProduct(42, { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe('stock list decode failures', () => {
  it.each([
    [
      'extra top-level field',
      (body) => {
        body.unexpected = true;
      },
    ],
    [
      'missing attentionCount',
      (body) => {
        delete body.attentionCount;
      },
    ],
    [
      'missing items',
      (body) => {
        delete body.items;
      },
    ],
    [
      'negative totalCount',
      (body) => {
        body.totalCount = -1;
      },
    ],
    [
      'fractional totalCount',
      (body) => {
        body.totalCount = 1.5;
      },
    ],
    [
      'negative attentionCount',
      (body) => {
        body.attentionCount = -1;
      },
    ],
    [
      'fractional attentionCount',
      (body) => {
        body.attentionCount = 0.5;
      },
    ],
    [
      'unsafe totalCount',
      (body) => {
        body.totalCount = 9007199254740992;
      },
    ],
    [
      'extra summary field',
      (body) => {
        body.items[0].unexpected = true;
      },
    ],
    [
      'restricted purchaseBanner in summary',
      (body) => {
        body.items[0].purchaseBanner = {};
      },
    ],
    [
      'restricted recommendedOrderQuantity in summary',
      (body) => {
        body.items[0].recommendedOrderQuantity = 2;
      },
    ],
    [
      'missing summary name',
      (body) => {
        delete body.items[0].name;
      },
    ],
    [
      'missing summary status',
      (body) => {
        delete body.items[0].status;
      },
    ],
    [
      'invalid summary category',
      (body) => {
        body.items[0].category = 'OTHER';
      },
    ],
    [
      'invalid summary unit',
      (body) => {
        body.items[0].unit = 'ML';
      },
    ],
    [
      'invalid summary status',
      (body) => {
        body.items[0].status = 'UNKNOWN';
      },
    ],
    [
      'unsafe summary id',
      (body) => {
        body.items[0].id = 9007199254740992;
      },
    ],
    [
      'fractional summary id',
      (body) => {
        body.items[0].id = 42.5;
      },
    ],
    [
      'string summary id',
      (body) => {
        body.items[0].id = '42';
      },
    ],
    [
      'unsafe supplierId',
      (body) => {
        body.items[0].supplierId = 9007199254740992;
      },
    ],
    [
      'fractional supplierId',
      (body) => {
        body.items[0].supplierId = 1.5;
      },
    ],
    [
      'negative packageSize',
      (body) => {
        body.items[0].packageSize = -1;
      },
    ],
    [
      'negative currentStock',
      (body) => {
        body.items[0].currentStock = -1;
      },
    ],
    [
      'negative dailyConsumption',
      (body) => {
        body.items[0].dailyConsumption = -1;
      },
    ],
    [
      'string currentStock',
      (body) => {
        body.items[0].currentStock = '18';
      },
    ],
    [
      'invalid nearestExpiryDate calendar date',
      (body) => {
        body.items[0].nearestExpiryDate = '2026-02-31';
      },
    ],
    [
      'numeric nearestExpiryDate',
      (body) => {
        body.items[0].nearestExpiryDate = 20261214;
      },
    ],
    [
      'string defaultShelfLifeDays',
      (body) => {
        body.items[0].defaultShelfLifeDays = '5';
      },
    ],
    [
      'negative defaultShelfLifeDays',
      (body) => {
        body.items[0].defaultShelfLifeDays = -1;
      },
    ],
    [
      'fractional defaultShelfLifeDays',
      (body) => {
        body.items[0].defaultShelfLifeDays = 1.5;
      },
    ],
    [
      'string daysRemaining',
      (body) => {
        body.items[0].daysRemaining = '4.5';
      },
    ],
    [
      'negative daysRemaining',
      (body) => {
        body.items[0].daysRemaining = -1;
      },
    ],
    [
      'empty summary name',
      (body) => {
        body.items[0].name = '';
      },
    ],
    [
      'empty supplierName',
      (body) => {
        body.items[0].supplierName = '';
      },
    ],
    [
      'non-array items',
      (body) => {
        body.items = {};
      },
    ],
  ])('rejects %s as a decode error', async (_label, mutate) => {
    const body = globalThis.structuredClone(populatedProductList);
    mutate(body);
    const fetchImpl = async () => validListResponse(body);
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await expect(listProducts()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });
});

describe('stock detail decode failures', () => {
  it.each([
    [
      'extra top-level field',
      (body) => {
        body.unexpected = true;
      },
    ],
    [
      'restricted purchaseBanner at top level',
      (body) => {
        body.purchaseBanner = {};
      },
    ],
    [
      'restricted recommendedOrderQuantity at top level',
      (body) => {
        body.recommendedOrderQuantity = 2;
      },
    ],
    [
      'missing batches',
      (body) => {
        delete body.batches;
      },
    ],
    [
      'missing recentMovements',
      (body) => {
        delete body.recentMovements;
      },
    ],
    [
      'missing supplier',
      (body) => {
        delete body.supplier;
      },
    ],
    [
      'detail id mismatch',
      (body) => {
        body.id = 43;
      },
    ],
    [
      'unsafe detail id',
      (body) => {
        body.id = 9007199254740992;
      },
    ],
    [
      'invalid detail category',
      (body) => {
        body.category = 'OTHER';
      },
    ],
    [
      'invalid detail unit',
      (body) => {
        body.unit = 'ML';
      },
    ],
    [
      'invalid detail status',
      (body) => {
        body.status = 'UNKNOWN';
      },
    ],
    [
      'negative detail currentStock',
      (body) => {
        body.currentStock = -1;
      },
    ],
    [
      'negative detail packageSize',
      (body) => {
        body.packageSize = -1;
      },
    ],
    [
      'negative detail dailyConsumption',
      (body) => {
        body.dailyConsumption = -1;
      },
    ],
    [
      'string detail daysRemaining',
      (body) => {
        body.daysRemaining = 'x';
      },
    ],
    [
      'negative detail daysRemaining',
      (body) => {
        body.daysRemaining = -1;
      },
    ],
    [
      'string detail defaultShelfLifeDays',
      (body) => {
        body.defaultShelfLifeDays = '5';
      },
    ],
    [
      'negative detail defaultShelfLifeDays',
      (body) => {
        body.defaultShelfLifeDays = -1;
      },
    ],
    [
      'fractional detail defaultShelfLifeDays',
      (body) => {
        body.defaultShelfLifeDays = 2.5;
      },
    ],
    [
      'empty detail name',
      (body) => {
        body.name = '';
      },
    ],
    [
      'extra supplier field',
      (body) => {
        body.supplier.unexpected = true;
      },
    ],
    [
      'restricted purchaseBanner in supplier',
      (body) => {
        body.supplier.purchaseBanner = {};
      },
    ],
    [
      'restricted recommendedOrderQuantity in supplier',
      (body) => {
        body.supplier.recommendedOrderQuantity = 2;
      },
    ],
    [
      'missing supplier name',
      (body) => {
        delete body.supplier.name;
      },
    ],
    [
      'unsafe supplier id',
      (body) => {
        body.supplier.id = 9007199254740992;
      },
    ],
    [
      'fractional supplier id',
      (body) => {
        body.supplier.id = 1.5;
      },
    ],
    [
      'negative deliveryDays',
      (body) => {
        body.supplier.deliveryDays = -1;
      },
    ],
    [
      'fractional deliveryDays',
      (body) => {
        body.supplier.deliveryDays = 1.5;
      },
    ],
    [
      'string deliveryDays',
      (body) => {
        body.supplier.deliveryDays = '2';
      },
    ],
    [
      'empty supplier name',
      (body) => {
        body.supplier.name = '';
      },
    ],
    [
      'extra batch field',
      (body) => {
        body.batches[0].unexpected = true;
      },
    ],
    [
      'restricted purchaseBanner in batch',
      (body) => {
        body.batches[0].purchaseBanner = {};
      },
    ],
    [
      'restricted recommendedOrderQuantity in batch',
      (body) => {
        body.batches[0].recommendedOrderQuantity = 2;
      },
    ],
    [
      'missing batch receivedDate',
      (body) => {
        delete body.batches[0].receivedDate;
      },
    ],
    [
      'invalid batch receivedDate',
      (body) => {
        body.batches[0].receivedDate = '2026-02-31';
      },
    ],
    [
      'invalid batch expiryDate',
      (body) => {
        body.batches[0].expiryDate = '2026-13-01';
      },
    ],
    [
      'numeric batch expiryDate',
      (body) => {
        body.batches[0].expiryDate = 20261214;
      },
    ],
    [
      'negative batch remainingQuantity',
      (body) => {
        body.batches[0].remainingQuantity = -1;
      },
    ],
    [
      'negative batch initialQuantity',
      (body) => {
        body.batches[0].initialQuantity = -1;
      },
    ],
    [
      'invalid batch status',
      (body) => {
        body.batches[0].status = 'UNKNOWN';
      },
    ],
    [
      'unsafe batch id',
      (body) => {
        body.batches[0].id = 9007199254740992;
      },
    ],
    [
      'extra movement field',
      (body) => {
        body.recentMovements[0].unexpected = true;
      },
    ],
    [
      'restricted purchaseBanner in movement',
      (body) => {
        body.recentMovements[0].purchaseBanner = {};
      },
    ],
    [
      'restricted recommendedOrderQuantity in movement',
      (body) => {
        body.recentMovements[0].recommendedOrderQuantity = 2;
      },
    ],
    [
      'missing movement performedBy',
      (body) => {
        delete body.recentMovements[0].performedBy;
      },
    ],
    [
      'invalid movement type',
      (body) => {
        body.recentMovements[0].type = 'TRANSFERRED';
      },
    ],
    [
      'invalid movement createdAt calendar date',
      (body) => {
        body.recentMovements[0].createdAt = '2026-02-31T08:00:00Z';
      },
    ],
    [
      'movement createdAt without T separator',
      (body) => {
        body.recentMovements[0].createdAt = '2026-12-11 08:00:00';
      },
    ],
    [
      'movement createdAt not a date',
      (body) => {
        body.recentMovements[0].createdAt = 'not-a-date';
      },
    ],
    [
      'negative movement quantity',
      (body) => {
        body.recentMovements[0].quantity = -1;
      },
    ],
    [
      'unsafe movement id',
      (body) => {
        body.recentMovements[0].id = 9007199254740992;
      },
    ],
    [
      'empty movement performedBy',
      (body) => {
        body.recentMovements[0].performedBy = '';
      },
    ],
    [
      'non-array batches',
      (body) => {
        body.batches = {};
      },
    ],
    [
      'non-array recentMovements',
      (body) => {
        body.recentMovements = 'none';
      },
    ],
  ])('rejects %s as a decode error', async (_label, mutate) => {
    const body = globalThis.structuredClone(productDetails[42]);
    mutate(body);
    // Keep the requested-id check meaningful: only the id-mismatch case
    // changes the id away from the requested 42 on purpose.
    const fetchImpl = async () => validDetailResponse(body);
    const request = createApiClient({ fetchImpl });
    const { getProduct } = createStockEndpoints(request);
    await expect(getProduct(42)).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });
});

describe('stock wire decode failures', () => {
  it('rejects a list response with the wrong Cache-Control', async () => {
    const fetchImpl = async () =>
      successResponse(populatedProductList, { cacheControl: 'public' });
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await expect(listProducts()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('rejects a list response without Cache-Control', async () => {
    const fetchImpl = async () =>
      successResponse(populatedProductList, { cacheControl: null });
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await expect(listProducts()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('rejects a detail response with the wrong Cache-Control', async () => {
    const fetchImpl = async () =>
      successResponse(productDetails[42], { cacheControl: 'public' });
    const request = createApiClient({ fetchImpl });
    const { getProduct } = createStockEndpoints(request);
    await expect(getProduct(42)).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('rejects a list response with the wrong media type', async () => {
    const fetchImpl = async () =>
      successResponse(populatedProductList, { contentType: 'text/plain' });
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await expect(listProducts()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('rejects a successful list response with a non-200 status', async () => {
    const fetchImpl = async () =>
      successResponse(populatedProductList, { status: 201 });
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await expect(listProducts()).rejects.toMatchObject({
      kind: 'decode',
      status: 201,
    });
  });

  it('rejects duplicate JSON members in a list response', async () => {
    const raw = '{"totalCount":6,"totalCount":6,"attentionCount":4,"items":[]}';
    const fetchImpl = async () => successResponse(raw, { raw: true });
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await expect(listProducts()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('rejects malformed JSON in a list response', async () => {
    const fetchImpl = async () => successResponse('{not json', { raw: true });
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await expect(listProducts()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('rejects invalid UTF-8 in a list response', async () => {
    const fetchImpl = async () =>
      new globalThis.Response(new Uint8Array([0xff, 0xfe, 0xfd]), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      });
    const request = createApiClient({ fetchImpl });
    const { listProducts } = createStockEndpoints(request);
    await expect(listProducts()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });
});
