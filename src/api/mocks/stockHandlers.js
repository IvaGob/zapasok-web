import { http, HttpResponse } from 'msw';
import { mockAuthProblem, sessionCookieName } from './authHandlers.js';

export function isArchivedProduct(inventory, productId) {
  const archived = inventory?.archivedProductIds;
  if (!archived) return false;
  if (typeof archived.has === 'function') return archived.has(productId);
  if (Array.isArray(archived)) return archived.includes(productId);
  return false;
}

export function markProductArchived(inventory, productId) {
  if (
    !inventory.archivedProductIds ||
    typeof inventory.archivedProductIds.has !== 'function'
  ) {
    inventory.archivedProductIds = new Set(
      Array.isArray(inventory.archivedProductIds)
        ? inventory.archivedProductIds
        : [],
    );
  }
  inventory.archivedProductIds.add(productId);
}

const jsonHeaders = { 'Cache-Control': 'no-store' };

const validCategories = new Set([
  'DAIRY',
  'COFFEE',
  'BAKERY',
  'SYRUPS',
  'PACKAGING',
  'GROCERY',
]);

function supplier(id, name, deliveryDays) {
  return { id, name, deliveryDays };
}

export const suppliersById = {};

const suppliers = {
  dairy: supplier(1, 'Молочна ферма «Луг»', 2),
  coffee: supplier(2, 'Кава Плюс', 3),
  bakery: supplier(3, 'Пекарня «Колос»', 1),
  syrups: supplier(4, 'Сиропи України', 4),
  packaging: supplier(5, 'ПакТрейд', 5),
  grocery: supplier(6, 'ГуртПродукт', 3),
};

for (const entry of Object.values(suppliers)) {
  suppliersById[entry.id] = entry;
}

export const populatedProducts = [
  {
    id: 42,
    name: 'Молоко пастеризоване 2,5%',
    category: 'DAIRY',
    unit: 'L',
    supplierId: suppliers.dairy.id,
    supplierName: suppliers.dairy.name,
    defaultShelfLifeDays: 5,
    packageSize: 1,
    currentStock: 18,
    dailyConsumption: 4,
    daysRemaining: 4.5,
    nearestExpiryDate: '2026-12-14',
    status: 'OK',
  },
  {
    id: 11,
    name: 'Сир твердий',
    category: 'DAIRY',
    unit: 'KG',
    supplierId: suppliers.dairy.id,
    supplierName: suppliers.dairy.name,
    defaultShelfLifeDays: 30,
    packageSize: 1,
    currentStock: 2.5,
    dailyConsumption: 0.5,
    daysRemaining: 5,
    nearestExpiryDate: '2026-12-13',
    status: 'EXPIRING',
  },
  {
    id: 12,
    name: 'Йогурт натуральний',
    category: 'DAIRY',
    unit: 'PCS',
    supplierId: suppliers.dairy.id,
    supplierName: suppliers.dairy.name,
    packageSize: 0.25,
    currentStock: 3,
    dailyConsumption: 1,
    daysRemaining: 3,
    nearestExpiryDate: '2026-12-10',
    status: 'EXPIRED',
  },
  {
    id: 13,
    name: 'Кава мелена',
    category: 'COFFEE',
    unit: 'KG',
    supplierId: suppliers.coffee.id,
    supplierName: suppliers.coffee.name,
    defaultShelfLifeDays: 180,
    packageSize: 1,
    currentStock: 1.5,
    dailyConsumption: 1,
    daysRemaining: 1.5,
    nearestExpiryDate: '2027-03-01',
    status: 'LOW',
  },
  {
    id: 14,
    name: 'Борошно пшеничне',
    category: 'BAKERY',
    unit: 'KG',
    supplierId: suppliers.bakery.id,
    supplierName: suppliers.bakery.name,
    defaultShelfLifeDays: null,
    packageSize: 25,
    currentStock: 20,
    dailyConsumption: 10,
    daysRemaining: 2,
    nearestExpiryDate: null,
    status: 'CRITICAL',
  },
  {
    id: 15,
    name: 'Сироп карамель',
    category: 'SYRUPS',
    unit: 'L',
    supplierId: suppliers.syrups.id,
    supplierName: suppliers.syrups.name,
    defaultShelfLifeDays: 365,
    packageSize: 1,
    currentStock: 6,
    dailyConsumption: 0,
    daysRemaining: null,
    nearestExpiryDate: null,
    status: 'OK',
  },
];

export const productDetails = {
  42: {
    id: 42,
    name: 'Молоко пастеризоване 2,5%',
    category: 'DAIRY',
    unit: 'L',
    defaultShelfLifeDays: 5,
    packageSize: 1,
    supplier: suppliers.dairy,
    currentStock: 18,
    dailyConsumption: 4,
    daysRemaining: 4.5,
    status: 'OK',
    batches: [
      {
        id: 4201,
        receivedDate: '2026-12-08',
        expiryDate: '2026-12-14',
        remainingQuantity: 10,
        initialQuantity: 20,
        status: 'EXPIRING',
      },
      {
        id: 4202,
        receivedDate: '2026-12-10',
        expiryDate: null,
        remainingQuantity: 8,
        initialQuantity: 10,
        status: 'OK',
      },
    ],
    recentMovements: [
      {
        id: 9003,
        type: 'USED',
        quantity: 2,
        createdAt: '2026-12-11T08:00:00+02:00',
        performedBy: 'Олена Коваль',
      },
      {
        id: 9002,
        type: 'RECEIVED',
        quantity: 10,
        createdAt: '2026-12-10T09:30:00+02:00',
        performedBy: 'Іван Петренко',
      },
      {
        id: 9001,
        type: 'SPOILED',
        quantity: 0.5,
        createdAt: '2026-12-09T15:00:00+02:00',
        performedBy: 'Олена Коваль',
      },
    ],
  },
  14: {
    id: 14,
    name: 'Борошно пшеничне',
    category: 'BAKERY',
    unit: 'KG',
    defaultShelfLifeDays: null,
    packageSize: 25,
    supplier: suppliers.bakery,
    currentStock: 20,
    dailyConsumption: 10,
    daysRemaining: 2,
    status: 'CRITICAL',
    batches: [
      {
        id: 1401,
        receivedDate: '2026-11-20',
        expiryDate: null,
        remainingQuantity: 20,
        initialQuantity: 25,
        status: 'OK',
      },
    ],
    recentMovements: [
      {
        id: 9101,
        type: 'USED',
        quantity: 5,
        createdAt: '2026-12-11T07:00:00+02:00',
        performedBy: 'Іван Петренко',
      },
    ],
  },
};

export const populatedProductList = {
  totalCount: populatedProducts.length,
  attentionCount: populatedProducts.filter((item) => item.status !== 'OK')
    .length,
  items: populatedProducts,
};

export const emptyProductList = {
  totalCount: 0,
  attentionCount: 0,
  items: [],
};

function serviceError() {
  return HttpResponse.json(
    {
      type: 'about:blank',
      status: 500,
      title: 'Internal Server Error',
      code: 'INTERNAL_ERROR',
    },
    {
      status: 500,
      headers: {
        ...jsonHeaders,
        'Content-Type': 'application/problem+json',
      },
    },
  );
}

function productNotFound() {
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

function isSafeIntegerText(value) {
  if (!/^-?\d+$/.test(value)) return false;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed);
}

export function createStockHandlers(
  scenario,
  {
    origin = '',
    response = 'populated',
    serviceErrorFailures = 0,
    inventory,
  } = {},
) {
  let failuresLeft = serviceErrorFailures;

  function authorize(cookies) {
    const sessionId = cookies[sessionCookieName];
    const session = scenario.discover(sessionId);
    if (!session) return { error: mockAuthProblem('SESSION_REQUIRED') };
    if (response === 'forbidden') {
      return { error: mockAuthProblem('FORBIDDEN') };
    }
    if (failuresLeft > 0) {
      failuresLeft -= 1;
      return { error: serviceError() };
    }
    return { sessionId };
  }

  return [
    http.get(`${origin}/api/products`, ({ cookies, request }) => {
      const auth = authorize(cookies);
      if (auth.error) return auth.error;
      const url = new globalThis.URL(request.url);
      const category = url.searchParams.get('category');
      if (category !== null && !validCategories.has(category)) {
        return mockAuthProblem('BAD_REQUEST');
      }
      const search = (url.searchParams.get('search') ?? '')
        .trim()
        .toLowerCase();
      const activeProducts = inventory
        ? inventory.products.filter(
            (item) => !isArchivedProduct(inventory, item.id),
          )
        : null;
      const source = inventory
        ? activeProducts
        : response === 'empty'
          ? emptyProductList.items
          : populatedProducts;
      const filtered = source.filter((item) => {
        if (category !== null && item.category !== category) return false;
        if (search && !item.name.trim().toLowerCase().includes(search)) {
          return false;
        }
        return true;
      });
      const counts = inventory
        ? {
            totalCount: activeProducts.length,
            attentionCount: activeProducts.filter(
              (item) => item.status !== 'OK',
            ).length,
          }
        : response === 'empty'
          ? emptyProductList
          : populatedProductList;
      const payload = {
        totalCount: counts.totalCount,
        attentionCount: counts.attentionCount,
        items: globalThis.structuredClone(filtered),
      };
      scenario.refreshActivity(auth.sessionId);
      return HttpResponse.json(payload, { headers: jsonHeaders });
    }),
    http.get(`${origin}/api/products/:id`, ({ cookies, params }) => {
      const auth = authorize(cookies);
      if (auth.error) return auth.error;
      const rawId = String(params.id);
      if (!isSafeIntegerText(rawId)) {
        return mockAuthProblem('BAD_REQUEST');
      }
      const id = Number(rawId);
      const detail = inventory
        ? isArchivedProduct(inventory, id)
          ? undefined
          : inventory.details[id]
        : response === 'empty'
          ? undefined
          : productDetails[id];
      if (!detail) return productNotFound();
      scenario.refreshActivity(auth.sessionId);
      return HttpResponse.json(globalThis.structuredClone(detail), {
        headers: jsonHeaders,
      });
    }),
  ];
}
