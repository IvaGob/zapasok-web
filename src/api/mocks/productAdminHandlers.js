import { http, HttpResponse } from 'msw';
import { validateProductDraft } from '../productAdminEndpoints.js';
import { mockAuthProblem, sessionCookieName } from './authHandlers.js';
import {
  createMockInventory,
  mockSuppliers,
  productMetrics,
  productNotFound,
} from './receiptHandlers.js';
import { isArchivedProduct, markProductArchived } from './stockHandlers.js';

const headers = { 'Cache-Control': 'no-store' };

function syncTodayAfterProductEdit(inventory, product, oldName) {
  const today = inventory.today;
  const { status, daysRemaining } = product;
  const row = today.lowStock?.find(
    ({ productId, productName }) =>
      productId === product.id && productName === oldName,
  );
  if (row) {
    if (status === 'LOW' || status === 'CRITICAL') {
      row.productName = product.name;
      row.status = status;
      row.daysRemaining = daysRemaining;
    } else {
      today.lowStock = today.lowStock.filter((item) => item !== row);
    }
  }
  const notice = today.purchaseBanner?.urgentNotice;
  if (notice?.productId === product.id && notice.productName === oldName) {
    if (status === 'LOW' || status === 'CRITICAL') {
      notice.productName = product.name;
      notice.daysRemaining = daysRemaining;
    } else {
      delete today.purchaseBanner.urgentNotice;
    }
  }
  today.summary = {
    ...today.summary,
    lowStockCount: today.lowStock?.length ?? 0,
  };
  today.alertsCount =
    (today.summary.expiringTodayCount ?? 0) +
    (today.summary.useFirstCount ?? 0) +
    (today.summary.lowStockCount ?? 0);
}

function syncTodayAfterProductArchive(inventory, product) {
  const today = inventory.today;
  if (!today) return;
  const matches = (item) =>
    item.productId === product.id && item.productName === product.name;
  today.lowStock = (today.lowStock ?? []).filter((item) => !matches(item));
  today.expiringToday = (today.expiringToday ?? []).filter(
    (item) => !matches(item),
  );
  today.useFirst = (today.useFirst ?? []).filter((item) => !matches(item));
  const banner = today.purchaseBanner;
  if (banner?.urgentNotice && matches(banner.urgentNotice)) {
    delete banner.urgentNotice;
  }
  if (today.consumptionChart && matches(today.consumptionChart)) {
    delete today.consumptionChart;
  }
  today.summary = {
    ...today.summary,
    expiringTodayCount: today.expiringToday.length,
    useFirstCount: today.useFirst.length,
    lowStockCount: today.lowStock.length,
  };
  today.alertsCount =
    today.summary.expiringTodayCount +
    today.summary.useFirstCount +
    today.summary.lowStockCount;
}

export function createProductAdminHandlers(
  scenario,
  { origin = '', inventory = createMockInventory() } = {},
) {
  function ownerProblem(sessionId) {
    const session = scenario.discover(sessionId);
    if (!session) return mockAuthProblem('SESSION_REQUIRED');
    if (session.account.role !== 'Owner') return mockAuthProblem('FORBIDDEN');
    return null;
  }

  return [
    http.get(
      `${origin}/api/suppliers`,
      ({ cookies }) =>
        ownerProblem(cookies[sessionCookieName]) ??
        HttpResponse.json({ items: mockSuppliers(inventory) }, { headers }),
    ),
    http.post(`${origin}/api/products`, async ({ cookies, request }) => {
      const sessionId = cookies[sessionCookieName];
      const denied = ownerProblem(sessionId);
      if (denied) return denied;
      if (
        !scenario.allowsCsrf(
          sessionId,
          cookies['__Host-zapasok-csrf'],
          request.headers.get('X-XSRF-TOKEN'),
        )
      )
        return mockAuthProblem('CSRF_REJECTED');

      if (request.url.includes('?')) return mockAuthProblem('BAD_REQUEST');
      if (
        request.headers
          .get('Content-Type')
          ?.split(';')[0]
          .trim()
          .toLowerCase() !== 'application/json'
      ) {
        return mockAuthProblem('UNSUPPORTED_MEDIA_TYPE');
      }
      let draft;
      try {
        draft = await request.json();
      } catch {
        return mockAuthProblem('BAD_REQUEST');
      }
      if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
        return mockAuthProblem('BAD_REQUEST');
      }

      const errors = validateProductDraft(draft);
      if (Object.keys(errors).length) {
        const fieldErrors = Object.fromEntries(
          Object.keys(errors).map((field) => [field, ['INVALID']]),
        );
        return mockAuthProblem('VALIDATION_FAILED', { fieldErrors });
      }
      const { supplierId, initialDailyConsumption, defaultShelfLifeDays } =
        draft;
      const supplier = mockSuppliers(inventory).find(
        ({ id }) => id === supplierId,
      );
      if (!supplier) return productNotFound();

      const fields = {
        id: inventory.nextProductId,
        name: draft.name.trim(),
        category: draft.category,
        unit: draft.unit,
        packageSize: draft.packageSize,
        currentStock: 0,
        dailyConsumption: initialDailyConsumption,
        ...(defaultShelfLifeDays === undefined ? {} : { defaultShelfLifeDays }),
      };
      const { nearestExpiryDate, ...metrics } = productMetrics(
        fields,
        0,
        [],
        inventory.today.businessDate,
      );
      const product = {
        ...fields,
        ...metrics,
        nearestExpiryDate,
        supplierId,
        supplierName: supplier.name,
      };
      inventory.details[product.id] = {
        ...fields,
        ...metrics,
        supplier: {
          id: supplierId,
          name: supplier.name,
          deliveryDays: supplier.deliveryDays,
        },
        batches: [],
        recentMovements: [],
      };
      inventory.products.push(product);
      inventory.nextProductId += 1;
      return HttpResponse.json(product, { status: 201, headers });
    }),
    http.put(
      `${origin}/api/products/:id`,
      async ({ cookies, request, params }) => {
        const sessionId = cookies[sessionCookieName];
        const denied = ownerProblem(sessionId);
        if (denied) return denied;
        if (
          !scenario.allowsCsrf(
            sessionId,
            cookies['__Host-zapasok-csrf'],
            request.headers.get('X-XSRF-TOKEN'),
          )
        )
          return mockAuthProblem('CSRF_REJECTED');

        if (request.url.includes('?')) return mockAuthProblem('BAD_REQUEST');
        if (
          request.headers
            .get('Content-Type')
            ?.split(';')[0]
            .trim()
            .toLowerCase() !== 'application/json'
        ) {
          return mockAuthProblem('UNSUPPORTED_MEDIA_TYPE');
        }
        let draft;
        try {
          draft = await request.json();
        } catch {
          return mockAuthProblem('BAD_REQUEST');
        }
        if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
          return mockAuthProblem('BAD_REQUEST');
        }

        const errors = validateProductDraft(draft);
        if (Object.keys(errors).length) {
          const fieldErrors = Object.fromEntries(
            Object.keys(errors).map((field) => [field, ['INVALID']]),
          );
          return mockAuthProblem('VALIDATION_FAILED', { fieldErrors });
        }
        const productId = Number(params.id);
        if (
          !Number.isSafeInteger(productId) ||
          productId < 1 ||
          String(productId) !== params.id
        ) {
          return productNotFound();
        }
        const existing = inventory.products.find(({ id }) => id === productId);
        const supplier = mockSuppliers(inventory).find(
          ({ id }) => id === draft.supplierId,
        );
        if (!existing || !supplier || isArchivedProduct(inventory, productId)) {
          return productNotFound();
        }
        const oldName = existing.name;
        const existingDetail = inventory.details[productId];
        const { supplierId, initialDailyConsumption, defaultShelfLifeDays } =
          draft;
        const batches = existingDetail?.batches ?? [];
        const { nearestExpiryDate, ...metrics } = productMetrics(
          { ...existing, dailyConsumption: initialDailyConsumption },
          existing.currentStock,
          batches,
          inventory.today.businessDate,
        );
        const fields = {
          name: draft.name.trim(),
          category: draft.category,
          unit: draft.unit,
          supplierId,
          supplierName: supplier.name,
          packageSize: draft.packageSize,
          currentStock: existing.currentStock,
          dailyConsumption: initialDailyConsumption,
          ...(defaultShelfLifeDays === undefined
            ? {}
            : { defaultShelfLifeDays }),
        };
        Object.assign(existing, fields, metrics, { nearestExpiryDate });
        if (
          'defaultShelfLifeDays' in existing &&
          defaultShelfLifeDays === undefined
        ) {
          delete existing.defaultShelfLifeDays;
        }
        if (existingDetail) {
          const detailFields = {
            name: fields.name,
            category: fields.category,
            unit: fields.unit,
            packageSize: fields.packageSize,
            currentStock: fields.currentStock,
            dailyConsumption: fields.dailyConsumption,
            ...(defaultShelfLifeDays === undefined
              ? {}
              : { defaultShelfLifeDays }),
          };
          Object.assign(existingDetail, detailFields, metrics);
          delete existingDetail.nearestExpiryDate;
          if (
            'defaultShelfLifeDays' in existingDetail &&
            defaultShelfLifeDays === undefined
          ) {
            delete existingDetail.defaultShelfLifeDays;
          }
          existingDetail.supplier = {
            id: supplierId,
            name: supplier.name,
            deliveryDays: supplier.deliveryDays,
          };
        } else {
          inventory.details[productId] = {
            id: productId,
            name: fields.name,
            category: fields.category,
            unit: fields.unit,
            packageSize: fields.packageSize,
            currentStock: fields.currentStock,
            dailyConsumption: fields.dailyConsumption,
            ...(defaultShelfLifeDays === undefined
              ? {}
              : { defaultShelfLifeDays }),
            ...metrics,
            supplier: {
              id: supplierId,
              name: supplier.name,
              deliveryDays: supplier.deliveryDays,
            },
            batches: [],
            recentMovements: [],
          };
        }
        syncTodayAfterProductEdit(inventory, existing, oldName);
        return HttpResponse.json(existing, { status: 200, headers });
      },
    ),
    http.delete(
      `${origin}/api/products/:id`,
      ({ cookies, request, params }) => {
        const sessionId = cookies[sessionCookieName];
        const denied = ownerProblem(sessionId);
        if (denied) return denied;
        if (
          !scenario.allowsCsrf(
            sessionId,
            cookies['__Host-zapasok-csrf'],
            request.headers.get('X-XSRF-TOKEN'),
          )
        ) {
          return mockAuthProblem('CSRF_REJECTED');
        }
        if (request.url.includes('?')) return mockAuthProblem('BAD_REQUEST');

        const productId = Number(params.id);
        if (
          !Number.isSafeInteger(productId) ||
          productId < 1 ||
          String(productId) !== params.id
        ) {
          return productNotFound();
        }
        const existing = inventory.products.find(({ id }) => id === productId);
        if (!existing || isArchivedProduct(inventory, productId)) {
          return productNotFound();
        }
        markProductArchived(inventory, productId);
        syncTodayAfterProductArchive(inventory, existing);
        return new HttpResponse(null, { status: 204, headers });
      },
    ),
  ];
}
