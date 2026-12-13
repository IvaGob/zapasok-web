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
    scenario,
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
  ['/api/suppliers', 'POST', true],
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

test('archives a stocked product while retaining balances, batches and history', async () => {
  const { inventory, open } = setup();
  const { admin, stock } = open('Owner');
  const target = inventory.products.find(({ id }) => id === 14);
  const productBefore = globalThis.structuredClone(target);
  const detailBefore = globalThis.structuredClone(inventory.details[14]);
  const beforeList = await stock.listProducts();
  const archived = await admin.archiveProduct(14);
  expect(archived).toBeNull();
  expect(inventory.archivedProductIds.has(14)).toBe(true);
  expect(target).toEqual(productBefore);
  expect(inventory.details[14]).toEqual(detailBefore);
  expect(detailBefore.batches.map(({ id }) => id)).toEqual([1401]);
  expect(detailBefore.recentMovements.map(({ id }) => id)).toEqual([9101]);
  const afterList = await stock.listProducts();
  expect(afterList.items.map(({ id }) => id)).not.toContain(14);
  expect(afterList.totalCount).toBe(beforeList.totalCount - 1);
  expect(afterList.attentionCount).toBe(beforeList.attentionCount - 1);
  expect(afterList.items).toHaveLength(beforeList.items.length - 1);
  await expect(stock.getProduct(14)).rejects.toMatchObject({ status: 404 });
  await expect(admin.archiveProduct(14)).rejects.toMatchObject({ status: 404 });
  await expect(
    admin.updateProduct(14, editDraftFor(target)),
  ).rejects.toMatchObject({
    status: 404,
  });
  expect(target).toEqual(productBefore);
  expect(inventory.details[14]).toEqual(detailBefore);
});

test('requires Owner and proof for archive without mutating inventory', async () => {
  const { inventory, open } = setup();
  const original = globalThis.structuredClone(inventory);
  const visitor = open();
  const employee = open('Employee');
  const owner = open('Owner');
  await expect(visitor.admin.archiveProduct(14)).rejects.toMatchObject({
    status: 401,
  });
  await expect(employee.admin.archiveProduct(14)).rejects.toMatchObject({
    status: 403,
    code: 'FORBIDDEN',
  });
  await expect(
    owner.client('/api/products/14', { method: 'DELETE' }),
  ).rejects.toMatchObject({ status: 403, code: 'CSRF_REJECTED' });
  expect(inventory).toEqual(original);
  expect(inventory.archivedProductIds.has(14)).toBe(false);
});

test.each([
  ['/api/products/14', 'DELETE', true],
  ['/api/products/14?debug=1', 'DELETE', false],
  ['/api/products/14/', 'DELETE', false],
  ['/api/products/14/extra', 'DELETE', false],
  ['/api/products/014', 'DELETE', false],
  ['/api/products/0', 'DELETE', false],
  ['/api/products/+14', 'DELETE', false],
  ['/api/products/1/4', 'DELETE', false],
  ['https://foreign.test/api/products/14', 'DELETE', false],
  ['/api/products/14', 'POST', false],
  ['/api/products/14', 'PATCH', false],
  ['/api/products/14', 'GET', false],
])('scopes archive proof for %s %s', async (url, method, withProof) => {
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

test('does not confirm archive from a non-empty or non-204 success', async () => {
  const { inventory, open } = setup();
  const before = globalThis.structuredClone(inventory);
  // A real Response cannot carry a body with status 204, so serve an
  // unexpected 200 instead and prove the success is not confirmed.
  server.use(
    http.delete(`${origin}/api/products/14`, async () => {
      return HttpResponse.text('archived', { status: 200 });
    }),
  );
  const { admin } = open('Owner');
  await expect(admin.archiveProduct(14)).rejects.toMatchObject({
    status: 200,
    kind: 'decode',
  });

  // A non-empty 204 delivered through a stub fetch proves the strict
  // byte-length check itself: the success must be rejected, not confirmed.
  const bytes = new globalThis.TextEncoder().encode('archived');
  const stubFetch = async (url, options) => {
    if (url === '/api/auth/csrf') {
      return new globalThis.Response(
        JSON.stringify({ token: 'stub-proof-token' }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    }
    expect(options.method).toBe('DELETE');
    expect(new globalThis.Headers(options.headers).get('X-XSRF-TOKEN')).toBe(
      'stub-proof-token',
    );
    return {
      ok: true,
      status: 204,
      headers: new globalThis.Headers(),
      arrayBuffer: async () => bytes.buffer,
      text: async () => 'archived',
    };
  };
  const client = createApiClient({ fetchImpl: stubFetch });
  const stubbedAdmin = createProductAdminEndpoints(client);
  await expect(stubbedAdmin.archiveProduct(14)).rejects.toMatchObject({
    status: 204,
    kind: 'decode',
  });
  expect(inventory).toEqual(before);
  expect(inventory.archivedProductIds.has(14)).toBe(false);
});

test('excludes an archived product from Receipt targets without mutating inventory', async () => {
  const { createReceiptEndpoints } =
    await import('../../src/api/receiptEndpoints.js');
  const { createReceiptHandlers } =
    await import('../../src/api/mocks/receiptHandlers.js');
  const { inventory, scenario, open } = setup();
  server.use(...createReceiptHandlers(scenario, { origin, inventory }));
  const { admin, client } = open('Owner');
  const receipts = createReceiptEndpoints(client);
  const draft = {
    productId: 14,
    quantity: 30,
    receivedDate: '2026-12-12',
    expiryDate: '2027-01-12',
  };
  await admin.archiveProduct(14);
  const before = globalThis.structuredClone(inventory);
  await expect(receipts.createReceipt(draft)).rejects.toMatchObject({
    status: 404,
  });
  expect(inventory).toEqual(before);
});

test('excludes an archived product from Shift targets without mutating inventory', async () => {
  const { createShiftEndpoints } =
    await import('../../src/api/shiftEndpoints.js');
  const { createShiftHandlers } =
    await import('../../src/api/mocks/shiftHandlers.js');
  const { inventory, scenario, open } = setup();
  server.use(...createShiftHandlers(scenario, { origin, inventory }));
  const { admin, client } = open('Owner');
  const shift = createShiftEndpoints(client);
  await admin.archiveProduct(14);
  const before = globalThis.structuredClone(inventory);
  await expect(
    shift.closeShift({
      items: [{ productId: 14, usedQuantity: 1, spoiledQuantity: 0 }],
    }),
  ).rejects.toMatchObject({ status: 404 });
  expect(inventory).toEqual(before);
});

test('removes only matching Today entries when a stocked product is archived', async () => {
  const { createTodayEndpoints } =
    await import('../../src/api/todayEndpoints.js');
  const { createTodayHandlers } =
    await import('../../src/api/mocks/todayHandlers.js');
  const { inventory, scenario, open } = setup();
  server.use(...createTodayHandlers(scenario, { origin, inventory }));
  const { admin, client } = open('Owner');
  const today = createTodayEndpoints(client);
  const before = await today.getToday();
  expect(before.alertsCount).toBe(5);
  expect(before.summary).toMatchObject({
    expiringTodayCount: 2,
    useFirstCount: 1,
    lowStockCount: 2,
  });

  await admin.archiveProduct(14);
  const afterFlour = await today.getToday();
  expect(afterFlour.lowStock.map(({ productId }) => productId)).toEqual([15]);
  expect(afterFlour.lowStock[0].productName).toBe('Цукор білий');
  expect(afterFlour.summary.lowStockCount).toBe(1);
  expect(afterFlour.alertsCount).toBe(4);
  expect(afterFlour.purchaseBanner.urgentNotice).toBeUndefined();
  expect(afterFlour.consumptionChart).toBeUndefined();
  expect(afterFlour.expiringToday).toEqual(before.expiringToday);
  expect(afterFlour.useFirst).toEqual(before.useFirst);

  // Today reuses ids with different names: archiving stock id 11
  // «Сир твердий» must not remove the Today entry for
  // id 11 «Молоко пастеризоване».
  await admin.archiveProduct(11);
  const afterCheese = await today.getToday();
  expect(
    afterCheese.expiringToday.map(({ productName }) => productName),
  ).toContain('Молоко пастеризоване');
  expect(afterCheese.summary).toEqual(afterFlour.summary);
  expect(afterCheese.alertsCount).toBe(afterFlour.alertsCount);
  expect(afterCheese.lowStock).toEqual(afterFlour.lowStock);
});

test('excludes an archived product from Purchase groups and CSV', async () => {
  const { createPurchaseHandlers } =
    await import('../../src/api/mocks/purchaseHandlers.js');
  const { inventory, scenario, open } = setup();
  server.use(...createPurchaseHandlers(scenario, { origin, inventory }));
  const { admin, fetchImpl } = open('Owner');

  const planBefore = buildPurchasePlan(inventory);
  const flourBefore = planBefore.suppliers
    .flatMap(({ items }) => items)
    .find(({ productId }) => productId === 14);
  expect(flourBefore).toBeTruthy();
  const responseBefore = await fetchImpl(`${origin}/api/purchase/csv`, {
    method: 'GET',
    credentials: 'include',
  });
  const csvBefore = await responseBefore.text();
  expect(csvBefore).toContain('Борошно пшеничне');

  await admin.archiveProduct(14);

  const planAfter = buildPurchasePlan(inventory);
  expect(planAfter.itemsCount).toBe(planBefore.itemsCount - 1);
  expect(
    planAfter.suppliers
      .flatMap(({ items }) => items)
      .map(({ productId }) => productId),
  ).not.toContain(14);
  const responseAfter = await fetchImpl(`${origin}/api/purchase/csv`, {
    method: 'GET',
    credentials: 'include',
  });
  const csvAfter = await responseAfter.text();
  expect(csvAfter).not.toContain('Борошно пшеничне');
  const unrelated = planBefore.suppliers
    .flatMap(({ items }) => items)
    .find(({ productId }) => productId !== 14);
  expect(csvAfter).toContain(unrelated.productName);
});

test('excludes an archived supplier from product choices and writes', async () => {
  const { createSupplierAdminHandlers } =
    await import('../../src/api/mocks/supplierAdminHandlers.js');
  const { createSupplierAdminEndpoints } =
    await import('../../src/api/supplierAdminEndpoints.js');
  const { inventory, scenario, open } = setup();
  server.use(...createSupplierAdminHandlers(scenario, { origin, inventory }));
  const { admin, client } = open('Owner');
  const suppliers = createSupplierAdminEndpoints(client);
  const beforeList = await admin.listSuppliers();
  await expect(suppliers.archiveSupplier(5)).resolves.toBeNull();
  expect(inventory.archivedSupplierIds.has(5)).toBe(true);
  const afterList = await admin.listSuppliers();
  expect(afterList.map(({ id }) => id)).not.toContain(5);
  expect(afterList).toEqual(beforeList.filter(({ id }) => id !== 5));
  const beforeWrites = globalThis.structuredClone(inventory);
  await expect(
    admin.createProduct({ ...draft, supplierId: 5 }),
  ).rejects.toMatchObject({ status: 404 });
  const product14 = inventory.products.find(({ id }) => id === 14);
  await expect(
    admin.updateProduct(14, {
      ...editDraftFor(product14),
      supplierId: 5,
    }),
  ).rejects.toMatchObject({ status: 404 });
  expect(inventory).toEqual(beforeWrites);
});

test('excludes a supplier of only archived products from product writes', async () => {
  const { createSupplierAdminHandlers } =
    await import('../../src/api/mocks/supplierAdminHandlers.js');
  const { createSupplierAdminEndpoints } =
    await import('../../src/api/supplierAdminEndpoints.js');
  const { inventory, scenario, open } = setup();
  server.use(...createSupplierAdminHandlers(scenario, { origin, inventory }));
  const { admin, client } = open('Owner');
  const suppliers = createSupplierAdminEndpoints(client);
  await admin.archiveProduct(15);
  await expect(suppliers.archiveSupplier(4)).resolves.toBeNull();
  const listed = await admin.listSuppliers();
  expect(listed.map(({ id }) => id)).not.toContain(4);
  const beforeWrites = globalThis.structuredClone(inventory);
  await expect(
    admin.createProduct({ ...draft, supplierId: 4 }),
  ).rejects.toMatchObject({ status: 404 });
  expect(inventory).toEqual(beforeWrites);
});
