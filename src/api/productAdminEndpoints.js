import { mapAuthError } from './authErrors.js';
import { validateProductSummary } from './stockEndpoints.js';

export const productCategories = {
  DAIRY: 'Молочка',
  COFFEE: 'Кава',
  BAKERY: 'Випічка',
  SYRUPS: 'Сиропи',
  PACKAGING: 'Упаковка',
  GROCERY: 'Бакалія',
};
export const productUnits = { KG: 'кг', L: 'л', PCS: 'шт' };

const isAtLeast = (value, minimum) =>
  Number.isFinite(value) && value >= minimum;
const isPositiveInteger = (value) => Number.isSafeInteger(value) && value >= 1;

const productFields = {
  name: [
    (value) =>
      typeof value === 'string' &&
      value.isWellFormed() &&
      value.trim().length > 0 &&
      Array.from(value).length <= 120,
    'Введіть назву до 120 символів.',
  ],
  category: [
    (value) => Object.keys(productCategories).includes(value),
    'Оберіть категорію.',
  ],
  unit: [
    (value) => Object.keys(productUnits).includes(value),
    'Оберіть одиницю виміру.',
  ],
  supplierId: [isPositiveInteger, 'Оберіть активного постачальника.'],
  packageSize: [(value) => isAtLeast(value, 0.001), 'Введіть число від 0,001.'],
  initialDailyConsumption: [
    (value) => isAtLeast(value, 0),
    'Введіть число від 0.',
  ],
  defaultShelfLifeDays: [
    (value) => value === undefined || isPositiveInteger(value),
    'Введіть ціле число днів від 1 або залиште поле порожнім.',
  ],
};

export function validateProductDraft(draft) {
  return Object.fromEntries(
    Object.entries(productFields)
      .filter(([field, [valid]]) => !valid(draft[field]))
      .map(([field, [, message]]) => [field, message]),
  );
}

function decodeJson(bytes, metadata, expectedStatus) {
  if (
    metadata.status !== expectedStatus ||
    metadata.mediaType !== 'application/json'
  ) {
    throw new TypeError('Unexpected product administration response');
  }
  return JSON.parse(
    new globalThis.TextDecoder('utf-8', { fatal: true }).decode(bytes),
  );
}

export function validSupplier(supplier) {
  return (
    supplier &&
    isPositiveInteger(supplier.id) &&
    typeof supplier.name === 'string' &&
    supplier.name.trim() !== '' &&
    typeof supplier.phone === 'string' &&
    Number.isSafeInteger(supplier.deliveryDays) &&
    (supplier.deliveryNote == null || typeof supplier.deliveryNote === 'string')
  );
}

function mapProductProblem(problem, { status }) {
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
    Object.entries(productFields)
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
    message: 'Перевірте дані продукту.',
  };
}

export function createProductAdminEndpoints(request) {
  return {
    async listSuppliers({ signal } = {}) {
      const data = await request(
        '/api/suppliers',
        { signal },
        {
          decodeSuccess(bytes, metadata) {
            return decodeJson(bytes, metadata, 200);
          },
        },
      );
      if (
        !Array.isArray(data?.items) ||
        !data.items.every(validSupplier) ||
        new Set(data.items.map(({ id }) => id)).size !== data.items.length
      ) {
        throw new TypeError('Invalid supplier list');
      }
      return data.items;
    },
    updateProduct(productId, draft) {
      return request(
        `/api/products/${productId}`,
        {
          method: 'PUT',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        },
        {
          protectedWrite: true,
          mapProblem: mapProductProblem,
          decodeSuccess(bytes, metadata) {
            const product = decodeJson(bytes, metadata, 200);
            validateProductSummary(product);
            if (product.id !== productId)
              throw new TypeError('Product id mismatch');
            return product;
          },
        },
      );
    },
    createProduct(draft) {
      return request(
        '/api/products',
        {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        },
        {
          protectedWrite: true,
          mapProblem: mapProductProblem,
          decodeSuccess(bytes, metadata) {
            const product = decodeJson(bytes, metadata, 201);
            validateProductSummary(product);
            if (product.currentStock !== 0)
              throw new TypeError('Expected zero stock');
            return product;
          },
        },
      );
    },
    archiveProduct(productId) {
      return request(
        `/api/products/${productId}`,
        {
          method: 'DELETE',
          redirect: 'error',
        },
        {
          protectedWrite: true,
          mapProblem: mapProductProblem,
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
