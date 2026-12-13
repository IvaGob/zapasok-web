import { http, HttpResponse } from 'msw';
import { mockAuthProblem, sessionCookieName } from './authHandlers.js';
import { createMockInventory, mockSuppliers } from './receiptHandlers.js';
import { isArchivedProduct } from './stockHandlers.js';

const jsonHeaders = { 'Cache-Control': 'no-store' };
const csvHeader =
  'Постачальник,Телефон,Днів доставки,Продукт,Кількість,Одиниця,Терміново';
const localizedUnits = { KG: 'кг', L: 'л', PCS: 'шт' };
function recommendedQuantity(product) {
  if (!(product.dailyConsumption > 0) || !(product.packageSize > 0)) return 0;
  return Math.max(
    0,
    Math.ceil(
      (4 * product.dailyConsumption - product.currentStock) /
        product.packageSize,
    ) * product.packageSize,
  );
}

function formatQuantity(quantity) {
  return String(quantity);
}

function escapeCsvField(value) {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function buildPurchasePlan(inventory) {
  const businessDate = inventory.today?.businessDate ?? '2026-12-11';
  const generatedAt = `${businessDate}T08:30:00+02:00`;
  const suppliers = [];
  const bySupplierId = new Map();
  const supplierDirectory = new Map(
    mockSuppliers(inventory).map((supplier) => [supplier.id, supplier]),
  );

  for (const product of inventory.products ?? []) {
    if (isArchivedProduct(inventory, product.id)) continue;
    const quantity = recommendedQuantity(product);
    if (!(quantity > 0)) continue;
    const supplierInfo = supplierDirectory.get(product.supplierId);
    if (!supplierInfo) continue;
    let supplier = bySupplierId.get(product.supplierId);
    if (!supplier) {
      supplier = {
        supplierId: supplierInfo.id,
        supplierName: supplierInfo.name,
        phone: supplierInfo.phone,
        deliveryDays: supplierInfo.deliveryDays,
        items: [],
        formattedMessage: '',
      };
      bySupplierId.set(product.supplierId, supplier);
      suppliers.push(supplier);
    }
    supplier.items.push({
      productId: product.id,
      productName: product.name,
      quantity,
      unit: product.unit,
      urgent:
        product.daysRemaining !== null &&
        product.daysRemaining !== undefined &&
        product.daysRemaining <= 2,
    });
  }

  for (const supplier of suppliers) {
    const lines = supplier.items.map(
      (item) =>
        `- ${item.productName}: ${formatQuantity(item.quantity)} ${localizedUnits[item.unit] ?? item.unit}`,
    );
    supplier.formattedMessage = [
      'Доброго дня! Просимо привезти:',
      ...lines,
    ].join('\n');
  }

  return {
    generatedAt,
    suppliersCount: suppliers.length,
    itemsCount: suppliers.reduce(
      (total, supplier) => total + supplier.items.length,
      0,
    ),
    suppliers,
  };
}

function purchaseCsv(plan) {
  const rows = [csvHeader];
  for (const supplier of plan.suppliers) {
    for (const item of supplier.items) {
      rows.push(
        [
          supplier.supplierName,
          supplier.phone,
          supplier.deliveryDays,
          item.productName,
          formatQuantity(item.quantity),
          localizedUnits[item.unit] ?? item.unit,
          item.urgent ? 'Так' : 'Ні',
        ]
          .map(escapeCsvField)
          .join(','),
      );
    }
  }
  return `${rows.join('\n')}\n`;
}

function authorizeOwner(scenario, cookies) {
  const sessionId = cookies[sessionCookieName];
  const session = scenario.discover(sessionId);
  if (!session) return { problem: mockAuthProblem('SESSION_REQUIRED') };
  if (session.account.role !== 'Owner') {
    return { problem: mockAuthProblem('FORBIDDEN') };
  }
  return { sessionId };
}

export function createPurchaseHandlers(
  scenario,
  { origin = '', inventory = createMockInventory() } = {},
) {
  return [
    http.get(`${origin}/api/purchase`, ({ cookies }) => {
      const auth = authorizeOwner(scenario, cookies);
      if (auth.problem) return auth.problem;
      const plan = buildPurchasePlan(inventory);
      scenario.refreshActivity(auth.sessionId);
      return HttpResponse.json(plan, { headers: jsonHeaders });
    }),
    http.get(`${origin}/api/purchase/csv`, ({ cookies }) => {
      const auth = authorizeOwner(scenario, cookies);
      if (auth.problem) return auth.problem;
      const plan = buildPurchasePlan(inventory);
      scenario.refreshActivity(auth.sessionId);
      return new HttpResponse(purchaseCsv(plan), {
        headers: {
          'Content-Type': 'text/csv',
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename="purchase-${plan.generatedAt.slice(0, 10)}.csv"`,
        },
      });
    }),
  ];
}
