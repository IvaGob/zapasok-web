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
import { buildPurchasePlan } from '../../src/api/mocks/purchaseHandlers.js';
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

const editDraftFor = (product) => ({
  name: product.name,
  category: product.category,
  unit: product.unit,
  supplierId: product.supplierId,
  packageSize: product.packageSize,
  initialDailyConsumption: product.dailyConsumption,
  ...(product.defaultShelfLifeDays != null
    ? { defaultShelfLifeDays: product.defaultShelfLifeDays }
    : {}),
});

test.each([
  ['/api/products/42', 'PUT', true],
  ['/api/products/42?debug=1', 'PUT', false],
  ['/api/products/42/', 'PUT', false],
  ['/api/products/42/extra', 'PUT', false],
  ['/api/products/0042', 'PUT', false],
  ['/api/products/0', 'PUT', false],
  ['/api/products/+42', 'PUT', false],
  ['/api/products/4/2', 'PUT', false],
  ['https://foreign.test/api/products/42', 'PUT', false],
  ['/api/products/42', 'POST', false],
  ['/api/products/42', 'PATCH', false],
  ['/api/products/42', 'GET', false],
])('scopes update proof for %s %s', async (url, method, withProof) => {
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

test('requires Owner and proof for updates without mutating inventory', async () => {
  const { inventory, open } = setup();
  const original = globalThis.structuredClone(inventory);
  const employee = open('Employee');
  const owner = open('Owner');
  const product = inventory.products.find(({ id }) => id === 42);
  await expect(
    employee.admin.updateProduct(42, editDraftFor(product)),
  ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  await expect(
    owner.client('/api/products/42', { method: 'PUT' }),
  ).rejects.toMatchObject({ status: 403, code: 'CSRF_REJECTED' });
  expect(inventory).toEqual(original);
});

test('updates a seeded stocked product while preserving balances, batches and history', async () => {
  const { inventory, open } = setup();
  const { admin, stock } = open('Owner');
  const before = inventory.products.find(({ id }) => id === 42);
  const detailBefore = inventory.details[42];
  const supplier = await admin.updateProduct(42, {
    ...editDraftFor(before),
    unit: 'PCS',
    supplierId: 2,
    defaultShelfLifeDays: undefined,
  });
  expect(supplier).toMatchObject({
    id: 42,
    currentStock: 18,
    unit: 'PCS',
    supplierId: 2,
    supplierName: 'Кава Плюс',
  });
  expect(supplier).not.toHaveProperty('defaultShelfLifeDays');
  const listed = (await stock.listProducts({ search: 'Молоко' })).items.find(
    (item) => item.id === 42,
  );
  expect(listed).toEqual(supplier);
  const detail = await stock.getProduct(42);
  expect(detail).toMatchObject({
    id: 42,
    currentStock: 18,
    unit: 'PCS',
    supplier: { id: 2, name: 'Кава Плюс', deliveryDays: 3 },
    batches: detailBefore.batches,
    recentMovements: detailBefore.recentMovements,
  });
  expect(detail).not.toHaveProperty('defaultShelfLifeDays');
  expect(detail.batches.map(({ id }) => id)).toEqual([4201, 4202]);
  expect(detail.recentMovements.map(({ id }) => id)).toEqual([
    9003, 9002, 9001,
  ]);
});

test('submits unchanged values and zero consumption without inventing a shelf life', async () => {
  const { inventory, open } = setup();
  const { admin, stock } = open('Owner');
  const product15 = inventory.products.find(({ id }) => id === 15);
  const unchanged = await admin.updateProduct(15, editDraftFor(product15));
  expect(unchanged).toMatchObject({
    id: 15,
    dailyConsumption: 0,
    daysRemaining: 0,
    currentStock: product15.currentStock,
    defaultShelfLifeDays: 365,
  });
  const product14 = inventory.products.find(({ id }) => id === 14);
  const updated14 = await admin.updateProduct(14, editDraftFor(product14));
  expect(updated14).not.toHaveProperty('defaultShelfLifeDays');
  expect(await stock.getProduct(14)).not.toHaveProperty('defaultShelfLifeDays');
});

test('rejects stale product and supplier references without mutation', async () => {
  const { inventory, open } = setup();
  const original = globalThis.structuredClone(inventory);
  const { admin } = open('Owner');
  const product = inventory.products.find(({ id }) => id === 42);
  await expect(
    admin.updateProduct(999, editDraftFor(product)),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    admin.updateProduct(42, { ...editDraftFor(product), supplierId: 999 }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    admin.updateProduct(42, { ...editDraftFor(product), packageSize: 0 }),
  ).rejects.toMatchObject({ status: 422 });
  expect(inventory).toEqual(original);
});

test('treats a mismatched update id as an unconfirmed decode result', async () => {
  const { inventory, open } = setup();
  server.use(
    http.put(`${origin}/api/products/42`, async ({ request }) => {
      const draftBody = await request.json();
      return HttpResponse.json(
        {
          ...inventory.products.find(({ id }) => id === 42),
          ...draftBody,
          id: 43,
          dailyConsumption: draftBody.initialDailyConsumption,
        },
        { status: 200 },
      );
    }),
  );
  const product = inventory.products.find(({ id }) => id === 42);
  await expect(
    open('Owner').admin.updateProduct(42, editDraftFor(product)),
  ).rejects.toMatchObject({ kind: 'decode' });
});

test('keeps Today and Purchase reads consistent after a matched product edit', async () => {
  const { inventory, open } = setup();
  const { admin, stock } = open('Owner');
  const before14 = inventory.products.find(({ id }) => id === 14);
  await admin.updateProduct(14, {
    ...editDraftFor(before14),
    initialDailyConsumption: 6,
    name: 'Борошно пшеничне нове',
  });
  const today = inventory.today;
  const matched = today.lowStock.find(({ productName }) =>
    productName.startsWith('Борошно'),
  );
  expect(matched).toMatchObject({
    productId: 14,
    productName: 'Борошно пшеничне нове',
    status: 'LOW',
  });
  expect(matched.daysRemaining).toBeCloseTo(20 / 6);
  expect(today.summary.lowStockCount).toBe(today.lowStock.length);
  expect(
    inventory.today.lowStock.find(({ productId }) => productId === 15),
  ).toMatchObject({
    productName: 'Цукор білий',
    status: 'LOW',
  });
  expect(today.purchaseBanner.urgentNotice).toMatchObject({
    productId: 14,
    productName: 'Борошно пшеничне нове',
  });
  expect(today.purchaseBanner.urgentNotice.daysRemaining).toBeCloseTo(20 / 6);
  expect((await stock.getProduct(14)).recentMovements).toHaveLength(1);
  const plan = buildPurchasePlan(inventory);
  expect(plan.suppliers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        supplierId: 3,
        items: expect.arrayContaining([
          expect.objectContaining({
            productId: 14,
            productName: 'Борошно пшеничне нове',
            quantity: 25,
          }),
        ]),
      }),
    ]),
  );
});

test('independent check: create then edit a seeded stocked product and compare after refresh', async () => {
  const { open } = setup();
  const { admin, stock } = open('Owner');
  const suppliers = await admin.listSuppliers();
  const created = await admin.createProduct({
    ...draft,
    supplierId: suppliers[1].id,
  });
  expect((await stock.listProducts({ search: draft.name })).items).toEqual([
    created,
  ]);
  expect(await stock.getProduct(created.id)).toMatchObject({
    id: created.id,
    currentStock: 0,
    supplier: { id: suppliers[1].id },
  });
  const seeded42 = (await stock.listProducts({ search: 'Молоко' })).items.find(
    (item) => item.id === 42,
  );
  const edited = await admin.updateProduct(42, {
    ...editDraftFor(seeded42),
    category: 'GROCERY',
    packageSize: 2,
    defaultShelfLifeDays: 9,
  });
  const refreshed = (await stock.listProducts({ search: 'Молоко' })).items.find(
    (item) => item.id === 42,
  );
  expect(refreshed).toEqual(edited);
  const detail = await stock.getProduct(42);
  expect(detail).toMatchObject({
    id: 42,
    category: 'GROCERY',
    packageSize: 2,
    defaultShelfLifeDays: 9,
    currentStock: 18,
  });
  expect(detail.batches.map(({ id }) => id)).toEqual([4201, 4202]);
  expect(detail.recentMovements.map(({ id }) => id)).toEqual([
    9003, 9002, 9001,
  ]);
});
