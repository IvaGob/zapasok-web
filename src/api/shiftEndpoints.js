import {
  isRecognizedAuthProblem,
  mapAuthError,
  parseAuthProblem,
} from './authErrors.js';

const utf8 = new globalThis.TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});
const shiftItemField =
  /^items\[(0|[1-9]\d*)\]\.(productId|usedQuantity|spoiledQuantity)$/;
const shiftValidationMessages = {
  REQUIRED: 'Заповніть це поле.',
  INVALID_FORMAT: 'Перевірте формат введених даних.',
};

// See docs/api/shift.openapi.yaml and
// specs/006-shift-closing/data-model.md. The server owns commitment,
// availability checks and counts; the frontend only checks the wire shape
// and returns the payload unchanged.
function requireContract(condition) {
  if (!condition) throw new Error('Invalid shift response');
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

// See specs/006-shift-closing/data-model.md, Confirmation.closedAt,
// Confirmation.performedBy, Confirmation.processedItemsCount and
// Confirmation.spoiledItemsCount. The confirmation is bound to the
// submitted items; malformed or inconsistent success is uncertain.
function validateConfirmation(payload, submittedItems) {
  const items = Array.isArray(submittedItems) ? submittedItems : [];
  const expectedSpoiled = items.filter(
    (item) => item?.spoiledQuantity > 0,
  ).length;
  requireContract(
    hasExactFields(
      payload,
      'closedAt',
      'performedBy',
      'processedItemsCount',
      'spoiledItemsCount',
    ) &&
      isDateTime(payload.closedAt) &&
      isText(payload.performedBy) &&
      isSafeInteger(payload.processedItemsCount) &&
      payload.processedItemsCount >= 0 &&
      payload.processedItemsCount === items.length &&
      isSafeInteger(payload.spoiledItemsCount) &&
      payload.spoiledItemsCount >= 0 &&
      payload.spoiledItemsCount === expectedSpoiled,
  );
  return payload;
}

function decodeShiftProblem(bytes, { mediaType }) {
  requireContract(mediaType === 'application/problem+json');
  const body = utf8.decode(bytes);
  const problem = parseAuthProblem(body);
  requireUniqueJsonMembers(body);
  return problem;
}

function isRecognizedShiftField(field, submittedCount) {
  if (field === 'items') return true;
  const match = shiftItemField.exec(field);
  if (!match) return false;
  return Number(match[1]) < submittedCount;
}

function mapShiftProblem(
  body,
  { status, retryAfter, recoveryRequest },
  submittedCount,
) {
  const base = mapAuthError(status, body, retryAfter, recoveryRequest);
  if (
    status !== 422 ||
    !isRecord(body) ||
    body.code !== 'VALIDATION_FAILED' ||
    !isRecord(body.fieldErrors) ||
    !isRecognizedAuthProblem(status, body)
  ) {
    return base;
  }
  const entries = Object.entries(body.fieldErrors);
  const valid =
    entries.length > 0 &&
    entries.every(
      ([field, codes]) =>
        isRecognizedShiftField(field, submittedCount) &&
        Array.isArray(codes) &&
        codes.length > 0 &&
        new Set(codes).size === codes.length &&
        codes.every(
          (code) =>
            typeof code === 'string' &&
            Object.hasOwn(shiftValidationMessages, code),
        ),
    );
  if (!valid) return base;
  return {
    ...base,
    code: 'VALIDATION_FAILED',
    message: 'Перевірте введені дані.',
    fieldCodes: Object.fromEntries(entries),
    fieldErrors: Object.fromEntries(
      entries.map(([field, codes]) => [
        field,
        codes.map((code) => shiftValidationMessages[code]),
      ]),
    ),
  };
}

export function createShiftEndpoints(request) {
  return {
    // No unauthorizedContext override: a 401 follows the normal
    // protected-path invalidation. protectedWrite opts this exact POST into
    // same-session proof acquired before dispatch; the client never retries
    // the mutation and discards a rejected proof for a future explicit call.
    closeShift({ items }, { signal } = {}) {
      const submittedItems = Array.isArray(items) ? items : [];
      const body = {
        items: submittedItems.map((item) => ({
          productId: item?.productId,
          usedQuantity: item?.usedQuantity,
          spoiledQuantity: item?.spoiledQuantity,
        })),
      };
      const decodeShift = (bytes, response) => {
        requireContract(
          response.status === 200 && response.mediaType === 'application/json',
        );
        const text = utf8.decode(bytes);
        const payload = JSON.parse(text);
        requireUniqueJsonMembers(text);
        return validateConfirmation(payload, submittedItems);
      };
      return request(
        '/api/shift-close',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal,
          redirect: 'error',
        },
        {
          decodeSuccess: decodeShift,
          decodeProblem: decodeShiftProblem,
          mapProblem: (problem, context) =>
            mapShiftProblem(problem, context, submittedItems.length),
          protectedWrite: true,
        },
      );
    },
  };
}
