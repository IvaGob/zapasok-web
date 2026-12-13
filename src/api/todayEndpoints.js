import { parseAuthProblem } from './authErrors.js';

const utf8 = new globalThis.TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});
const units = new Set(['KG', 'L', 'PCS']);
const stockStatuses = new Set(['LOW', 'CRITICAL']);

// See docs/api/today.openapi.yaml. The server owns alert membership,
// ordering, forecasts and purchase recommendations; the frontend only
// checks the wire shape and returns the payload unchanged.
function requireContract(condition) {
  if (!condition) throw new Error('Invalid today response');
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

function isTimeZone(value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  try {
    globalThis.Intl.DateTimeFormat(undefined, { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function isUpdatedAt(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(
      value,
    ) &&
    isCalendarDate(value.slice(0, 10)) &&
    Number.isFinite(Date.parse(value))
  );
}

function isProductName(value) {
  return typeof value === 'string' && value.length > 0 && value.isWellFormed();
}

function validateSummary(summary) {
  requireContract(
    hasExactFields(
      summary,
      'expiringTodayCount',
      'useFirstCount',
      'lowStockCount',
      'totalProductsCount',
    ) &&
      [
        'expiringTodayCount',
        'useFirstCount',
        'lowStockCount',
        'totalProductsCount',
      ].every((field) => isNonNegativeSafeInteger(summary[field])),
  );
}

function validateExpiringBatchAlert(alert) {
  requireContract(
    hasExactFields(
      alert,
      'productId',
      'productName',
      'batchId',
      'remainingQuantity',
      'unit',
      'receivedDate',
      'expiryDate',
      'daysOverdue',
    ) &&
      isNonNegativeSafeInteger(alert.productId) &&
      isProductName(alert.productName) &&
      isNonNegativeSafeInteger(alert.batchId) &&
      isQuantity(alert.remainingQuantity) &&
      units.has(alert.unit) &&
      isCalendarDate(alert.receivedDate) &&
      isCalendarDate(alert.expiryDate) &&
      isNonNegativeSafeInteger(alert.daysOverdue),
  );
}

function validateUseFirstAlert(alert) {
  requireContract(
    hasExactFields(
      alert,
      'productId',
      'productName',
      'batchId',
      'atRiskQuantity',
      'batchRemainingQuantity',
      'unit',
      'expiryDate',
    ) &&
      isNonNegativeSafeInteger(alert.productId) &&
      isProductName(alert.productName) &&
      isNonNegativeSafeInteger(alert.batchId) &&
      isQuantity(alert.atRiskQuantity) &&
      isQuantity(alert.batchRemainingQuantity) &&
      units.has(alert.unit) &&
      isCalendarDate(alert.expiryDate),
  );
}

function validateLowStockAlert(alert, restricted) {
  requireContract(
    hasOnlyFields(
      alert,
      ['productId', 'productName', 'unit', 'status'],
      ['daysRemaining', 'recommendedOrderQuantity'],
    ) &&
      (!restricted || !Object.hasOwn(alert, 'recommendedOrderQuantity')) &&
      isNonNegativeSafeInteger(alert.productId) &&
      isProductName(alert.productName) &&
      units.has(alert.unit) &&
      stockStatuses.has(alert.status) &&
      (!Object.hasOwn(alert, 'daysRemaining') ||
        isQuantity(alert.daysRemaining)) &&
      (!Object.hasOwn(alert, 'recommendedOrderQuantity') ||
        isQuantity(alert.recommendedOrderQuantity)),
  );
}

function validatePurchaseBanner(banner) {
  requireContract(
    hasOnlyFields(banner, ['suppliersCount', 'itemsCount'], ['urgentNotice']) &&
      Number.isSafeInteger(banner.suppliersCount) &&
      banner.suppliersCount >= 1 &&
      Number.isSafeInteger(banner.itemsCount) &&
      banner.itemsCount >= 1,
  );
  if (!Object.hasOwn(banner, 'urgentNotice')) return;
  const { urgentNotice } = banner;
  requireContract(
    hasExactFields(
      urgentNotice,
      'productId',
      'productName',
      'supplierDeliveryDays',
      'daysRemaining',
    ) &&
      isNonNegativeSafeInteger(urgentNotice.productId) &&
      isProductName(urgentNotice.productName) &&
      isNonNegativeSafeInteger(urgentNotice.supplierDeliveryDays) &&
      isQuantity(urgentNotice.daysRemaining),
  );
}

function validateConsumptionChart(chart) {
  requireContract(
    hasExactFields(
      chart,
      'productId',
      'productName',
      'unit',
      'average7Days',
      'points',
    ) &&
      isNonNegativeSafeInteger(chart.productId) &&
      isProductName(chart.productName) &&
      units.has(chart.unit) &&
      isQuantity(chart.average7Days) &&
      Array.isArray(chart.points) &&
      chart.points.length === 14,
  );
  for (const point of chart.points) {
    requireContract(
      hasExactFields(point, 'date', 'usedQuantity') &&
        isCalendarDate(point.date) &&
        isQuantity(point.usedQuantity),
    );
  }
}

function validateToday(payload, restricted) {
  requireContract(
    hasOnlyFields(
      payload,
      [
        'businessDate',
        'businessTimeZone',
        'alertsCount',
        'summary',
        'expiringToday',
        'useFirst',
        'lowStock',
      ],
      ['updatedAt', 'purchaseBanner', 'consumptionChart'],
    ) &&
      (!restricted || !Object.hasOwn(payload, 'purchaseBanner')) &&
      isCalendarDate(payload.businessDate) &&
      isTimeZone(payload.businessTimeZone) &&
      isNonNegativeSafeInteger(payload.alertsCount) &&
      (!Object.hasOwn(payload, 'updatedAt') || isUpdatedAt(payload.updatedAt)),
  );
  validateSummary(payload.summary);
  requireContract(
    Array.isArray(payload.expiringToday) &&
      Array.isArray(payload.useFirst) &&
      Array.isArray(payload.lowStock),
  );
  payload.expiringToday.forEach(validateExpiringBatchAlert);
  payload.useFirst.forEach(validateUseFirstAlert);
  payload.lowStock.forEach((alert) => validateLowStockAlert(alert, restricted));
  requireContract(
    payload.summary.expiringTodayCount === payload.expiringToday.length &&
      payload.summary.useFirstCount === payload.useFirst.length &&
      payload.summary.lowStockCount === payload.lowStock.length &&
      payload.alertsCount ===
        payload.expiringToday.length +
          payload.useFirst.length +
          payload.lowStock.length,
  );
  if (Object.hasOwn(payload, 'purchaseBanner')) {
    validatePurchaseBanner(payload.purchaseBanner);
  }
  if (Object.hasOwn(payload, 'consumptionChart')) {
    validateConsumptionChart(payload.consumptionChart);
  }
  return payload;
}

function decodeToday(bytes, response, restricted) {
  requireContract(
    response.status === 200 &&
      response.mediaType === 'application/json' &&
      response.headers.get('Cache-Control') === 'no-store',
  );
  const body = utf8.decode(bytes);
  const payload = JSON.parse(body);
  requireUniqueJsonMembers(body);
  return validateToday(payload, restricted);
}

function decodeProblem(bytes) {
  const body = utf8.decode(bytes);
  const problem = parseAuthProblem(body);
  requireUniqueJsonMembers(body);
  return problem;
}

function decodeTodayProblem(bytes, { status, mediaType, headers }) {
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

export function createTodayEndpoints(request, { getRole } = {}) {
  return {
    // No authProof and no unauthorizedContext override: a 401 follows the
    // normal protected-path invalidation. GET needs no CSRF proof.
    getToday({ signal } = {}) {
      // When a role source is supplied, Owner-only fields are rejected for
      // every non-Owner role before the payload is returned. Without a
      // role source the wire-shape validation above is unchanged; the
      // AuthProvider boundary applies the same rejection in production.
      const restricted =
        getRole !== undefined && getRole !== null
          ? getRole() !== 'Owner'
          : false;
      return request(
        '/api/today',
        { method: 'GET', signal, redirect: 'error', cache: 'no-store' },
        {
          decodeSuccess: (bytes, response) =>
            decodeToday(bytes, response, restricted),
          decodeProblem: decodeTodayProblem,
        },
      );
    },
  };
}
