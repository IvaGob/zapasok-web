import { http, HttpResponse } from 'msw';
import { mockAuthProblem, sessionCookieName } from './authHandlers.js';
import {
  isArchivedProduct,
  populatedProducts,
  productDetails,
  suppliersById,
} from './stockHandlers.js';
import { populatedToday } from './todayHandlers.js';

const jsonHeaders = { 'Cache-Control': 'no-store' };
const csrfCookieName = '__Host-zapasok-csrf';
const receiptBodyLimit = 64 * 1024;
const receiptFields = ['productId', 'quantity', 'receivedDate', 'expiryDate'];

function isCalendarDate(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new globalThis.Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function utcDays(dateText) {
  const [year, month, day] = dateText.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
}

function seedCounters(details) {
  let nextBatchId = 1;
  let nextMovementId = 1;
  for (const detail of Object.values(details)) {
    for (const batch of detail.batches) {
      nextBatchId = Math.max(nextBatchId, batch.id + 1);
    }
    for (const movement of detail.recentMovements) {
      nextMovementId = Math.max(nextMovementId, movement.id + 1);
    }
  }
  return { nextBatchId, nextMovementId };
}

export const seededSuppliers = Object.values(suppliersById)
  .map((supplier) => ({
    id: supplier.id,
    name: supplier.name,
    phone: `+38044201000${supplier.id}`,
    deliveryDays: supplier.deliveryDays,
    deliveryNote: null,
  }))
  .sort((a, b) => a.id - b.id);

export function mockSuppliers(inventory) {
  return mockSupplierRecords(inventory).filter(
    (supplier) => !isArchivedSupplier(inventory, supplier.id),
  );
}

export function mockSupplierRecords(inventory) {
  if (Array.isArray(inventory?.suppliers)) return inventory.suppliers;
  return globalThis.structuredClone(seededSuppliers);
}

export function isArchivedSupplier(inventory, supplierId) {
  const archived = inventory?.archivedSupplierIds;
  if (!archived) return false;
  if (typeof archived.has === 'function') return archived.has(supplierId);
  if (Array.isArray(archived)) return archived.includes(supplierId);
  return false;
}

export function markSupplierArchived(inventory, supplierId) {
  if (
    !inventory.archivedSupplierIds ||
    typeof inventory.archivedSupplierIds.has !== 'function'
  ) {
    inventory.archivedSupplierIds = new Set(
      Array.isArray(inventory.archivedSupplierIds)
        ? inventory.archivedSupplierIds
        : [],
    );
  }
  inventory.archivedSupplierIds.add(supplierId);
}

export function createMockInventory() {
  const inventory = {
    products: globalThis.structuredClone(populatedProducts),
    details: globalThis.structuredClone(productDetails),
    today: globalThis.structuredClone(populatedToday),
    suppliers: globalThis.structuredClone(seededSuppliers),
    archivedProductIds: new Set(),
    archivedSupplierIds: new Set(),
  };
  Object.assign(inventory, seedCounters(inventory.details));
  inventory.nextProductId =
    Math.max(0, ...inventory.products.map((product) => product.id)) + 1;
  return inventory;
}

export function productNotFound() {
  return HttpResponse.json(
    {
      type: 'about:blank',
      status: 404,
      title: 'Bad Request',
      code: 'BAD_REQUEST',
    },
    {
      status: 404,
      headers: {
        ...jsonHeaders,
        'Content-Type': 'application/problem+json',
      },
    },
  );
}

export function batchStatus(expiryDate, fixtureDate) {
  if (expiryDate === null) return 'OK';
  const diff = utcDays(expiryDate) - utcDays(fixtureDate);
  if (diff < 0) return 'EXPIRED';
  if (diff <= 3) return 'EXPIRING';
  return 'OK';
}

export function productMetrics(product, newStock, batches, fixtureDate) {
  const expiries = batches
    .map((batch) => batch.expiryDate)
    .filter((expiryDate) => expiryDate !== null)
    .sort();
  const nearestExpiryDate = expiries[0] ?? null;
  let daysRemaining;
  let status;
  if (
    nearestExpiryDate !== null &&
    utcDays(nearestExpiryDate) < utcDays(fixtureDate)
  ) {
    daysRemaining =
      product.dailyConsumption > 0 ? newStock / product.dailyConsumption : 0;
    status = 'EXPIRED';
  } else if (
    nearestExpiryDate !== null &&
    utcDays(nearestExpiryDate) - utcDays(fixtureDate) <= 2
  ) {
    daysRemaining =
      product.dailyConsumption > 0 ? newStock / product.dailyConsumption : 0;
    status = 'EXPIRING';
  } else if (product.dailyConsumption <= 0) {
    daysRemaining = 0;
    status = 'OK';
  } else {
    daysRemaining = newStock / product.dailyConsumption;
    status =
      daysRemaining <= 2 ? 'CRITICAL' : daysRemaining <= 4 ? 'LOW' : 'OK';
  }
  return { daysRemaining, status, nearestExpiryDate };
}

export function sortBatches(batches) {
  return batches
    .map((batch, index) => ({ batch, index }))
    .sort((left, right) => {
      const a = left.batch.expiryDate;
      const b = right.batch.expiryDate;
      if (a === null && b === null) return left.index - right.index;
      if (a === null) return 1;
      if (b === null) return -1;
      if (a !== b) return a < b ? -1 : 1;
      return left.index - right.index;
    })
    .map(({ batch }) => batch);
}

function synthesizeDetail(product, batch, movement, inventory) {
  const supplier =
    mockSuppliers(inventory).find((item) => item.id === product.supplierId) ??
    suppliersById[product.supplierId];
  const detail = {
    id: product.id,
    name: product.name,
    category: product.category,
    unit: product.unit,
  };
  if (Object.hasOwn(product, 'defaultShelfLifeDays')) {
    detail.defaultShelfLifeDays = product.defaultShelfLifeDays;
  }
  detail.packageSize = product.packageSize;
  detail.supplier = {
    id: supplier.id,
    name: supplier.name,
    deliveryDays: supplier.deliveryDays,
  };
  detail.currentStock = product.currentStock;
  detail.dailyConsumption = product.dailyConsumption;
  detail.daysRemaining = product.daysRemaining;
  detail.status = product.status;
  detail.batches = [batch];
  detail.recentMovements = [movement];
  return detail;
}

function updateToday(inventory, product, metrics) {
  const today = inventory.today;
  const row = today.lowStock.find(
    (alert) =>
      alert.productId === product.id && alert.productName === product.name,
  );
  if (row) {
    if (metrics.status === 'LOW' || metrics.status === 'CRITICAL') {
      row.status = metrics.status;
      row.daysRemaining = metrics.daysRemaining;
      if (today.purchaseBanner?.urgentNotice?.productId === product.id) {
        today.purchaseBanner.urgentNotice.daysRemaining = metrics.daysRemaining;
      }
    } else {
      today.lowStock = today.lowStock.filter((alert) => alert !== row);
      if (today.purchaseBanner?.urgentNotice?.productId === product.id) {
        delete today.purchaseBanner.urgentNotice;
      }
    }
  }
  today.summary.expiringTodayCount = today.expiringToday.length;
  today.summary.useFirstCount = today.useFirst.length;
  today.summary.lowStockCount = today.lowStock.length;
  today.alertsCount =
    today.summary.expiringTodayCount +
    today.summary.useFirstCount +
    today.summary.lowStockCount;
}

async function readReceiptBody(request) {
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (mediaType?.toLowerCase() !== 'application/json') {
    return mockAuthProblem('UNSUPPORTED_MEDIA_TYPE');
  }
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > receiptBodyLimit) {
    return mockAuthProblem('REQUEST_TOO_LARGE');
  }
  let body;
  try {
    body = JSON.parse(
      new globalThis.TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
  } catch {
    return mockAuthProblem('BAD_REQUEST');
  }
  if (
    body === null ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    !Object.keys(body).every((key) => receiptFields.includes(key))
  ) {
    return mockAuthProblem('BAD_REQUEST');
  }
  return body;
}

function validateReceiptDraft(body) {
  const fieldErrors = {};
  if (!Object.hasOwn(body, 'productId')) {
    fieldErrors.productId = ['REQUIRED'];
  } else if (!Number.isSafeInteger(body.productId) || body.productId < 1) {
    fieldErrors.productId = ['INVALID_FORMAT'];
  }
  if (!Object.hasOwn(body, 'quantity')) {
    fieldErrors.quantity = ['REQUIRED'];
  } else if (
    typeof body.quantity !== 'number' ||
    !Number.isFinite(body.quantity) ||
    body.quantity < 0.001
  ) {
    fieldErrors.quantity = ['INVALID_FORMAT'];
  }
  if (!Object.hasOwn(body, 'receivedDate')) {
    fieldErrors.receivedDate = ['REQUIRED'];
  } else if (!isCalendarDate(body.receivedDate)) {
    fieldErrors.receivedDate = ['INVALID_FORMAT'];
  }
  if (Object.hasOwn(body, 'expiryDate')) {
    if (body.expiryDate === null || !isCalendarDate(body.expiryDate)) {
      fieldErrors.expiryDate = ['INVALID_FORMAT'];
    } else if (
      isCalendarDate(body.receivedDate) &&
      body.expiryDate < body.receivedDate
    ) {
      fieldErrors.expiryDate = ['INVALID_FORMAT'];
    }
  }
  return fieldErrors;
}

export function createReceiptHandlers(
  scenario,
  { origin = '', inventory = createMockInventory() } = {},
) {
  return [
    http.post(`${origin}/api/receipts`, async ({ cookies, request }) => {
      const sessionId = cookies[sessionCookieName];
      const session = scenario.discover(sessionId);
      if (!session) return mockAuthProblem('SESSION_REQUIRED');
      if (
        session.account.role !== 'Employee' &&
        session.account.role !== 'Owner'
      ) {
        return mockAuthProblem('FORBIDDEN');
      }
      if (
        !scenario.allowsCsrf(
          sessionId,
          cookies[csrfCookieName],
          request.headers.get('X-XSRF-TOKEN'),
        )
      ) {
        return mockAuthProblem('CSRF_REJECTED');
      }
      const body = await readReceiptBody(request);
      if (body instanceof globalThis.Response) return body;
      const fieldErrors = validateReceiptDraft(body);
      if (Object.keys(fieldErrors).length > 0) {
        return mockAuthProblem('VALIDATION_FAILED', { fieldErrors });
      }
      const product = inventory.products.find(
        (item) => item.id === body.productId,
      );
      if (!product || isArchivedProduct(inventory, product.id)) {
        return productNotFound();
      }

      const expiryDate = Object.hasOwn(body, 'expiryDate')
        ? body.expiryDate
        : null;
      const fixtureDate = inventory.today.businessDate;
      const newStock = product.currentStock + body.quantity;
      const batch = {
        id: inventory.nextBatchId,
        receivedDate: body.receivedDate,
        expiryDate,
        remainingQuantity: body.quantity,
        initialQuantity: body.quantity,
        status: batchStatus(expiryDate, fixtureDate),
      };
      const movement = {
        id: inventory.nextMovementId,
        type: 'RECEIVED',
        quantity: body.quantity,
        createdAt: `${body.receivedDate}T09:00:00+02:00`,
        performedBy: session.account.username,
      };
      inventory.nextBatchId += 1;
      inventory.nextMovementId += 1;

      let detail = inventory.details[product.id];
      if (!detail) {
        detail = synthesizeDetail(
          { ...product, currentStock: newStock },
          batch,
          movement,
          inventory,
        );
        inventory.details[product.id] = detail;
      } else {
        detail.batches = sortBatches([...detail.batches, batch]);
        detail.recentMovements = [movement, ...detail.recentMovements];
      }

      const metrics = productMetrics(
        product,
        newStock,
        detail.batches,
        fixtureDate,
      );
      product.currentStock = newStock;
      product.daysRemaining = metrics.daysRemaining;
      product.status = metrics.status;
      product.nearestExpiryDate = metrics.nearestExpiryDate;
      detail.currentStock = newStock;
      detail.daysRemaining = metrics.daysRemaining;
      detail.status = metrics.status;
      updateToday(inventory, product, metrics);

      scenario.refreshActivity(sessionId);
      return HttpResponse.json(
        {
          batchId: batch.id,
          movementId: movement.id,
          productId: product.id,
          newStock,
          daysRemaining: metrics.daysRemaining,
          status: metrics.status,
        },
        { status: 201, headers: jsonHeaders },
      );
    }),
  ];
}
