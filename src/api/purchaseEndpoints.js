import { parseAuthProblem } from './authErrors.js';

const utf8 = new globalThis.TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});
const units = new Set(['KG', 'L', 'PCS']);
const csvHeader =
  'Постачальник,Телефон,Днів доставки,Продукт,Кількість,Одиниця,Терміново';

// See docs/api/purchase.openapi.yaml. The server owns supplier grouping and
// ordering, item quantities and urgency; the frontend only checks the wire
// shape and returns the payload unchanged.
function requireContract(condition) {
  if (!condition) throw new Error('Invalid purchase response');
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

function isSafeInteger(value) {
  return Number.isSafeInteger(value);
}

function isNonNegativeSafeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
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

function isNonBlankText(value) {
  return (
    typeof value === 'string' && value.trim().length > 0 && value.isWellFormed()
  );
}

function validateItem(item) {
  requireContract(
    hasExactFields(
      item,
      'productId',
      'productName',
      'quantity',
      'unit',
      'urgent',
    ) &&
      isSafeInteger(item.productId) &&
      isNonBlankText(item.productName) &&
      typeof item.quantity === 'number' &&
      Number.isFinite(item.quantity) &&
      item.quantity > 0 &&
      units.has(item.unit) &&
      typeof item.urgent === 'boolean',
  );
}

function validateSupplier(supplier) {
  requireContract(
    hasExactFields(
      supplier,
      'supplierId',
      'supplierName',
      'phone',
      'deliveryDays',
      'items',
      'formattedMessage',
    ) &&
      isSafeInteger(supplier.supplierId) &&
      isNonBlankText(supplier.supplierName) &&
      isNonBlankText(supplier.phone) &&
      isNonBlankText(supplier.formattedMessage) &&
      isNonNegativeSafeInteger(supplier.deliveryDays) &&
      Array.isArray(supplier.items) &&
      supplier.items.length > 0,
  );
  supplier.items.forEach(validateItem);
}

function validatePurchasePlan(payload) {
  requireContract(
    hasExactFields(
      payload,
      'generatedAt',
      'suppliersCount',
      'itemsCount',
      'suppliers',
    ) &&
      isDateTime(payload.generatedAt) &&
      isNonNegativeSafeInteger(payload.suppliersCount) &&
      isNonNegativeSafeInteger(payload.itemsCount) &&
      Array.isArray(payload.suppliers),
  );
  payload.suppliers.forEach(validateSupplier);
  const supplierIds = new Set(payload.suppliers.map((s) => s.supplierId));
  requireContract(
    supplierIds.size === payload.suppliers.length &&
      payload.suppliersCount === payload.suppliers.length &&
      payload.itemsCount ===
        payload.suppliers.reduce((total, s) => total + s.items.length, 0),
  );
  return payload;
}

function decodePurchasePlan(bytes, response) {
  requireContract(
    response.status === 200 &&
      response.mediaType === 'application/json' &&
      response.headers.get('Cache-Control') === 'no-store',
  );
  const body = utf8.decode(bytes);
  const payload = JSON.parse(body);
  requireUniqueJsonMembers(body);
  return validatePurchasePlan(payload);
}

function hasAttachmentDisposition(value) {
  if (typeof value !== 'string') return false;
  const segments = value.split(';');
  return (
    segments[0].trim().toLowerCase() === 'attachment' &&
    segments.some((segment) =>
      segment.trim().toLowerCase().startsWith('filename='),
    )
  );
}

function decodePurchaseCsv(bytes, response) {
  requireContract(
    response.status === 200 &&
      response.mediaType === 'text/csv' &&
      response.headers.get('Cache-Control') === 'no-store' &&
      hasAttachmentDisposition(response.headers.get('Content-Disposition')),
  );
  const text = utf8.decode(bytes);
  const firstLine = /^[^\r\n]*/.exec(text)[0];
  requireContract(firstLine === csvHeader);
  return bytes;
}

function decodeProblem(bytes) {
  const body = utf8.decode(bytes);
  const problem = parseAuthProblem(body);
  requireUniqueJsonMembers(body);
  return problem;
}

function decodePurchaseProblem(bytes, { status, mediaType, headers }) {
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

export function createPurchaseEndpoints(request) {
  return {
    // No authProof and no unauthorizedContext override: a 401 follows the
    // normal protected-path invalidation. GET needs no CSRF proof.
    getPurchasePlan({ signal } = {}) {
      return request(
        '/api/purchase',
        { method: 'GET', signal, redirect: 'error', cache: 'no-store' },
        {
          decodeSuccess: decodePurchasePlan,
          decodeProblem: decodePurchaseProblem,
        },
      );
    },
    exportPurchaseCsv({ signal } = {}) {
      return request(
        '/api/purchase/csv',
        { method: 'GET', signal, redirect: 'error', cache: 'no-store' },
        {
          decodeSuccess: decodePurchaseCsv,
          decodeProblem: decodePurchaseProblem,
        },
      );
    },
  };
}
