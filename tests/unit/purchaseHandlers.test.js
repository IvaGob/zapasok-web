// @vitest-environment node
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  test,
  vi,
} from 'vitest';
import { createApiClient } from '../../src/api/client.js';
import { createPurchaseEndpoints } from '../../src/api/purchaseEndpoints.js';
import { createReceiptEndpoints } from '../../src/api/receiptEndpoints.js';
import { createShiftEndpoints } from '../../src/api/shiftEndpoints.js';
import { createStockEndpoints } from '../../src/api/stockEndpoints.js';
import { createTodayEndpoints } from '../../src/api/todayEndpoints.js';
import { createSupplierAdminEndpoints } from '../../src/api/supplierAdminEndpoints.js';
import {
  createAuthHandlers,
  sessionCookieName,
} from '../../src/api/mocks/authHandlers.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import { createPurchaseHandlers } from '../../src/api/mocks/purchaseHandlers.js';
import {
  createMockInventory,
  createReceiptHandlers,
} from '../../src/api/mocks/receiptHandlers.js';
import { createShiftHandlers } from '../../src/api/mocks/shiftHandlers.js';
import { createStockHandlers } from '../../src/api/mocks/stockHandlers.js';
import { createTodayHandlers } from '../../src/api/mocks/todayHandlers.js';
import { createSupplierAdminHandlers } from '../../src/api/mocks/supplierAdminHandlers.js';
import { createMockBrowser, server } from '../fixtures/mswServer.js';

const origin = 'https://purchase-fixture.test';
const csvHeader =
  'Постачальник,Телефон,Днів доставки,Продукт,Кількість,Одиниця,Терміново';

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
    ...createPurchaseHandlers(scenario, { origin, inventory }),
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
      purchase: createPurchaseEndpoints(request),
      receipts: createReceiptEndpoints(request),
      shift: createShiftEndpoints(request),
      stock: createStockEndpoints(request),
      suppliers: createSupplierAdminEndpoints(request),
      today: createTodayEndpoints(request),
    };
  }

  async function rawPost(jar, path, body) {
    const csrf = await jar.fetch(`${origin}/api/auth/csrf`, {
      credentials: 'include',
    });
    const token = csrf.ok ? (await csrf.json()).token : undefined;
    return jar.fetch(`${origin}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'X-XSRF-TOKEN': token } : {}),
      },
      body: JSON.stringify(body),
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

function planItem(plan, productId) {
  for (const supplier of plan.suppliers) {
    const item = supplier.items.find((entry) => entry.productId === productId);
    if (item) return { supplier, item };
  }
  return undefined;
}

async function purchaseCsvText(opened) {
  const bytes = await opened.purchase.exportPurchaseCsv();
  return new globalThis.TextDecoder().decode(bytes);
}

const baselinePlan = {
  generatedAt: '2026-12-11T08:30:00+02:00',
  suppliersCount: 3,
  itemsCount: 3,
  suppliers: [
    {
      supplierId: 1,
      supplierName: 'Молочна ферма «Луг»',
      phone: '+380442010001',
      deliveryDays: 2,
      items: [
        {
          productId: 12,
          productName: 'Йогурт натуральний',
          quantity: 1,
          unit: 'PCS',
          urgent: false,
        },
      ],
      formattedMessage:
        'Доброго дня! Просимо привезти:\n- Йогурт натуральний: 1 шт',
    },
    {
      supplierId: 2,
      supplierName: 'Кава Плюс',
      phone: '+380442010002',
      deliveryDays: 3,
      items: [
        {
          productId: 13,
          productName: 'Кава мелена',
          quantity: 3,
          unit: 'KG',
          urgent: true,
        },
      ],
      formattedMessage: 'Доброго дня! Просимо привезти:\n- Кава мелена: 3 кг',
    },
    {
      supplierId: 3,
      supplierName: 'Пекарня «Колос»',
      phone: '+380442010003',
      deliveryDays: 1,
      items: [
        {
          productId: 14,
          productName: 'Борошно пшеничне',
          quantity: 25,
          unit: 'KG',
          urgent: true,
        },
      ],
      formattedMessage:
        'Доброго дня! Просимо привезти:\n- Борошно пшеничне: 25 кг',
    },
  ],
};

const baselineCsv = [
  csvHeader,
  'Молочна ферма «Луг»,+380442010001,2,Йогурт натуральний,1,шт,Ні',
  'Кава Плюс,+380442010002,3,Кава мелена,3,кг,Так',
  'Пекарня «Колос»,+380442010003,1,Борошно пшеничне,25,кг,Так',
  '',
].join('\n');

describe('session-aware purchase mock handlers', () => {
  it('returns the ordered owner plan built from the current inventory', async () => {
    const { open } = setup();
    const owner = open('Owner');

    const plan = await owner.purchase.getPurchasePlan();

    expect(plan).toEqual(baselinePlan);
    expect(plan.suppliersCount).toBe(plan.suppliers.length);
    expect(plan.itemsCount).toBe(
      plan.suppliers.reduce(
        (total, supplier) => total + supplier.items.length,
        0,
      ),
    );
    for (const supplier of plan.suppliers) {
      expect(supplier.items.length).toBeGreaterThan(0);
      for (const line of supplier.items) {
        expect(supplier.formattedMessage).toContain(
          `- ${line.productName}: ${line.quantity} `,
        );
      }
    }
  });

  it('exports escaped CSV in plan order with download headers', async () => {
    const { open } = setup({
      adjustInventory(inventory) {
        const milk = inventory.products.find((item) => item.id === 42);
        milk.currentStock = 2;
        const coffee = inventory.products.find((item) => item.id === 13);
        coffee.name = 'Кава "особлива", зерно';
      },
    });
    const owner = open('Owner');

    const plan = await owner.purchase.getPurchasePlan();
    expect(planItem(plan, 42)?.item).toEqual({
      productId: 42,
      productName: 'Молоко пастеризоване 2,5%',
      quantity: 14,
      unit: 'L',
      urgent: false,
    });

    const raw = await owner.jar.fetch(`${origin}/api/purchase/csv`, {
      credentials: 'include',
    });
    expect(raw.status).toBe(200);
    expect(raw.headers.get('Content-Type')).toContain('text/csv');
    expect(raw.headers.get('Cache-Control')).toBe('no-store');
    expect(raw.headers.get('Content-Disposition')).toBe(
      'attachment; filename="purchase-2026-12-11.csv"',
    );

    const csv = await purchaseCsvText(owner);
    expect(csv.split('\n')[0]).toBe(csvHeader);
    expect(csv).toContain('"Молоко пастеризоване 2,5%"');
    expect(csv).toContain('"Кава ""особлива"", зерно"');
    expect(csv.endsWith('\n')).toBe(true);
  });

  it('returns the baseline CSV exactly', async () => {
    const { open } = setup();
    const owner = open('Owner');

    expect(await purchaseCsvText(owner)).toBe(baselineCsv);
  });

  it('denies signed-out requests on both GETs without purchase data', async () => {
    setup();
    const anonymous = createMockBrowser(origin);

    for (const path of ['/api/purchase', '/api/purchase/csv']) {
      const response = await anonymous.fetch(`${origin}${path}`, {
        credentials: 'include',
      });
      expect(response.status).toBe(401);
      expect(response.headers.get('WWW-Authenticate')).toBe(
        'Session realm="zapasOk"',
      );
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      const problem = await response.json();
      expect(problem.code).toBe('SESSION_REQUIRED');
      expect(JSON.stringify(problem)).not.toContain('Кава');
      expect(JSON.stringify(problem)).not.toContain('formattedMessage');
    }
  });

  it('denies Employee requests on both GETs without purchase data', async () => {
    const { open } = setup();
    const employee = open('Employee');

    for (const path of ['/api/purchase', '/api/purchase/csv']) {
      const response = await employee.jar.fetch(`${origin}${path}`, {
        credentials: 'include',
      });
      expect(response.status).toBe(403);
      const problem = await response.json();
      expect(problem.code).toBe('FORBIDDEN');
      expect(JSON.stringify(problem)).not.toContain('Кава');
      expect(JSON.stringify(problem)).not.toContain('formattedMessage');
    }

    const planError = await captureError(employee.purchase.getPurchasePlan());
    expect(planError.status).toBe(403);
    expect(planError.code).toBe('FORBIDDEN');
    const csvError = await captureError(employee.purchase.exportPurchaseCsv());
    expect(csvError.status).toBe(403);
    expect(csvError.code).toBe('FORBIDDEN');
  });

  it('authorizes signed-out and Employee requests before reading inventory', async () => {
    let time = Date.UTC(2026, 11, 11);
    let id = 0;
    const scenario = createAuthScenario({
      now: () => time,
      nextId: () => `opaque-fixture-${++id}`,
    });
    const poisonedInventory = {};
    for (const field of ['products', 'today']) {
      Object.defineProperty(poisonedInventory, field, {
        get() {
          throw new Error(`inventory read: ${field}`);
        },
      });
    }
    server.use(
      ...createPurchaseHandlers(scenario, {
        origin,
        inventory: poisonedInventory,
      }),
    );

    const anonymous = createMockBrowser(origin);
    const signedOut = await anonymous.fetch(`${origin}/api/purchase`, {
      credentials: 'include',
    });
    expect(signedOut.status).toBe(401);

    const employeeId = scenario.initialize('Employee');
    const employeeJar = createMockBrowser(origin, {
      [sessionCookieName]: employeeId,
    });
    const forbidden = await employeeJar.fetch(`${origin}/api/purchase/csv`, {
      credentials: 'include',
    });
    expect(forbidden.status).toBe(403);
  });

  it('omits purchase fields from the Employee Today response', async () => {
    const { open } = setup();
    const owner = open('Owner');
    const employee = open('Employee');

    const ownerToday = await owner.today.getToday();
    expect(ownerToday.purchaseBanner).toEqual({
      suppliersCount: 2,
      itemsCount: 5,
      urgentNotice: expect.objectContaining({ productId: 14 }),
    });
    for (const alert of ownerToday.lowStock) {
      expect(alert).toHaveProperty('recommendedOrderQuantity');
    }

    const employeeToday = await employee.today.getToday();
    expect(employeeToday).not.toHaveProperty('purchaseBanner');
    for (const alert of employeeToday.lowStock) {
      expect(alert).not.toHaveProperty('recommendedOrderQuantity');
    }
  });

  it('reflects a confirmed receipt and leaves unrelated rows unchanged', async () => {
    const { open } = setup();
    const owner = open('Owner');
    const before = await owner.purchase.getPurchasePlan();
    const coffeeBefore = planItem(before, 13);

    const confirmation = await owner.receipts.createReceipt({
      productId: 14,
      quantity: 30,
      receivedDate: '2026-12-12',
      expiryDate: '2027-01-12',
    });
    expect(confirmation.newStock).toBe(50);

    const after = await owner.purchase.getPurchasePlan();
    expect(planItem(after, 14)).toBeUndefined();
    expect(planItem(after, 13)).toEqual(coffeeBefore);
    expect(after.suppliersCount).toBe(2);
    expect(after.itemsCount).toBe(2);

    const csv = await purchaseCsvText(owner);
    expect(csv).not.toContain('Борошно пшеничне');
    expect(csv).toContain('Кава Плюс,+380442010002,3,Кава мелена,3,кг,Так');
  });

  it('reflects a confirmed shift closing and leaves unrelated rows unchanged', async () => {
    const { open } = setup();
    const owner = open('Owner');
    const before = await owner.purchase.getPurchasePlan();
    expect(planItem(before, 42)).toBeUndefined();
    const coffeeBefore = planItem(before, 13);

    await owner.shift.closeShift({
      items: [{ productId: 42, usedQuantity: 12, spoiledQuantity: 3 }],
    });

    const after = await owner.purchase.getPurchasePlan();
    expect(planItem(after, 42)?.item).toEqual({
      productId: 42,
      productName: 'Молоко пастеризоване 2,5%',
      quantity: 13,
      unit: 'L',
      urgent: true,
    });
    expect(planItem(after, 42)?.supplier.formattedMessage).toContain(
      '- Молоко пастеризоване 2,5%: 13 л',
    );
    expect(planItem(after, 13)).toEqual(coffeeBefore);

    const csv = await purchaseCsvText(owner);
    expect(csv).toContain('"Молоко пастеризоване 2,5%",13,л,Так');
  });

  it('keeps the plan unchanged after rejected receipt and shift close', async () => {
    const { open, rawPost } = setup();
    const owner = open('Owner');
    const before = await owner.purchase.getPurchasePlan();

    const badReceipt = await rawPost(owner.jar, '/api/receipts', {
      productId: 14,
      receivedDate: '2026-12-12',
      expiryDate: '2027-01-12',
    });
    expect(badReceipt.status).toBe(422);
    expect(await owner.purchase.getPurchasePlan()).toEqual(before);

    const badShift = await rawPost(owner.jar, '/api/shift-close', {
      items: [{ productId: 42, usedQuantity: 12 }],
    });
    expect(badShift.ok).toBe(false);
    expect(await owner.purchase.getPurchasePlan()).toEqual(before);
    expect(await purchaseCsvText(owner)).toBe(baselineCsv);
  });

  it('isolates a fresh session from mutations in another session', async () => {
    const first = setup();
    const ownerA = first.open('Owner');
    const baseline = await ownerA.purchase.getPurchasePlan();

    await ownerA.receipts.createReceipt({
      productId: 14,
      quantity: 30,
      receivedDate: '2026-12-12',
      expiryDate: '2027-01-12',
    });
    expect(await ownerA.purchase.getPurchasePlan()).not.toEqual(baseline);

    const second = setup();
    const ownerB = second.open('Owner');
    expect(await ownerB.purchase.getPurchasePlan()).toEqual(baseline);
  });

  it('returns an empty plan and a header-only CSV for empty inventory', async () => {
    const { open } = setup({
      adjustInventory(inventory) {
        inventory.products = [];
      },
    });
    const owner = open('Owner');

    expect(await owner.purchase.getPurchasePlan()).toEqual({
      generatedAt: '2026-12-11T08:30:00+02:00',
      suppliersCount: 0,
      itemsCount: 0,
      suppliers: [],
    });
    expect(await purchaseCsvText(owner)).toBe(`${csvHeader}\n`);
  });
});

test('reflects a supplier edit in the next purchase plan and CSV export', async () => {
  const { open } = setup();
  const owner = open('Owner');

  const before = await owner.purchase.getPurchasePlan();
  expect(planItem(before, 12).supplier).toMatchObject({
    supplierId: 1,
    supplierName: 'Молочна ферма «Луг»',
    phone: '+380442010001',
    deliveryDays: 2,
  });

  await owner.suppliers.updateSupplier(1, {
    name: 'Оновлена молочна ферма',
    phone: '+380449999999',
    deliveryDays: 4,
  });

  const after = await owner.purchase.getPurchasePlan();
  expect(planItem(after, 12).supplier).toMatchObject({
    supplierId: 1,
    supplierName: 'Оновлена молочна ферма',
    phone: '+380449999999',
    deliveryDays: 4,
  });
  expect(planItem(after, 12).item).toEqual(planItem(before, 12).item);
  expect(after.suppliersCount).toBe(before.suppliersCount);
  expect(after.itemsCount).toBe(before.itemsCount);

  const csv = await purchaseCsvText(owner);
  expect(csv).toContain('+380449999999');
  expect(csv).not.toContain('+380442010001');
});

test('keeps the purchase plan unchanged when supplier archive is refused', async () => {
  const { open } = setup();
  const owner = open('Owner');
  const error = await captureError(owner.suppliers.archiveSupplier(2));
  expect(error).toMatchObject({
    status: 409,
    code: 'SUPPLIER_HAS_ACTIVE_PRODUCTS',
  });
  expect(await owner.purchase.getPurchasePlan()).toEqual(baselinePlan);
  expect(await purchaseCsvText(owner)).toBe(baselineCsv);
});

test('excludes an archived supplier and its archived-only items from the purchase plan', async () => {
  const { createProductAdminHandlers } =
    await import('../../src/api/mocks/productAdminHandlers.js');
  const { createProductAdminEndpoints } =
    await import('../../src/api/productAdminEndpoints.js');
  const { inventory, scenario, open } = setup();
  server.use(...createProductAdminHandlers(scenario, { origin, inventory }));
  const opened = open('Owner');
  const admin = createProductAdminEndpoints(
    createApiClient({ fetchImpl: opened.jar.fetch }),
  );
  await admin.archiveProduct(13);
  await expect(opened.suppliers.archiveSupplier(2)).resolves.toBeNull();
  const plan = await opened.purchase.getPurchasePlan();
  expect(plan.suppliers.map(({ supplierId }) => supplierId)).toEqual([1, 3]);
  expect(plan.itemsCount).toBe(2);
  expect(planItem(plan, 13)).toBeUndefined();
  const csv = await purchaseCsvText(opened);
  expect(csv).not.toContain('Кава Плюс');
  expect(csv).not.toContain('Кава мелена');
  expect(csv).toContain('Йогурт натуральний');
  expect(csv).toContain('Борошно пшеничне');
});

test('keeps the purchase plan unchanged when an unused supplier is archived', async () => {
  const { open } = setup();
  const owner = open('Owner');
  await expect(owner.suppliers.archiveSupplier(5)).resolves.toBeNull();
  expect(await owner.purchase.getPurchasePlan()).toEqual(baselinePlan);
  expect(await purchaseCsvText(owner)).toBe(baselineCsv);
});
