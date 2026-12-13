// @vitest-environment node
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
import { createReceiptEndpoints } from '../../src/api/receiptEndpoints.js';
import { createStockEndpoints } from '../../src/api/stockEndpoints.js';
import { createTodayEndpoints } from '../../src/api/todayEndpoints.js';
import { createSupplierAdminEndpoints } from '../../src/api/supplierAdminEndpoints.js';
import {
  createAuthHandlers,
  sessionCookieName,
} from '../../src/api/mocks/authHandlers.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import {
  createMockInventory,
  createReceiptHandlers,
} from '../../src/api/mocks/receiptHandlers.js';
import {
  createStockHandlers,
  populatedProducts,
} from '../../src/api/mocks/stockHandlers.js';
import { createTodayHandlers } from '../../src/api/mocks/todayHandlers.js';
import { createSupplierAdminHandlers } from '../../src/api/mocks/supplierAdminHandlers.js';
import { createMockBrowser, server } from '../fixtures/mswServer.js';

const origin = 'https://receipt-fixture.test';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup({ adjustInventory } = {}) {
  let time = Date.UTC(2026, 11, 11);
  let id = 0;
  const scenario = createAuthScenario({
    now: () => time,
    nextId: () => `opaque-fixture-${++id}`,
  });
  const inventory = createMockInventory();
  if (adjustInventory) adjustInventory(inventory);
  server.use(
    ...createAuthHandlers(scenario, { origin }),
    ...createTodayHandlers(scenario, { origin, inventory }),
    ...createStockHandlers(scenario, { origin, inventory }),
    ...createReceiptHandlers(scenario, { origin, inventory }),
    ...createSupplierAdminHandlers(scenario, { origin, inventory }),
  );
  const onUnauthorized = vi.fn();

  function open(role = 'Owner') {
    const sessionId = scenario.initialize(role);
    const jar = createMockBrowser(origin, { [sessionCookieName]: sessionId });
    const request = createApiClient({
      fetchImpl: jar.fetch,
      onUnauthorized,
    });
    return {
      jar,
      receipts: createReceiptEndpoints(request),
      stock: createStockEndpoints(request),
      suppliers: createSupplierAdminEndpoints(request),
      today: createTodayEndpoints(request),
    };
  }

  async function rawPost(jar, body, { token, raw = false } = {}) {
    if (token === undefined) {
      const csrf = await jar.fetch(`${origin}/api/auth/csrf`, {
        credentials: 'include',
      });
      token = csrf.ok ? (await csrf.json()).token : undefined;
    }
    return jar.fetch(`${origin}/api/receipts`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'X-XSRF-TOKEN': token } : {}),
      },
      body: raw ? body : JSON.stringify(body),
    });
  }

  return { scenario, inventory, open, rawPost, onUnauthorized };
}

async function captureError(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected promise to reject');
}

async function snapshot({ stock, today }, productId) {
  return {
    list: await stock.listProducts(),
    detail: await stock.getProduct(productId),
    today: await today.getToday(),
  };
}

describe('session-aware receipt mock handlers', () => {
  it('commits one ordered batch and movement and reflects it in stock and today reads', async () => {
    const { open } = setup();
    const owner = open('Owner');

    const confirmation = await owner.receipts.createReceipt({
      productId: 14,
      quantity: 30,
      receivedDate: '2026-12-12',
      expiryDate: '2027-01-12',
    });
    expect(confirmation).toEqual({
      batchId: 4203,
      movementId: 9102,
      productId: 14,
      newStock: 50,
      daysRemaining: 5,
      status: 'OK',
    });

    const detail = await owner.stock.getProduct(14);
    expect(detail.currentStock).toBe(50);
    expect(detail.daysRemaining).toBe(5);
    expect(detail.status).toBe('OK');
    expect(detail.batches).toEqual([
      {
        id: 4203,
        receivedDate: '2026-12-12',
        expiryDate: '2027-01-12',
        remainingQuantity: 30,
        initialQuantity: 30,
        status: 'OK',
      },
      {
        id: 1401,
        receivedDate: '2026-11-20',
        expiryDate: null,
        remainingQuantity: 20,
        initialQuantity: 25,
        status: 'OK',
      },
    ]);
    expect(detail.recentMovements).toHaveLength(2);
    expect(detail.recentMovements[0]).toEqual({
      id: 9102,
      type: 'RECEIVED',
      quantity: 30,
      createdAt: '2026-12-12T09:00:00+02:00',
      performedBy: 'owner.fixture',
    });
    expect(detail.recentMovements[1].id).toBe(9101);

    const list = await owner.stock.listProducts();
    const flour = list.items.find((item) => item.id === 14);
    expect(flour.currentStock).toBe(50);
    expect(flour.daysRemaining).toBe(5);
    expect(flour.status).toBe('OK');
    expect(flour.nearestExpiryDate).toBe('2027-01-12');
    expect(list.totalCount).toBe(6);
    expect(list.attentionCount).toBe(3);

    const today = await owner.today.getToday();
    expect(today.lowStock.map((alert) => alert.productId)).toEqual([15]);
    expect(today.lowStock[0].productName).toBe('Цукор білий');
    expect(today.alertsCount).toBe(4);
    expect(today.summary).toEqual({
      expiringTodayCount: 2,
      useFirstCount: 1,
      lowStockCount: 1,
      totalProductsCount: 25,
    });
    expect(today.purchaseBanner).toEqual({ suppliersCount: 2, itemsCount: 5 });
    expect(today.expiringToday.map((alert) => alert.productId)).toEqual([
      11, 12,
    ]);
    expect(today.expiringToday[0].productName).toBe('Молоко пастеризоване');
    expect(today.useFirst).toEqual([
      expect.objectContaining({
        productId: 13,
        productName: 'Йогурт натуральний',
      }),
    ]);

    const employee = open('Employee');
    const employeeToday = await employee.today.getToday();
    expect(employeeToday.purchaseBanner).toBeUndefined();
    for (const alert of employeeToday.lowStock) {
      expect(alert).not.toHaveProperty('recommendedOrderQuantity');
    }
  });

  it('proves SC-004: a controlled 3 kg product receiving 10 kg shows 13 kg on the next reads', async () => {
    const { open } = setup({
      adjustInventory(inventory) {
        const coffee = inventory.products.find((item) => item.id === 13);
        coffee.currentStock = 3;
        coffee.daysRemaining = 3;
        coffee.status = 'LOW';
      },
    });
    const owner = open('Owner');

    const before = await captureError(owner.stock.getProduct(13));
    expect(before.status).toBe(404);

    const confirmation = await owner.receipts.createReceipt({
      productId: 13,
      quantity: 10,
      receivedDate: '2026-12-12',
    });
    expect(confirmation).toMatchObject({
      productId: 13,
      newStock: 13,
      daysRemaining: 13,
      status: 'OK',
    });

    const detail = await owner.stock.getProduct(13);
    expect(detail.currentStock).toBe(13);
    expect(detail.status).toBe('OK');
    expect(detail.batches).toEqual([
      expect.objectContaining({
        id: confirmation.batchId,
        remainingQuantity: 10,
        initialQuantity: 10,
        expiryDate: null,
        status: 'OK',
      }),
    ]);
    expect(detail.recentMovements).toEqual([
      expect.objectContaining({
        id: confirmation.movementId,
        type: 'RECEIVED',
        quantity: 10,
      }),
    ]);

    const list = await owner.stock.listProducts();
    expect(list.items.find((item) => item.id === 13).currentStock).toBe(13);

    const today = await owner.today.getToday();
    expect(today.useFirst).toEqual([
      expect.objectContaining({
        productId: 13,
        productName: 'Йогурт натуральний',
        batchId: 103,
      }),
    ]);
  });

  it('records an employee receipt for milk, matching list, detail and confirmation', async () => {
    const { open } = setup();
    const employee = open('Employee');

    const confirmation = await employee.receipts.createReceipt({
      productId: 42,
      quantity: 2,
      receivedDate: '2026-12-12',
      expiryDate: '2026-12-20',
    });
    expect(confirmation).toMatchObject({
      productId: 42,
      newStock: 20,
      daysRemaining: 5,
      status: 'OK',
    });

    const detail = await employee.stock.getProduct(42);
    expect(detail.batches.map((batch) => batch.id)).toEqual([4201, 4203, 4202]);
    expect(detail.batches[1]).toMatchObject({
      expiryDate: '2026-12-20',
      remainingQuantity: 2,
      initialQuantity: 2,
    });
    expect(detail.recentMovements[0]).toMatchObject({
      id: confirmation.movementId,
      type: 'RECEIVED',
      quantity: 2,
      performedBy: 'employee.fixture',
    });

    const list = await employee.stock.listProducts();
    const milk = list.items.find((item) => item.id === 42);
    expect(milk.currentStock).toBe(detail.currentStock);
    expect(milk.daysRemaining).toBe(detail.daysRemaining);
    expect(milk.status).toBe(detail.status);
    expect(milk.nearestExpiryDate).toBe('2026-12-14');
  });

  it('keeps a still-low flour in today low stock with the recommended quantity preserved', async () => {
    const { open } = setup();
    const owner = open('Owner');

    const confirmation = await owner.receipts.createReceipt({
      productId: 14,
      quantity: 1,
      receivedDate: '2026-12-12',
    });
    expect(confirmation).toMatchObject({
      newStock: 21,
      daysRemaining: 2.1,
      status: 'LOW',
    });

    const today = await owner.today.getToday();
    const flour = today.lowStock.find((alert) => alert.productId === 14);
    expect(flour).toMatchObject({
      productName: 'Борошно пшеничне',
      status: 'LOW',
      daysRemaining: 2.1,
      recommendedOrderQuantity: 20,
    });
    expect(today.purchaseBanner.urgentNotice).toMatchObject({
      productId: 14,
      daysRemaining: 2.1,
    });
    expect(today.alertsCount).toBe(5);
  });

  it('accepts boundary drafts: minimum quantity, expiry equal to receipt and omitted expiry', async () => {
    const { open } = setup();
    const owner = open('Owner');

    await expect(
      owner.receipts.createReceipt({
        productId: 15,
        quantity: 0.001,
        receivedDate: '2026-12-12',
        expiryDate: '2026-12-12',
      }),
    ).resolves.toMatchObject({ productId: 15, newStock: 6.001 });
    await expect(
      owner.receipts.createReceipt({
        productId: 14,
        quantity: 1,
        receivedDate: '2026-12-12',
      }),
    ).resolves.toMatchObject({ productId: 14, newStock: 21 });
  });

  it('keeps filters and global counts consistent after a committed receipt', async () => {
    const { open } = setup();
    const owner = open('Owner');
    await owner.receipts.createReceipt({
      productId: 14,
      quantity: 30,
      receivedDate: '2026-12-12',
    });

    const bakery = await owner.stock.listProducts({ category: 'BAKERY' });
    expect(bakery.items.map((item) => item.id)).toEqual([14]);
    expect(bakery.items[0].currentStock).toBe(50);
    expect(bakery.totalCount).toBe(6);
    expect(bakery.attentionCount).toBe(3);

    const searched = await owner.stock.listProducts({
      search: '  бОрОшНо ',
    });
    expect(searched.items.map((item) => item.id)).toEqual([14]);
    expect(searched.items[0].status).toBe('OK');
  });

  it('rejects invalid drafts without changing any reads', async () => {
    const { open, rawPost } = setup();
    const owner = open('Owner');
    const before = await snapshot(owner, 14);

    const zeroQuantity = await captureError(
      owner.receipts.createReceipt({
        productId: 14,
        quantity: 0,
        receivedDate: '2026-12-12',
      }),
    );
    expect(zeroQuantity).toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 422,
    });
    expect(zeroQuantity.fieldErrors.quantity).toEqual([
      'Перевірте формат введених даних.',
    ]);

    const missingQuantity = await captureError(
      owner.receipts.createReceipt({
        productId: 14,
        receivedDate: '2026-12-12',
      }),
    );
    expect(missingQuantity).toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 422,
    });
    expect(missingQuantity.fieldErrors.quantity).toEqual([
      'Заповніть це поле.',
    ]);

    const badDate = await captureError(
      owner.receipts.createReceipt({
        productId: 14,
        quantity: 1,
        receivedDate: '2026-02-30',
      }),
    );
    expect(badDate.status).toBe(422);
    expect(badDate.code).toBe('VALIDATION_FAILED');
    expect(badDate.fieldErrors.receivedDate).toEqual([
      'Перевірте формат введених даних.',
    ]);

    const earlyExpiry = await captureError(
      owner.receipts.createReceipt({
        productId: 14,
        quantity: 1,
        receivedDate: '2026-12-12',
        expiryDate: '2026-12-11',
      }),
    );
    expect(earlyExpiry.status).toBe(422);
    expect(earlyExpiry.code).toBe('VALIDATION_FAILED');
    expect(earlyExpiry.fieldErrors.expiryDate).toEqual([
      'Перевірте формат введених даних.',
    ]);

    const unknown = await captureError(
      owner.receipts.createReceipt({
        productId: 999,
        quantity: 1,
        receivedDate: '2026-12-12',
      }),
    );
    expect(unknown.status).toBe(404);

    const badCsrf = await rawPost(
      owner.jar,
      {
        productId: 14,
        quantity: 1,
        receivedDate: '2026-12-12',
      },
      { token: 'wrong-token' },
    );
    expect(badCsrf.status).toBe(403);
    expect((await badCsrf.json()).code).toBe('CSRF_REJECTED');

    const malformed = await rawPost(owner.jar, '{not json', { raw: true });
    expect(malformed.status).toBe(400);

    expect(await snapshot(owner, 14)).toEqual(before);
  });

  it('requires a session for receipt submission and leaves reads unchanged', async () => {
    const { open, rawPost } = setup();
    const owner = open('Owner');
    const before = await snapshot(owner, 14);

    const jar = createMockBrowser(origin);
    const response = await rawPost(jar, {
      productId: 14,
      quantity: 1,
      receivedDate: '2026-12-12',
    });
    expect(response.status).toBe(401);
    expect((await response.json()).code).toBe('SESSION_REQUIRED');

    expect(await snapshot(owner, 14)).toEqual(before);
  });

  it('rejects a role outside Employee and Owner before CSRF or body handling', async () => {
    let refreshes = 0;
    const guestScenario = {
      discover: () => ({
        account: { username: 'guest.fixture', role: 'Guest' },
        expiresAt: '2026-12-12T00:00:00.000Z',
      }),
      allowsCsrf: () => false,
      refreshActivity: () => {
        refreshes += 1;
      },
    };
    server.use(
      ...createReceiptHandlers(guestScenario, {
        origin,
        inventory: createMockInventory(),
      }),
    );
    const response = await globalThis.fetch(`${origin}/api/receipts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 14,
        quantity: 1,
        receivedDate: '2026-12-12',
      }),
    });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('FORBIDDEN');
    expect(refreshes).toBe(0);
  });

  it('isolates each inventory partition and never mutates the exported seeds', async () => {
    const first = setup();
    const owner = first.open('Owner');
    await owner.receipts.createReceipt({
      productId: 14,
      quantity: 30,
      receivedDate: '2026-12-12',
    });

    const second = setup();
    const fresh = second.open('Owner');
    const list = await fresh.stock.listProducts();
    expect(list.items.find((item) => item.id === 14)).toMatchObject({
      currentStock: 20,
      status: 'CRITICAL',
    });
    expect(list.attentionCount).toBe(4);
    expect((await fresh.today.getToday()).alertsCount).toBe(5);
    expect(populatedProducts.find((item) => item.id === 14).currentStock).toBe(
      20,
    );
  });

  it('preserves unrelated stock rows and today ID collisions after a flour receipt', async () => {
    const { open } = setup();
    const owner = open('Owner');
    const beforeList = await owner.stock.listProducts();
    const beforeToday = await owner.today.getToday();

    await owner.receipts.createReceipt({
      productId: 14,
      quantity: 30,
      receivedDate: '2026-12-12',
    });

    const afterList = await owner.stock.listProducts();
    for (const id of [42, 11, 12, 13, 15]) {
      expect(afterList.items.find((item) => item.id === id)).toEqual(
        beforeList.items.find((item) => item.id === id),
      );
    }
    const afterToday = await owner.today.getToday();
    expect(afterToday.expiringToday).toEqual(beforeToday.expiringToday);
    expect(afterToday.useFirst).toEqual(beforeToday.useFirst);
    expect(afterToday.lowStock.find((alert) => alert.productId === 15)).toEqual(
      beforeToday.lowStock.find((alert) => alert.productId === 15),
    );
  });

  it('reflects a supplier edit in product summaries, details and first-receipt details', async () => {
    const { open } = setup();
    const owner = open('Owner');

    const detailBefore = await owner.stock.getProduct(42);
    const listBefore = await owner.stock.listProducts();
    const milkBefore = listBefore.items.find((item) => item.id === 42);
    expect(milkBefore.supplierName).toBe('Молочна ферма «Луг»');

    const updated = await owner.suppliers.updateSupplier(1, {
      name: 'Оновлена молочна ферма',
      phone: '+380449999999',
      deliveryDays: 4,
    });
    expect(updated).toEqual({
      id: 1,
      name: 'Оновлена молочна ферма',
      phone: '+380449999999',
      deliveryDays: 4,
      deliveryNote: null,
    });

    const listAfter = await owner.stock.listProducts();
    for (const id of [42, 11, 12]) {
      const product = listAfter.items.find((item) => item.id === id);
      expect(product.supplierName).toBe('Оновлена молочна ферма');
      expect(product.supplierId).toBe(1);
    }
    expect(listAfter.items.find((item) => item.id === 13).supplierName).toBe(
      'Кава Плюс',
    );

    const detailAfter = await owner.stock.getProduct(42);
    expect(detailAfter.supplier).toEqual({
      id: 1,
      name: 'Оновлена молочна ферма',
      deliveryDays: 4,
    });
    expect(detailAfter.currentStock).toBe(detailBefore.currentStock);
    expect(detailAfter.batches).toEqual(detailBefore.batches);
    expect(detailAfter.recentMovements).toEqual(detailBefore.recentMovements);

    await owner.receipts.createReceipt({
      productId: 12,
      quantity: 10,
      receivedDate: '2026-12-12',
      expiryDate: '2026-12-20',
    });
    const yogurtDetail = await owner.stock.getProduct(12);
    expect(yogurtDetail.supplier).toEqual({
      id: 1,
      name: 'Оновлена молочна ферма',
      deliveryDays: 4,
    });
  });
});
