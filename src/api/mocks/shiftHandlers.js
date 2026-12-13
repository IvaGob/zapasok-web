import { http, HttpResponse } from 'msw';
import { mockAuthProblem, sessionCookieName } from './authHandlers.js';
import {
  batchStatus,
  createMockInventory,
  productMetrics,
  productNotFound,
  sortBatches,
} from './receiptHandlers.js';
import { isArchivedProduct, suppliersById } from './stockHandlers.js';

const jsonHeaders = { 'Cache-Control': 'no-store' };
const csrfCookieName = '__Host-zapasok-csrf';
const shiftBodyLimit = 64 * 1024;
const shiftItemFields = ['productId', 'usedQuantity', 'spoiledQuantity'];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function readShiftBody(request) {
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (mediaType?.toLowerCase() !== 'application/json') {
    return mockAuthProblem('UNSUPPORTED_MEDIA_TYPE');
  }
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > shiftBodyLimit) {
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
  if (!isRecord(body) || !Object.keys(body).every((key) => key === 'items')) {
    return mockAuthProblem('BAD_REQUEST');
  }
  if (Array.isArray(body.items)) {
    for (const item of body.items) {
      if (
        !isRecord(item) ||
        !Object.keys(item).every((key) => shiftItemFields.includes(key))
      ) {
        return mockAuthProblem('BAD_REQUEST');
      }
    }
  }
  return body;
}

function validateShiftItems(body) {
  const fieldErrors = {};
  if (!Object.hasOwn(body, 'items')) {
    fieldErrors.items = ['REQUIRED'];
    return fieldErrors;
  }
  if (!Array.isArray(body.items) || body.items.length < 1) {
    fieldErrors.items = ['INVALID_FORMAT'];
    return fieldErrors;
  }
  body.items.forEach((item, index) => {
    for (const field of shiftItemFields) {
      const key = `items[${index}].${field}`;
      if (!Object.hasOwn(item, field)) {
        fieldErrors[key] = ['REQUIRED'];
      } else if (field === 'productId') {
        if (!Number.isSafeInteger(item.productId) || item.productId < 1) {
          fieldErrors[key] = ['INVALID_FORMAT'];
        }
      } else if (
        typeof item[field] !== 'number' ||
        !Number.isFinite(item[field]) ||
        item[field] < 0
      ) {
        fieldErrors[key] = ['INVALID_FORMAT'];
      }
    }
  });
  return fieldErrors;
}

function compareBatchesFefo(left, right) {
  const leftExpiry = left.expiryDate;
  const rightExpiry = right.expiryDate;
  if (leftExpiry === null && rightExpiry === null) return left.id - right.id;
  if (leftExpiry === null) return 1;
  if (rightExpiry === null) return -1;
  if (leftExpiry !== rightExpiry) return leftExpiry < rightExpiry ? -1 : 1;
  return left.id - right.id;
}

function recommendedQuantity(product, newStock) {
  if (!(product.packageSize > 0)) return 0;
  return Math.max(
    0,
    Math.ceil((4 * product.dailyConsumption - newStock) / product.packageSize) *
      product.packageSize,
  );
}

function updateShiftToday(inventory, product, newStock, metrics) {
  const today = inventory.today;
  const row = today.lowStock.find(
    (alert) =>
      alert.productId === product.id && alert.productName === product.name,
  );
  if (metrics.status === 'LOW' || metrics.status === 'CRITICAL') {
    if (row) {
      row.status = metrics.status;
      row.daysRemaining = metrics.daysRemaining;
    } else {
      today.lowStock.push({
        productId: product.id,
        productName: product.name,
        unit: product.unit,
        status: metrics.status,
        daysRemaining: metrics.daysRemaining,
        recommendedOrderQuantity: recommendedQuantity(product, newStock),
      });
    }
    if (today.purchaseBanner?.urgentNotice?.productId === product.id) {
      today.purchaseBanner.urgentNotice.daysRemaining = metrics.daysRemaining;
    }
  } else {
    if (row) {
      today.lowStock = today.lowStock.filter((alert) => alert !== row);
    }
    if (today.purchaseBanner?.urgentNotice?.productId === product.id) {
      delete today.purchaseBanner.urgentNotice;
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

export function createShiftHandlers(
  scenario,
  { origin = '', inventory = createMockInventory() } = {},
) {
  return [
    http.post(`${origin}/api/shift-close`, async ({ cookies, request }) => {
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
      const body = await readShiftBody(request);
      if (body instanceof globalThis.Response) return body;
      const fieldErrors = validateShiftItems(body);
      if (Object.keys(fieldErrors).length > 0) {
        return mockAuthProblem('VALIDATION_FAILED', { fieldErrors });
      }

      const productsById = new Map();
      for (const item of body.items) {
        if (!productsById.has(item.productId)) {
          const product = inventory.products.find(
            (candidate) => candidate.id === item.productId,
          );
          if (!product || isArchivedProduct(inventory, product.id)) {
            return productNotFound();
          }
          productsById.set(item.productId, product);
        }
      }

      const fixtureDate = inventory.today.businessDate;
      const closedAt = `${fixtureDate}T12:00:00+02:00`;
      const counters = {
        nextBatchId: inventory.nextBatchId,
        nextMovementId: inventory.nextMovementId,
      };
      const stages = new Map();
      const availabilityErrors = {};

      function stageFor(product) {
        let stage = stages.get(product.id);
        if (stage) return stage;
        const existingDetail = inventory.details[product.id] ?? null;
        const batches = existingDetail
          ? globalThis.structuredClone(existingDetail.batches)
          : [];
        const modelledQuantity = batches.reduce(
          (sum, batch) => sum + batch.remainingQuantity,
          0,
        );
        const unmodelledQuantity = product.currentStock - modelledQuantity;
        let openingBatch = null;
        if (unmodelledQuantity > 0) {
          const expiryDate = product.nearestExpiryDate ?? null;
          openingBatch = {
            id: null,
            receivedDate: fixtureDate,
            expiryDate,
            remainingQuantity: unmodelledQuantity,
            initialQuantity: unmodelledQuantity,
            status: batchStatus(expiryDate, fixtureDate),
          };
        }
        stage = {
          product,
          existingDetail,
          batches,
          openingBatch,
          openingMaterialized: false,
          remainingStock: product.currentStock,
          deducted: 0,
          movements: [],
        };
        stages.set(product.id, stage);
        return stage;
      }

      function materializeOpening(stage) {
        if (!stage.openingBatch || stage.openingMaterialized) return;
        stage.openingBatch.id = counters.nextBatchId;
        counters.nextBatchId += 1;
        stage.batches.push(stage.openingBatch);
        stage.openingMaterialized = true;
      }

      function deduct(stage, amount, type) {
        if (amount <= 0) return;
        materializeOpening(stage);
        let remaining = amount;
        const candidates = stage.batches
          .filter((batch) => batch.remainingQuantity > 0)
          .sort(compareBatchesFefo);
        for (const batch of candidates) {
          if (remaining <= 0) break;
          const taken = Math.min(batch.remainingQuantity, remaining);
          if (taken <= 0) continue;
          batch.remainingQuantity -= taken;
          remaining -= taken;
          stage.movements.push({
            id: counters.nextMovementId,
            type,
            quantity: taken,
            createdAt: closedAt,
            performedBy: session.account.username,
          });
          counters.nextMovementId += 1;
        }
      }

      body.items.forEach((item, index) => {
        const product = productsById.get(item.productId);
        const stage = stageFor(product);
        const combined = item.usedQuantity + item.spoiledQuantity;
        if (combined > stage.remainingStock) {
          availabilityErrors[`items[${index}].usedQuantity`] = [
            'INVALID_FORMAT',
          ];
          return;
        }
        deduct(stage, item.usedQuantity, 'USED');
        deduct(stage, item.spoiledQuantity, 'SPOILED');
        stage.deducted += combined;
        stage.remainingStock -= combined;
      });

      if (Object.keys(availabilityErrors).length > 0) {
        return mockAuthProblem('VALIDATION_FAILED', {
          fieldErrors: availabilityErrors,
        });
      }

      for (const stage of stages.values()) {
        if (stage.deducted <= 0) continue;
        const { product } = stage;
        const newStock = stage.remainingStock;
        const sortedBatches = sortBatches(stage.batches);
        const metrics = productMetrics(
          product,
          newStock,
          stage.batches,
          fixtureDate,
        );
        product.currentStock = newStock;
        product.daysRemaining = metrics.daysRemaining;
        product.status = metrics.status;
        product.nearestExpiryDate = metrics.nearestExpiryDate;
        if (stage.existingDetail) {
          stage.existingDetail.batches = sortedBatches;
          stage.existingDetail.recentMovements = [
            ...[...stage.movements].reverse(),
            ...stage.existingDetail.recentMovements,
          ];
          stage.existingDetail.currentStock = newStock;
          stage.existingDetail.daysRemaining = metrics.daysRemaining;
          stage.existingDetail.status = metrics.status;
        } else {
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
          detail.supplier = globalThis.structuredClone(
            suppliersById[product.supplierId],
          );
          detail.currentStock = newStock;
          detail.dailyConsumption = product.dailyConsumption;
          detail.daysRemaining = metrics.daysRemaining;
          detail.status = metrics.status;
          detail.batches = sortedBatches;
          detail.recentMovements = [...stage.movements].reverse();
          inventory.details[product.id] = detail;
        }
        updateShiftToday(inventory, product, newStock, metrics);
      }
      inventory.nextBatchId = counters.nextBatchId;
      inventory.nextMovementId = counters.nextMovementId;

      scenario.refreshActivity(sessionId);
      return HttpResponse.json(
        {
          closedAt,
          performedBy: session.account.username,
          processedItemsCount: body.items.length,
          spoiledItemsCount: body.items.filter(
            (item) => item.spoiledQuantity > 0,
          ).length,
        },
        { headers: jsonHeaders },
      );
    }),
  ];
}
