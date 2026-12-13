import { http, HttpResponse } from 'msw';
import { validateSupplierDraft } from '../supplierAdminEndpoints.js';
import { mockAuthProblem, sessionCookieName } from './authHandlers.js';
import {
  createMockInventory,
  isArchivedSupplier,
  markSupplierArchived,
  mockSupplierRecords,
  productNotFound,
} from './receiptHandlers.js';
import { isArchivedProduct } from './stockHandlers.js';

const headers = { 'Cache-Control': 'no-store' };

export function createSupplierAdminHandlers(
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
    http.post(`${origin}/api/suppliers`, async ({ cookies, request }) => {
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
      const errors = validateSupplierDraft(draft);
      if (Object.keys(errors).length > 0) {
        return HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Validation failed',
            status: 422,
            code: 'VALIDATION_FAILED',
            fieldErrors: Object.fromEntries(
              Object.keys(errors).map((field) => [field, ['INVALID']]),
            ),
          },
          { status: 422, headers },
        );
      }
      const suppliers = mockSupplierRecords(inventory);
      inventory.suppliers = suppliers;
      const id = Math.max(0, ...suppliers.map((supplier) => supplier.id)) + 1;
      const supplier = {
        id,
        name: draft.name.trim(),
        phone: draft.phone.trim(),
        deliveryDays: draft.deliveryDays,
        deliveryNote: draft.deliveryNote ?? null,
      };
      suppliers.push(supplier);
      return HttpResponse.json(supplier, { status: 201, headers });
    }),
    http.put(
      `${origin}/api/suppliers/:id`,
      async ({ cookies, params, request }) => {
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
        const errors = validateSupplierDraft(draft);
        if (Object.keys(errors).length > 0) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Validation failed',
              status: 422,
              code: 'VALIDATION_FAILED',
              fieldErrors: Object.fromEntries(
                Object.keys(errors).map((field) => [field, ['INVALID']]),
              ),
            },
            { status: 422, headers },
          );
        }
        const supplierId = Number(params.id);
        if (
          !Number.isSafeInteger(supplierId) ||
          supplierId < 1 ||
          String(supplierId) !== params.id
        ) {
          return productNotFound();
        }
        const suppliers = mockSupplierRecords(inventory);
        inventory.suppliers = suppliers;
        const supplier = suppliers.find((item) => item.id === supplierId);
        if (!supplier || isArchivedSupplier(inventory, supplierId)) {
          return productNotFound();
        }
        supplier.name = draft.name.trim();
        supplier.phone = draft.phone.trim();
        supplier.deliveryDays = draft.deliveryDays;
        supplier.deliveryNote = draft.deliveryNote ?? null;
        for (const product of inventory.products ?? []) {
          if (product.supplierId === supplier.id) {
            product.supplierName = supplier.name;
          }
        }
        for (const product of inventory.products ?? []) {
          if (product.supplierId !== supplier.id) continue;
          const detail = inventory.details?.[product.id];
          if (detail) {
            detail.supplier = {
              id: supplier.id,
              name: supplier.name,
              deliveryDays: supplier.deliveryDays,
            };
          }
        }
        return HttpResponse.json(supplier, { status: 200, headers });
      },
    ),
    http.delete(
      `${origin}/api/suppliers/:id`,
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

        const supplierId = Number(params.id);
        if (
          !Number.isSafeInteger(supplierId) ||
          supplierId < 1 ||
          String(supplierId) !== params.id
        ) {
          return productNotFound();
        }
        const suppliers = mockSupplierRecords(inventory);
        inventory.suppliers = suppliers;
        const supplier = suppliers.find((item) => item.id === supplierId);
        if (!supplier || isArchivedSupplier(inventory, supplierId)) {
          return productNotFound();
        }
        const hasActiveLink = (inventory.products ?? []).some(
          (product) =>
            product.supplierId === supplierId &&
            !isArchivedProduct(inventory, product.id),
        );
        if (hasActiveLink) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              code: 'SUPPLIER_HAS_ACTIVE_PRODUCTS',
              detail: 'Active products still reference this supplier.',
            },
            {
              status: 409,
              headers: {
                ...headers,
                'Content-Type': 'application/problem+json',
              },
            },
          );
        }
        markSupplierArchived(inventory, supplierId);
        return new HttpResponse(null, { status: 204, headers });
      },
    ),
  ];
}
