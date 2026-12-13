import {
  isRecognizedAuthProblem,
  mapAuthError,
  parseAuthProblem,
} from './authErrors.js';

const utf8 = new globalThis.TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});
const receiptFields = ['productId', 'quantity', 'receivedDate', 'expiryDate'];
const receiptStatuses = new Set([
  'OK',
  'LOW',
  'EXPIRING',
  'CRITICAL',
  'EXPIRED',
]);
const receiptValidationMessages = {
  REQUIRED: 'Заповніть це поле.',
  INVALID_FORMAT: 'Перевірте формат введених даних.',
  TOO_SHORT: 'Значення закоротке.',
  TOO_LONG: 'Значення задовге.',
  ALL_DECIMAL_DIGITS: 'Пароль не може складатися лише з цифр.',
  ALL_WHITESPACE: 'Пароль не може складатися лише з пробільних символів.',
  MISMATCH: 'Паролі не збігаються.',
  INVALID_UNICODE: 'Введіть коректні символи.',
};

// See docs/api/receipt.openapi.yaml and
// specs/005-stock-receiving/data-model.md. The server owns commitment,
// stock totals and classification; the frontend only checks the wire shape
// and returns the payload unchanged.
function requireContract(condition) {
  if (!condition) throw new Error('Invalid receipt response');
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

function isQuantity(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

// See specs/005-stock-receiving/data-model.md, Confirmation.productId,
// Confirmation.batchId, Confirmation.movementId, Confirmation.newStock,
// Confirmation.daysRemaining and Confirmation.status. The confirmation is
// bound to the submitted product; no stock projection is derived here.
function validateConfirmation(payload, productId) {
  requireContract(
    hasExactFields(
      payload,
      'batchId',
      'movementId',
      'productId',
      'newStock',
      'daysRemaining',
      'status',
    ) &&
      isSafeInteger(payload.batchId) &&
      payload.batchId >= 1 &&
      isSafeInteger(payload.movementId) &&
      payload.movementId >= 1 &&
      isSafeInteger(payload.productId) &&
      payload.productId >= 1 &&
      payload.productId === productId &&
      isQuantity(payload.newStock) &&
      typeof payload.daysRemaining === 'number' &&
      Number.isFinite(payload.daysRemaining) &&
      receiptStatuses.has(payload.status),
  );
  return payload;
}

function decodeReceiptProblem(bytes, { mediaType }) {
  requireContract(mediaType === 'application/problem+json');
  const body = utf8.decode(bytes);
  const problem = parseAuthProblem(body);
  requireUniqueJsonMembers(body);
  return problem;
}

function mapReceiptProblem(body, { status, retryAfter, recoveryRequest }) {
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
        receiptFields.includes(field) &&
        Array.isArray(codes) &&
        codes.length > 0 &&
        new Set(codes).size === codes.length &&
        codes.every(
          (code) =>
            typeof code === 'string' &&
            Object.hasOwn(receiptValidationMessages, code),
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
        codes.map((code) => receiptValidationMessages[code]),
      ]),
    ),
  };
}

export function createReceiptEndpoints(request) {
  return {
    // No unauthorizedContext override: a 401 follows the normal
    // protected-path invalidation. protectedWrite opts this exact POST into
    // same-session proof acquired before dispatch; the client never retries
    // the mutation and discards a rejected proof for a future explicit call.
    createReceipt(
      { productId, quantity, receivedDate, expiryDate },
      { signal } = {},
    ) {
      const body = { productId, quantity, receivedDate };
      if (
        expiryDate !== undefined &&
        expiryDate !== null &&
        !(typeof expiryDate === 'string' && expiryDate.trim() === '')
      ) {
        body.expiryDate = expiryDate;
      }
      const decodeReceipt = (bytes, response) => {
        requireContract(
          response.status === 201 && response.mediaType === 'application/json',
        );
        const text = utf8.decode(bytes);
        const payload = JSON.parse(text);
        requireUniqueJsonMembers(text);
        return validateConfirmation(payload, productId);
      };
      return request(
        '/api/receipts',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal,
          redirect: 'error',
        },
        {
          decodeSuccess: decodeReceipt,
          decodeProblem: decodeReceiptProblem,
          mapProblem: mapReceiptProblem,
          protectedWrite: true,
        },
      );
    },
  };
}
