import { mapAuthError } from './authErrors.js';
import { validSupplier } from './productAdminEndpoints.js';

const supplierFields = {
  name: [
    (value) =>
      typeof value === 'string' &&
      value.isWellFormed() &&
      value.trim().length > 0 &&
      Array.from(value).length <= 120,
    'Введіть назву до 120 символів.',
  ],
  phone: [
    (value) =>
      typeof value === 'string' &&
      value.isWellFormed() &&
      value.trim().length > 0 &&
      Array.from(value).length <= 40,
    'Введіть телефон до 40 символів.',
  ],
  deliveryDays: [
    (value) => Number.isSafeInteger(value) && value >= 1,
    'Введіть ціле число днів від 1.',
  ],
  deliveryNote: [
    (value) =>
      value === undefined ||
      (typeof value === 'string' && Array.from(value).length <= 255),
    'Примітка має бути до 255 символів.',
  ],
};

export function validateSupplierDraft(draft) {
  return Object.fromEntries(
    Object.entries(supplierFields)
      .filter(([field, [valid]]) => !valid(draft[field]))
      .map(([field, [, message]]) => [field, message]),
  );
}

function decodeJson(bytes, metadata, expectedStatus) {
  if (
    metadata.status !== expectedStatus ||
    metadata.mediaType !== 'application/json'
  ) {
    throw new TypeError('Unexpected supplier administration response');
  }
  return JSON.parse(
    new globalThis.TextDecoder('utf-8', { fatal: true }).decode(bytes),
  );
}

function mapSupplierProblem(problem, { status }) {
  if (
    status === 409 &&
    problem?.status === 409 &&
    problem?.code === 'SUPPLIER_HAS_ACTIVE_PRODUCTS' &&
    typeof problem.type === 'string' &&
    typeof problem.title === 'string'
  ) {
    return {
      code: 'SUPPLIER_HAS_ACTIVE_PRODUCTS',
      message:
        'Активні продукти досі використовують цього постачальника, тому його не можна архівувати.',
    };
  }
  if (
    status !== 422 ||
    problem?.status !== 422 ||
    typeof problem.type !== 'string' ||
    typeof problem.title !== 'string' ||
    typeof problem.code !== 'string'
  ) {
    return mapAuthError(status, problem);
  }
  const fieldErrors = Object.fromEntries(
    Object.entries(supplierFields)
      .filter(([field]) => {
        const codes = problem.fieldErrors?.[field];
        return (
          Array.isArray(codes) &&
          codes.length > 0 &&
          codes.every((code) => typeof code === 'string')
        );
      })
      .map(([field, [, message]]) => [field, message]),
  );
  return {
    code: 'VALIDATION_FAILED',
    fieldErrors,
    message: 'Перевірте дані постачальника.',
  };
}

export function createSupplierAdminEndpoints(request) {
  return {
    updateSupplier(supplierId, draft) {
      return request(
        `/api/suppliers/${supplierId}`,
        {
          method: 'PUT',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        },
        {
          protectedWrite: true,
          mapProblem: mapSupplierProblem,
          decodeSuccess(bytes, metadata) {
            const supplier = decodeJson(bytes, metadata, 200);
            if (!validSupplier(supplier)) {
              throw new TypeError('Invalid updated supplier');
            }
            if (supplier.id !== supplierId) {
              throw new TypeError('Supplier id mismatch');
            }
            return supplier;
          },
        },
      );
    },
    createSupplier(draft) {
      return request(
        '/api/suppliers',
        {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        },
        {
          protectedWrite: true,
          mapProblem: mapSupplierProblem,
          decodeSuccess(bytes, metadata) {
            const supplier = decodeJson(bytes, metadata, 201);
            if (!validSupplier(supplier)) {
              throw new TypeError('Invalid created supplier');
            }
            return supplier;
          },
        },
      );
    },
    archiveSupplier(supplierId) {
      return request(
        `/api/suppliers/${supplierId}`,
        {
          method: 'DELETE',
          redirect: 'error',
        },
        {
          protectedWrite: true,
          mapProblem: mapSupplierProblem,
          decodeSuccess(bytes, metadata) {
            if (metadata.status !== 204 || bytes.byteLength !== 0) {
              throw new TypeError('Expected empty 204 archive response');
            }
            return null;
          },
        },
      );
    },
  };
}
