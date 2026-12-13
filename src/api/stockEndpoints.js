import { parseAuthProblem } from './authErrors.js';

const utf8 = new globalThis.TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});
const units = new Set(['KG', 'L', 'PCS']);
const categories = new Set([
  'DAIRY',
  'COFFEE',
  'BAKERY',
  'SYRUPS',
  'PACKAGING',
  'GROCERY',
]);
const stockStatuses = new Set(['OK', 'LOW', 'EXPIRING', 'CRITICAL', 'EXPIRED']);
const movementTypes = new Set(['RECEIVED', 'USED', 'SPOILED']);

// See docs/api/stock.openapi.yaml. The server owns filtering, counts,
// classification, FEFO ordering and movement ordering; the frontend only
// checks the wire shape and returns the payload unchanged.
function requireContract(condition) {
  if (!condition) throw new Error('Invalid stock response');
}

function requireUniqueJsonMembers(body) {
  // The caller has checked JSON syntax. Match whole strings so braces and
  // key-like text inside values cannot affect the current object's key set.
  const tokens = /[{}]|("(?:[^"\\]|\\[\s\S])*")([ \t\r\n]*:)?/g;
  const objects = [];
  for (const [token, quotedKey, colon] of body.matchAll(tokens)) {
    if (token === '{') {
      objects.push(new Set());
    } else if (token === '}') {
      objects.pop();
    } else if (colon) {
      const key = JSON.parse(quotedKey);
      const members = objects.at(-1);
      requireContract(!members.has(key));
      members.add(key);
    }
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactFields(value, ...fields) {
  return (
    isRecord(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}

function hasOnlyFields(value, required, optional) {
  if (!isRecord(value)) return false;
  const allowed = new Set([...required, ...optional]);
  return (
    required.every((field) => Object.hasOwn(value, field)) &&
    Object.keys(value).every((field) => allowed.has(field))
  );
}

function isSafeInteger(value) {
  return Number.isSafeInteger(value);
}

function isNonNegativeSafeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isQuantity(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isCalendarDate(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isDateTime(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(
      value,
    ) &&
    isCalendarDate(value.slice(0, 10)) &&
    Number.isFinite(Date.parse(value))
  );
}

function isText(value) {
  return typeof value === 'string' && value.length > 0 && value.isWellFormed();
}

function isOptionalNullableShelfLife(value) {
  return value === null || (Number.isSafeInteger(value) && value >= 0);
}

export function validateProductSummary(item) {
  requireContract(
    hasOnlyFields(
      item,
      [
        'id',
        'name',
        'category',
        'unit',
        'supplierId',
        'supplierName',
        'packageSize',
        'currentStock',
        'dailyConsumption',
        'daysRemaining',
        'status',
      ],
      ['defaultShelfLifeDays', 'nearestExpiryDate'],
    ) &&
      isSafeInteger(item.id) &&
      isText(item.name) &&
      categories.has(item.category) &&
      units.has(item.unit) &&
      isSafeInteger(item.supplierId) &&
      isText(item.supplierName) &&
      (!Object.hasOwn(item, 'defaultShelfLifeDays') ||
        isOptionalNullableShelfLife(item.defaultShelfLifeDays)) &&
      isQuantity(item.packageSize) &&
      isQuantity(item.currentStock) &&
      isQuantity(item.dailyConsumption) &&
      (item.daysRemaining === null || isQuantity(item.daysRemaining)) &&
      (!Object.hasOwn(item, 'nearestExpiryDate') ||
        item.nearestExpiryDate === null ||
        isCalendarDate(item.nearestExpiryDate)) &&
      stockStatuses.has(item.status),
  );
}

function validateProductList(payload) {
  requireContract(
    hasExactFields(payload, 'totalCount', 'attentionCount', 'items') &&
      isNonNegativeSafeInteger(payload.totalCount) &&
      isNonNegativeSafeInteger(payload.attentionCount) &&
      Array.isArray(payload.items),
  );
  payload.items.forEach(validateProductSummary);
  return payload;
}

function validateSupplier(supplier) {
  requireContract(
    hasExactFields(supplier, 'id', 'name', 'deliveryDays') &&
      isSafeInteger(supplier.id) &&
      isText(supplier.name) &&
      isNonNegativeSafeInteger(supplier.deliveryDays),
  );
}

function validateBatch(batch) {
  requireContract(
    hasOnlyFields(
      batch,
      ['id', 'receivedDate', 'remainingQuantity', 'initialQuantity', 'status'],
      ['expiryDate'],
    ) &&
      isSafeInteger(batch.id) &&
      isCalendarDate(batch.receivedDate) &&
      (!Object.hasOwn(batch, 'expiryDate') ||
        batch.expiryDate === null ||
        isCalendarDate(batch.expiryDate)) &&
      isQuantity(batch.remainingQuantity) &&
      isQuantity(batch.initialQuantity) &&
      stockStatuses.has(batch.status),
  );
}

function validateMovement(movement) {
  requireContract(
    hasExactFields(
      movement,
      'id',
      'type',
      'quantity',
      'createdAt',
      'performedBy',
    ) &&
      isSafeInteger(movement.id) &&
      movementTypes.has(movement.type) &&
      isQuantity(movement.quantity) &&
      isDateTime(movement.createdAt) &&
      isText(movement.performedBy),
  );
}

function validateProductDetail(payload, requestedId) {
  requireContract(
    hasOnlyFields(
      payload,
      [
        'id',
        'name',
        'category',
        'unit',
        'packageSize',
        'supplier',
        'currentStock',
        'dailyConsumption',
        'daysRemaining',
        'status',
        'batches',
        'recentMovements',
      ],
      ['defaultShelfLifeDays'],
    ) &&
      isSafeInteger(payload.id) &&
      payload.id === requestedId &&
      isText(payload.name) &&
      categories.has(payload.category) &&
      units.has(payload.unit) &&
      (!Object.hasOwn(payload, 'defaultShelfLifeDays') ||
        isOptionalNullableShelfLife(payload.defaultShelfLifeDays)) &&
      isQuantity(payload.packageSize) &&
      isQuantity(payload.currentStock) &&
      isQuantity(payload.dailyConsumption) &&
      (payload.daysRemaining === null || isQuantity(payload.daysRemaining)) &&
      stockStatuses.has(payload.status) &&
      Array.isArray(payload.batches) &&
      Array.isArray(payload.recentMovements),
  );
  validateSupplier(payload.supplier);
  payload.batches.forEach(validateBatch);
  payload.recentMovements.forEach(validateMovement);
  return payload;
}

function decodeStock(bytes, response) {
  requireContract(
    response.status === 200 &&
      response.mediaType === 'application/json' &&
      response.headers.get('Cache-Control') === 'no-store',
  );
  const body = utf8.decode(bytes);
  const payload = JSON.parse(body);
  requireUniqueJsonMembers(body);
  return payload;
}

function decodeProductList(bytes, response) {
  return validateProductList(decodeStock(bytes, response));
}

function decodeProblem(bytes) {
  const body = utf8.decode(bytes);
  const problem = parseAuthProblem(body);
  requireUniqueJsonMembers(body);
  return problem;
}

function decodeStockProblem(bytes, { status, mediaType, headers }) {
  requireContract(
    mediaType === 'application/problem+json' &&
      headers.get('Cache-Control') === 'no-store',
  );
  if (status === 401) {
    requireContract(
      headers.get('WWW-Authenticate') === 'Session realm="zapasOk"',
    );
  }
  return decodeProblem(bytes);
}

export function createStockEndpoints(request) {
  return {
    // No authProof and no unauthorizedContext override: a 401 follows the
    // normal protected-path invalidation. GET needs no CSRF proof.
    listProducts({ search, category, signal } = {}) {
      const params = new globalThis.URLSearchParams();
      if (search !== undefined && search !== null) {
        const term = String(search).trim();
        if (term) params.set('search', term);
      }
      if (
        category !== undefined &&
        category !== null &&
        String(category) !== '' &&
        String(category) !== 'Усі'
      ) {
        params.set('category', String(category));
      }
      const query = params.toString();
      return request(
        query ? `/api/products?${query}` : '/api/products',
        { method: 'GET', signal, redirect: 'error', cache: 'no-store' },
        { decodeSuccess: decodeProductList, decodeProblem: decodeStockProblem },
      );
    },
    getProduct(id, { signal } = {}) {
      const decodeProductDetail = (bytes, response) =>
        validateProductDetail(decodeStock(bytes, response), id);
      return request(
        `/api/products/${encodeURIComponent(String(id))}`,
        { method: 'GET', signal, redirect: 'error', cache: 'no-store' },
        {
          decodeSuccess: decodeProductDetail,
          decodeProblem: decodeStockProblem,
        },
      );
    },
  };
}
