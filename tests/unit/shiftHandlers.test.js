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
import { createShiftEndpoints } from '../../src/api/shiftEndpoints.js';
import { createStockEndpoints } from '../../src/api/stockEndpoints.js';
import { createTodayEndpoints } from '../../src/api/todayEndpoints.js';
import {
  createAuthHandlers,
  sessionCookieName,
} from '../../src/api/mocks/authHandlers.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import {
  createMockInventory,
  createReceiptHandlers,
} from '../../src/api/mocks/receiptHandlers.js';
import { createShiftHandlers } from '../../src/api/mocks/shiftHandlers.js';
import {
  createStockHandlers,
  populatedProducts,
} from '../../src/api/mocks/stockHandlers.js';
import { createTodayHandlers } from '../../src/api/mocks/todayHandlers.js';
import { createMockBrowser, server } from '../fixtures/mswServer.js';

const origin = 'https://shift-fixture.test';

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
    ...createShiftHandlers(scenario, { origin, inventory }),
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
      shift: createShiftEndpoints(request),
      receipts: createReceiptEndpoints(request),
      stock: createStockEndpoints(request),
      today: createTodayEndpoints(request),
    };
  }

  async function rawShiftPost(
    jar,
    body,
    { token, raw = false, contentType = 'application/json' } = {},
  ) {
    if (token === undefined) {
      const csrf = await jar.fetch(`${origin}/api/auth/csrf`, {
        credentials: 'include',
      });
      token = csrf.ok ? (await csrf.json()).token : undefined;
    }
    return jar.fetch(`${origin}/api/shift-close`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': contentType,
        ...(token ? { 'X-XSRF-TOKEN': token } : {}),
      },
      body: raw ? body : JSON.stringify(body),
    });
  }

  return { scenario, inventory, open, rawShiftPost, onUnauthorized };
}

async function snapshot(opened, productIds = [42, 14]) {
  const details = {};
  for (const productId of productIds) {
    details[productId] = await opened.stock
      .getProduct(productId)
      .catch((error) => ({
        status: error.status,
        code: error.code,
      }));
  }
  return {
    list: await opened.stock.listProducts(),
    details,
    today: await opened.today.getToday(),
  };
}

describe('session-aware shift mock handlers', () => {
  it('commits a mixed owner shift FEFO, usage before spoilage, with per-batch movements', async () => {
    const { open } = setup();
    const owner = open('Owner');
    const before = await snapshot(owner, [42]);

    const confirmation = await owner.shift.closeShift({
      items: [
        { productId: 42, usedQuantity: 12, spoiledQuantity: 3 },
        { productId: 14, usedQuantity: 5, spoiledQuantity: 0 },
      ],
    });
    expect(confirmation).toEqual({
      closedAt: '2026-12-11T12:00:00+02:00',
      performedBy: 'owner.fixture',
      processedItemsCount: 2,
      spoiledItemsCount: 1,
    });

    const detail = await owner.stock.getProduct(42);
    expect(detail.currentStock).toBe(3);
    expect(detail.daysRemaining).toBe(0.75);
    expect(detail.status).toBe('CRITICAL');
    expect(detail.batches).toEqual([
      expect.objectContaining({
        id: 4201,
        remainingQuantity: 0,
        initialQuantity: 20,
      }),
      expect.objectContaining({
        id: 4202,
        remainingQuantity: 3,
        initialQuantity: 10,
      }),
    ]);
    expect(detail.recentMovements).toHaveLength(6);
    expect(detail.recentMovements.slice(0, 3)).toEqual([
      {
        id: 9104,
        type: 'SPOILED',
        quantity: 3,
        createdAt: '2026-12-11T12:00:00+02:00',
        performedBy: 'owner.fixture',
      },
      {
        id: 9103,
        type: 'USED',
        quantity: 2,
        createdAt: '2026-12-11T12:00:00+02:00',
        performedBy: 'owner.fixture',
      },
      {
        id: 9102,
        type: 'USED',
        quantity: 10,
        createdAt: '2026-12-11T12:00:00+02:00',
        performedBy: 'owner.fixture',
      },
    ]);
    expect(detail.recentMovements[3].id).toBe(9003);

    const flour = await owner.stock.getProduct(14);
    expect(flour.currentStock).toBe(15);
    expect(flour.daysRemaining).toBe(1.5);
    expect(flour.status).toBe('CRITICAL');
    expect(flour.recentMovements[0]).toEqual({
      id: 9105,
      type: 'USED',
      quantity: 5,
      createdAt: '2026-12-11T12:00:00+02:00',
      performedBy: 'owner.fixture',
    });

    const list = await owner.stock.listProducts();
    const milk = list.items.find((item) => item.id === 42);
    expect(milk).toMatchObject({
      currentStock: 3,
      daysRemaining: 0.75,
      status: 'CRITICAL',
      nearestExpiryDate: '2026-12-14',
    });
    expect(list.attentionCount).toBe(before.list.attentionCount + 1);

    const today = await owner.today.getToday();
    expect(today.lowStock.find((a) => a.productId === 42)).toMatchObject({
      productName: 'Молоко пастеризоване 2,5%',
      status: 'CRITICAL',
      daysRemaining: 0.75,
      recommendedOrderQuantity: 13,
    });
    expect(today.lowStock.find((a) => a.productId === 15)).toEqual(
      before.today.lowStock.find((a) => a.productId === 15),
    );
    expect(today.lowStock.find((a) => a.productId === 14)).toMatchObject({
      status: 'CRITICAL',
      daysRemaining: 1.5,
      recommendedOrderQuantity: 20,
    });
    expect(today.purchaseBanner.urgentNotice).toMatchObject({
      productId: 14,
      daysRemaining: 1.5,
    });
    expect(today.alertsCount).toBe(before.today.alertsCount + 1);
    expect(today.summary.lowStockCount).toBe(today.lowStock.length);
    expect(today.expiringToday).toEqual(before.today.expiringToday);
    expect(today.useFirst).toEqual(before.today.useFirst);
  });

  it('records an employee shift and redacts recommended quantities including new rows', async () => {
    const { open } = setup();
    const employee = open('Employee');

    const confirmation = await employee.shift.closeShift({
      items: [{ productId: 42, usedQuantity: 12, spoiledQuantity: 3 }],
    });
    expect(confirmation.performedBy).toBe('employee.fixture');

    const today = await employee.today.getToday();
    expect(today.purchaseBanner).toBeUndefined();
    expect(today.lowStock.length).toBeGreaterThan(0);
    for (const row of today.lowStock) {
      expect(row).not.toHaveProperty('recommendedOrderQuantity');
    }
    expect(today.lowStock.find((a) => a.productId === 42)).toMatchObject({
      status: 'CRITICAL',
    });
  });

  it('rejects a later combined-excess row atomically, reporting usedQuantity', async () => {
    const { open, rawShiftPost } = setup();
    const owner = open('Owner');
    const before = await snapshot(owner);

    const response = await rawShiftPost(owner.jar, {
      items: [
        { productId: 14, usedQuantity: 1, spoiledQuantity: 0 },
        { productId: 42, usedQuantity: 17, spoiledQuantity: 2 },
      ],
    });
    expect(response.status).toBe(422);
    const problem = await response.json();
    expect(problem.code).toBe('VALIDATION_FAILED');
    expect(problem.fieldErrors['items[1].usedQuantity']).toEqual([
      'INVALID_FORMAT',
    ]);
    expect(await snapshot(owner)).toEqual(before);

    const spoilageDriven = await rawShiftPost(owner.jar, {
      items: [{ productId: 14, usedQuantity: 18, spoiledQuantity: 3 }],
    });
    expect(spoilageDriven.status).toBe(422);
    expect(
      (await spoilageDriven.json()).fieldErrors['items[0].usedQuantity'],
    ).toEqual(['INVALID_FORMAT']);
    expect(await snapshot(owner)).toEqual(before);

    // Rejection consumed no movement IDs.
    await owner.shift.closeShift({
      items: [{ productId: 42, usedQuantity: 1, spoiledQuantity: 0 }],
    });
    const detail = await owner.stock.getProduct(42);
    expect(detail.recentMovements[0]).toMatchObject({
      id: 9102,
      type: 'USED',
      quantity: 1,
    });
  });

  it('rejects invalid format and missing fields without changing reads', async () => {
    const { open, rawShiftPost } = setup();
    const owner = open('Owner');
    const before = await snapshot(owner);

    const negative = await rawShiftPost(owner.jar, {
      items: [
        { productId: 14, usedQuantity: 1, spoiledQuantity: 0 },
        { productId: 42, usedQuantity: -1, spoiledQuantity: 0 },
      ],
    });
    expect(negative.status).toBe(422);
    expect(
      (await negative.json()).fieldErrors['items[1].usedQuantity'],
    ).toEqual(['INVALID_FORMAT']);

    const missing = await rawShiftPost(owner.jar, {
      items: [{ productId: 42, usedQuantity: 1 }],
    });
    expect(missing.status).toBe(422);
    expect(
      (await missing.json()).fieldErrors['items[0].spoiledQuantity'],
    ).toEqual(['REQUIRED']);

    expect(await snapshot(owner)).toEqual(before);
  });

  it('counts explicit zero pairs without deductions, movements or today changes', async () => {
    const { open } = setup();
    const owner = open('Owner');
    const before = await snapshot(owner);

    const confirmation = await owner.shift.closeShift({
      items: [
        { productId: 42, usedQuantity: 0, spoiledQuantity: 0 },
        { productId: 14, usedQuantity: 0, spoiledQuantity: 0 },
      ],
    });
    expect(confirmation).toMatchObject({
      processedItemsCount: 2,
      spoiledItemsCount: 0,
    });

    expect(await snapshot(owner)).toEqual(before);
    const detail = await owner.stock.getProduct(42);
    expect(detail.recentMovements[0].id).toBe(9003);
  });

  it('rejects unknown products and malformed bodies without changes', async () => {
    const { open, rawShiftPost } = setup();
    const owner = open('Owner');
    const before = await snapshot(owner);

    const unknown = await rawShiftPost(owner.jar, {
      items: [{ productId: 999, usedQuantity: 1, spoiledQuantity: 0 }],
    });
    expect(unknown.status).toBe(404);
    expect((await unknown.json()).code).toBe('BAD_REQUEST');

    const missingItems = await rawShiftPost(owner.jar, {});
    expect(missingItems.status).toBe(422);
    expect((await missingItems.json()).fieldErrors.items).toEqual(['REQUIRED']);

    const emptyItems = await rawShiftPost(owner.jar, { items: [] });
    expect(emptyItems.status).toBe(422);
    expect((await emptyItems.json()).fieldErrors.items).toEqual([
      'INVALID_FORMAT',
    ]);

    const stringItems = await rawShiftPost(owner.jar, { items: 'x' });
    expect(stringItems.status).toBe(422);
    expect((await stringItems.json()).fieldErrors.items).toEqual([
      'INVALID_FORMAT',
    ]);

    const malformed = await rawShiftPost(owner.jar, '{not json', { raw: true });
    expect(malformed.status).toBe(400);
    expect((await malformed.json()).code).toBe('BAD_REQUEST');

    const wrongType = await rawShiftPost(
      owner.jar,
      { items: [{ productId: 42, usedQuantity: 1, spoiledQuantity: 0 }] },
      { contentType: 'text/plain' },
    );
    expect(wrongType.status).toBe(415);
    expect((await wrongType.json()).code).toBe('UNSUPPORTED_MEDIA_TYPE');

    const extraTop = await rawShiftPost(owner.jar, {
      items: [{ productId: 42, usedQuantity: 1, spoiledQuantity: 0 }],
      extra: 1,
    });
    expect(extraTop.status).toBe(400);

    const extraItem = await rawShiftPost(owner.jar, {
      items: [
        { productId: 42, usedQuantity: 1, spoiledQuantity: 0, note: 'x' },
      ],
    });
    expect(extraItem.status).toBe(400);

    expect(await snapshot(owner)).toEqual(before);
  });

  it('requires a session and CSRF proof before body handling', async () => {
    const { open, rawShiftPost } = setup();
    const owner = open('Owner');
    const before = await snapshot(owner);

    const jar = createMockBrowser(origin);
    const unauthenticated = await rawShiftPost(jar, {
      items: [{ productId: 42, usedQuantity: 1, spoiledQuantity: 0 }],
    });
    expect(unauthenticated.status).toBe(401);
    expect((await unauthenticated.json()).code).toBe('SESSION_REQUIRED');

    const badCsrf = await rawShiftPost(
      owner.jar,
      { items: [{ productId: 42, usedQuantity: 1, spoiledQuantity: 0 }] },
      { token: 'wrong-token' },
    );
    expect(badCsrf.status).toBe(403);
    expect((await badCsrf.json()).code).toBe('CSRF_REJECTED');

    const noProof = await rawShiftPost(
      owner.jar,
      { items: [{ productId: 42, usedQuantity: 1, spoiledQuantity: 0 }] },
      { token: null },
    );
    expect(noProof.status).toBe(403);

    expect(await snapshot(owner)).toEqual(before);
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
      ...createShiftHandlers(guestScenario, {
        origin,
        inventory: createMockInventory(),
      }),
    );
    const jar = createMockBrowser(origin, {
      [sessionCookieName]: 'guest-session',
    });
    const response = await jar.fetch(`${origin}/api/shift-close`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('FORBIDDEN');
    expect(refreshes).toBe(0);
  });

  it('preserves a prior receipt batch and movement while deducting FEFO around it', async () => {
    const { open } = setup();
    const owner = open('Owner');

    await owner.receipts.createReceipt({
      productId: 42,
      quantity: 2,
      receivedDate: '2026-12-12',
      expiryDate: '2026-12-20',
    });
    const confirmation = await owner.shift.closeShift({
      items: [{ productId: 42, usedQuantity: 12, spoiledQuantity: 1 }],
    });
    expect(confirmation).toMatchObject({
      processedItemsCount: 1,
      spoiledItemsCount: 1,
    });

    const detail = await owner.stock.getProduct(42);
    expect(detail.batches.map((b) => b.id)).toEqual([4201, 4203, 4202]);
    expect(detail.batches).toEqual([
      expect.objectContaining({
        id: 4201,
        remainingQuantity: 0,
        initialQuantity: 20,
      }),
      expect.objectContaining({
        id: 4203,
        remainingQuantity: 0,
        initialQuantity: 2,
      }),
      expect.objectContaining({
        id: 4202,
        remainingQuantity: 7,
        initialQuantity: 10,
      }),
    ]);
    expect(detail.recentMovements.slice(0, 4)).toEqual([
      expect.objectContaining({ id: 9105, type: 'SPOILED', quantity: 1 }),
      expect.objectContaining({ id: 9104, type: 'USED', quantity: 2 }),
      expect.objectContaining({ id: 9103, type: 'USED', quantity: 10 }),
      expect.objectContaining({ id: 9102, type: 'RECEIVED', quantity: 2 }),
    ]);
    expect(detail.currentStock).toBe(7);
  });

  it('represents a list-only opening balance once and persists it across shifts', async () => {
    const { open } = setup();
    const owner = open('Owner');
    await expect(owner.stock.getProduct(13)).rejects.toMatchObject({
      status: 404,
    });
    const beforeToday = await owner.today.getToday();

    await owner.shift.closeShift({
      items: [{ productId: 13, usedQuantity: 1, spoiledQuantity: 0.25 }],
    });

    let detail = await owner.stock.getProduct(13);
    expect(detail.currentStock).toBe(0.25);
    expect(detail.daysRemaining).toBe(0.25);
    expect(detail.status).toBe('CRITICAL');
    expect(detail.batches).toEqual([
      {
        id: 4203,
        receivedDate: '2026-12-11',
        expiryDate: '2027-03-01',
        remainingQuantity: 0.25,
        initialQuantity: 1.5,
        status: 'OK',
      },
    ]);
    expect(detail.recentMovements).toEqual([
      {
        id: 9103,
        type: 'SPOILED',
        quantity: 0.25,
        createdAt: '2026-12-11T12:00:00+02:00',
        performedBy: 'owner.fixture',
      },
      {
        id: 9102,
        type: 'USED',
        quantity: 1,
        createdAt: '2026-12-11T12:00:00+02:00',
        performedBy: 'owner.fixture',
      },
    ]);

    const list = await owner.stock.listProducts();
    expect(list.items.find((i) => i.id === 13)).toMatchObject({
      currentStock: 0.25,
      daysRemaining: 0.25,
      status: 'CRITICAL',
      nearestExpiryDate: '2027-03-01',
    });

    const today = await owner.today.getToday();
    expect(today.lowStock.find((a) => a.productId === 13)).toMatchObject({
      productName: 'Кава мелена',
      status: 'CRITICAL',
      daysRemaining: 0.25,
      recommendedOrderQuantity: 4,
    });
    expect(today.useFirst).toEqual(beforeToday.useFirst);

    await owner.shift.closeShift({
      items: [{ productId: 13, usedQuantity: 0, spoiledQuantity: 0.25 }],
    });
    detail = await owner.stock.getProduct(13);
    expect(detail.batches).toHaveLength(1);
    expect(detail.batches[0]).toMatchObject({
      id: 4203,
      remainingQuantity: 0,
      initialQuantity: 1.5,
    });
    expect(detail.currentStock).toBe(0);
    expect(detail.recentMovements[0]).toMatchObject({
      id: 9104,
      type: 'SPOILED',
      quantity: 0.25,
    });
  });

  it('leaves unrelated today rows with overlapping ids untouched', async () => {
    const { open } = setup();
    const owner = open('Owner');
    const beforeToday = await owner.today.getToday();

    await owner.shift.closeShift({
      items: [{ productId: 11, usedQuantity: 0.5, spoiledQuantity: 0 }],
    });

    const detail = await owner.stock.getProduct(11);
    expect(detail.currentStock).toBe(2);
    expect(detail.daysRemaining).toBe(4);
    expect(detail.status).toBe('EXPIRING');
    expect(detail.batches).toEqual([
      expect.objectContaining({
        expiryDate: '2026-12-13',
        initialQuantity: 2.5,
        remainingQuantity: 2,
        status: 'EXPIRING',
      }),
    ]);

    const today = await owner.today.getToday();
    expect(today.expiringToday).toEqual(beforeToday.expiringToday);
    expect(today.useFirst).toEqual(beforeToday.useFirst);
    expect(today.lowStock).toEqual(beforeToday.lowStock);
  });

  it('applies duplicate product rows sequentially against the balance', async () => {
    const { open } = setup();
    const owner = open('Owner');

    const confirmation = await owner.shift.closeShift({
      items: [
        { productId: 42, usedQuantity: 10, spoiledQuantity: 0 },
        { productId: 42, usedQuantity: 5, spoiledQuantity: 3 },
      ],
    });
    expect(confirmation).toMatchObject({
      processedItemsCount: 2,
      spoiledItemsCount: 1,
    });

    const detail = await owner.stock.getProduct(42);
    expect(detail.currentStock).toBe(0);
    expect(detail.recentMovements.slice(0, 3)).toEqual([
      expect.objectContaining({ id: 9104, type: 'SPOILED', quantity: 3 }),
      expect.objectContaining({ id: 9103, type: 'USED', quantity: 5 }),
      expect.objectContaining({ id: 9102, type: 'USED', quantity: 10 }),
    ]);
  });

  it('isolates inventories between setups and preserves the imported seed', async () => {
    const first = setup();
    const firstOwner = first.open('Owner');
    await firstOwner.shift.closeShift({
      items: [{ productId: 14, usedQuantity: 5, spoiledQuantity: 0 }],
    });

    const second = setup();
    const secondOwner = second.open('Owner');
    const detail = await secondOwner.stock.getProduct(14);
    expect(detail.currentStock).toBe(20);
    expect(detail.status).toBe('CRITICAL');
    const today = await secondOwner.today.getToday();
    expect(today.alertsCount).toBe(5);
    expect(populatedProducts.find((p) => p.id === 14).currentStock).toBe(20);
  });
});
