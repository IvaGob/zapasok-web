import { http, HttpResponse } from 'msw';
import { validateProductDraft } from '../productAdminEndpoints.js';
import { mockAuthProblem, sessionCookieName } from './authHandlers.js';
import {
  createMockInventory,
  productMetrics,
  productNotFound,
} from './receiptHandlers.js';

const headers = { 'Cache-Control': 'no-store' };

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
        HttpResponse.json({ items: inventory.suppliers }, { headers }),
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
      const supplier = inventory.suppliers.find(({ id }) => id === supplierId);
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
  ];
}
