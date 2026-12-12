// @vitest-environment node
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '../../src/api/client.js';
import { createProductAdminEndpoints } from '../../src/api/productAdminEndpoints.js';
import { createStockEndpoints } from '../../src/api/stockEndpoints.js';
import {
  createAuthHandlers,
  sessionCookieName,
} from '../../src/api/mocks/authHandlers.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import { createProductAdminHandlers } from '../../src/api/mocks/productAdminHandlers.js';
import { createMockInventory } from '../../src/api/mocks/receiptHandlers.js';
import { createStockHandlers } from '../../src/api/mocks/stockHandlers.js';
import { createMockBrowser, server } from '../fixtures/mswServer.js';

const origin = 'https://products-fixture.test';
const draft = {
  name: 'Тестовий продукт',
  category: 'GROCERY',
  unit: 'PCS',
  supplierId: 1,
  packageSize: 1,
  initialDailyConsumption: 0,
};

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup() {
  const scenario = createAuthScenario();
  const inventory = createMockInventory();
  server.use(
    ...createAuthHandlers(scenario, { origin }),
    ...createProductAdminHandlers(scenario, { origin, inventory }),
    ...createStockHandlers(scenario, { origin, inventory }),
  );
  return {
    inventory,
    open(role) {
      const jar = createMockBrowser(
        origin,
        role ? { [sessionCookieName]: scenario.initialize(role) } : {},
      );
      const fetchImpl = vi.fn(jar.fetch);
      const client = createApiClient({ fetchImpl });
      return {
        fetchImpl,
        client,
        admin: createProductAdminEndpoints(client),
        stock: createStockEndpoints(client),
      };
    },
  };
}

test('requires a session, Owner role and proof while preserving Employee reads', async () => {
  const { inventory, open } = setup();
  const original = globalThis.structuredClone(inventory);
  const visitor = open();
  const employee = open('Employee');
  const owner = open('Owner');
  await expect(visitor.admin.listSuppliers()).rejects.toMatchObject({
    status: 401,
  });
  await expect(employee.admin.listSuppliers()).rejects.toMatchObject({
    status: 403,
  });
  await expect(employee.admin.createProduct(draft)).rejects.toMatchObject({
    status: 403,
    code: 'FORBIDDEN',
  });
  await expect(
    owner.client('/api/products', { method: 'POST' }),
  ).rejects.toMatchObject({ status: 403, code: 'CSRF_REJECTED' });
  expect((await employee.stock.listProducts()).totalCount).toBe(
    original.products.length,
  );
  expect(inventory).toEqual(original);
});

test('rejects invalid fields and stale suppliers before a corrected zero-stock creation', async () => {
  const { inventory, open } = setup();
  const original = globalThis.structuredClone(inventory);
  const { admin, stock, fetchImpl } = open('Owner');
  const suppliers = await admin.listSuppliers();
  expect(suppliers).toEqual(original.suppliers);
  expect(suppliers[0]).toMatchObject({
    id: 1,
    phone: '+380442010001',
    deliveryNote: null,
  });
  await expect(
    admin.createProduct({ ...draft, packageSize: 0 }),
  ).rejects.toMatchObject({
    status: 422,
    fieldErrors: { packageSize: 'Введіть число від 0,001.' },
  });
  await expect(
    admin.createProduct({ ...draft, supplierId: 999 }),
  ).rejects.toMatchObject({ status: 404 });
  expect(inventory).toEqual(original);

  const product = await admin.createProduct(draft);
  expect(product).toMatchObject({
    name: draft.name,
    currentStock: 0,
    dailyConsumption: 0,
  });
  expect(product).not.toHaveProperty('defaultShelfLifeDays');
  expect((await stock.listProducts({ search: draft.name })).items).toEqual([
    product,
  ]);
  expect(await stock.getProduct(product.id)).toMatchObject({
    batches: [],
    recentMovements: [],
    supplier: {
      id: suppliers[0].id,
      name: suppliers[0].name,
      deliveryDays: suppliers[0].deliveryDays,
    },
  });
  expect(createMockInventory()).toEqual(original);
  expect(
    fetchImpl.mock.calls.filter(([url]) => url === '/api/auth/csrf'),
  ).toHaveLength(1);
  expect(
    fetchImpl.mock.calls.filter(([, options]) => options.method === 'POST'),
  ).toHaveLength(3);
});

test('maps known request fields from a 422 with a product-specific code', async () => {
  const { inventory, open } = setup();
  const original = globalThis.structuredClone(inventory);
  server.use(
    http.post(`${origin}/api/products`, () =>
      HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Product rejected',
          status: 422,
          code: 'PRODUCT_FIELDS_INVALID',
          fieldErrors: {
            packageSize: ['INVALID_PACKAGE_SIZE'],
            initialDailyConsumption: ['INVALID_CONSUMPTION'],
            currentStock: ['INVALID_STOCK'],
          },
        },
        {
          status: 422,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    ),
  );

  const submission = open('Owner').admin.createProduct(draft);
  await expect(submission).rejects.toHaveProperty('status', 422);
  await expect(submission).rejects.toHaveProperty('fieldErrors', {
    packageSize: 'Введіть число від 0,001.',
    initialDailyConsumption: 'Введіть число від 0.',
  });
  expect(inventory).toEqual(original);
});

test.each([
  ['/api/products', 'POST', true],
  ['/api/products?', 'POST', false],
  ['/api/products?debug=1', 'POST', false],
  ['/api/products/', 'POST', false],
  ['/api/products/1', 'POST', false],
  ['https://foreign.test/api/products', 'POST', false],
  ['/api/products', 'GET', false],
  ['/api/products', 'PUT', false],
  ['/api/suppliers', 'POST', false],
])('scopes proof for %s %s', async (url, method, withProof) => {
  const fetchImpl = vi.fn(
    async () => new globalThis.Response(null, { status: 204 }),
  );
  const client = createApiClient({ fetchImpl });
  const response = client(url, { method }, { protectedWrite: true });
  if (withProof) {
    await expect(response).rejects.toMatchObject({ beforeDispatch: true });
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/auth/csrf');
  } else {
    await response;
    expect(fetchImpl.mock.calls[0][0]).toBe(url);
    expect(fetchImpl.mock.calls[0][1].headers.has('X-XSRF-TOKEN')).toBe(false);
  }
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test.each([200, 201])(
  'treats an unexpected %s response as unconfirmed',
  async (status) => {
    const { fetchImpl } = setup().open('Owner');
    const transport = vi.fn((url, options) =>
      url === '/api/products'
        ? Promise.resolve(globalThis.Response.json({}, { status }))
        : fetchImpl(url, options),
    );
    const admin = createProductAdminEndpoints(
      createApiClient({ fetchImpl: transport }),
    );
    await expect(admin.createProduct(draft)).rejects.toMatchObject({
      kind: 'decode',
    });
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      '/api/auth/csrf',
      '/api/products',
    ]);
  },
);

test.each([307, 308])(
  'treats a %s redirect as an uncertain creation without a follow-up write',
  async (status) => {
    const { inventory, open } = setup();
    const original = globalThis.structuredClone(inventory);
    const create = vi.fn(() =>
      HttpResponse.redirect(`${origin}/redirected`, status),
    );
    const redirected = vi.fn(() => HttpResponse.json({}, { status: 201 }));
    server.use(
      http.post(`${origin}/api/products`, create),
      http.post(`${origin}/redirected`, redirected),
    );

    const { admin, fetchImpl } = open('Owner');
    await expect(admin.createProduct(draft)).rejects.toMatchObject({
      kind: 'transport',
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(redirected).not.toHaveBeenCalled();
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      '/api/auth/csrf',
      '/api/products',
    ]);
    expect(inventory).toEqual(original);
  },
);
