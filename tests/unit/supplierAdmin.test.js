// @vitest-environment node
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { createApiClient } from '../../src/api/client.js';
import { createProductAdminEndpoints } from '../../src/api/productAdminEndpoints.js';
import {
  createSupplierAdminEndpoints,
  validateSupplierDraft,
} from '../../src/api/supplierAdminEndpoints.js';
import {
  createAuthHandlers,
  sessionCookieName,
} from '../../src/api/mocks/authHandlers.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import { createProductAdminHandlers } from '../../src/api/mocks/productAdminHandlers.js';
import { createSupplierAdminHandlers } from '../../src/api/mocks/supplierAdminHandlers.js';
import { createMockInventory } from '../../src/api/mocks/receiptHandlers.js';
import { createMockBrowser, server } from '../fixtures/mswServer.js';

const origin = 'https://suppliers-fixture.test';
const draft = {
  name: 'Новий постачальник',
  phone: '+380440000000',
  deliveryDays: 3,
};

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup() {
  const scenario = createAuthScenario();
  const inventory = createMockInventory();
  server.use(
    ...createAuthHandlers(scenario, { origin }),
    ...createProductAdminHandlers(scenario, { origin, inventory }),
    ...createSupplierAdminHandlers(scenario, { origin, inventory }),
  );
  return {
    inventory,
    scenario,
    open(role) {
      const jar = createMockBrowser(
        origin,
        role ? { [sessionCookieName]: scenario.initialize(role) } : {},
      );
      const fetchImpl = vi.fn(jar.fetch);
      const client = createApiClient({ fetchImpl });
      return {
        fetchImpl,
        client,
        suppliers: createSupplierAdminEndpoints(client),
        admin: createProductAdminEndpoints(client),
      };
    },
  };
}

test('accepts boundary values and rejects values past each length or numeric limit', () => {
  expect(validateSupplierDraft({ ...draft, name: 'а'.repeat(120) })).toEqual(
    {},
  );
  const longName = validateSupplierDraft({ ...draft, name: 'а'.repeat(121) });
  expect(longName.name).toBe('Введіть назву до 120 символів.');
  expect(
    validateSupplierDraft({ ...draft, name: ` ${'а'.repeat(120)}` }).name,
  ).toBe('Введіть назву до 120 символів.');
  expect(validateSupplierDraft({ ...draft, name: '   ' }).name).toBe(
    'Введіть назву до 120 символів.',
  );
  expect(validateSupplierDraft({ ...draft, phone: '1'.repeat(40) })).toEqual(
    {},
  );
  expect(validateSupplierDraft({ ...draft, phone: '1'.repeat(41) }).phone).toBe(
    'Введіть телефон до 40 символів.',
  );
  expect(validateSupplierDraft({ ...draft, phone: '' }).phone).toBe(
    'Введіть телефон до 40 символів.',
  );
  expect(validateSupplierDraft({ ...draft, deliveryDays: 1 })).toEqual({});
  for (const deliveryDays of [0, -1, 1.5, NaN]) {
    expect(validateSupplierDraft({ ...draft, deliveryDays }).deliveryDays).toBe(
      'Введіть ціле число днів від 1.',
    );
  }
  expect(
    validateSupplierDraft({ ...draft, deliveryNote: 'п'.repeat(255) }),
  ).toEqual({});
  expect(
    validateSupplierDraft({ ...draft, deliveryNote: 'п'.repeat(256) })
      .deliveryNote,
  ).toBe('Примітка має бути до 255 символів.');
});

test('owner creates a supplier visible in the supplier list used by Products', async () => {
  const { inventory, open } = setup();
  const expectedId =
    Math.max(0, ...inventory.suppliers.map((supplier) => supplier.id)) + 1;
  const owner = open('Owner');

  const created = await owner.suppliers.createSupplier({
    name: '  Новий постачальник  ',
    phone: '  +380440000000  ',
    deliveryDays: 3,
  });

  expect(created).toEqual({
    id: expectedId,
    name: 'Новий постачальник',
    phone: '+380440000000',
    deliveryDays: 3,
    deliveryNote: null,
  });
  const listed = await owner.admin.listSuppliers();
  expect(listed).toContainEqual(created);
});

test('maps a 422 to Ukrainian field errors without storing the supplier', async () => {
  const { inventory, open } = setup();
  const original = globalThis.structuredClone(inventory);

  const submission = open('Owner').suppliers.createSupplier({
    ...draft,
    phone: '1'.repeat(41),
  });

  await expect(submission).rejects.toHaveProperty('status', 422);
  await expect(submission).rejects.toHaveProperty('fieldErrors', {
    phone: 'Введіть телефон до 40 символів.',
  });
  expect(inventory).toEqual(original);
});

test('requires a session and Owner role for creation', async () => {
  const { open } = setup();
  await expect(open().suppliers.createSupplier(draft)).rejects.toMatchObject({
    status: 401,
  });
  await expect(
    open('Employee').suppliers.createSupplier(draft),
  ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
});

test('treats a malformed 201 response as an unconfirmed creation', async () => {
  const { fetchImpl } = setup().open('Owner');
  const transport = vi.fn((url, options) =>
    url === '/api/suppliers'
      ? Promise.resolve(globalThis.Response.json({}, { status: 201 }))
      : fetchImpl(url, options),
  );
  const suppliers = createSupplierAdminEndpoints(
    createApiClient({ fetchImpl: transport }),
  );
  await expect(suppliers.createSupplier(draft)).rejects.toMatchObject({
    kind: 'decode',
  });
  expect(transport.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/csrf',
    '/api/suppliers',
  ]);
});

test.each([
  ['/api/suppliers', 'POST', true],
  ['/api/suppliers?', 'POST', false],
  ['/api/suppliers?debug=1', 'POST', false],
  ['/api/suppliers/', 'POST', false],
  ['/api/suppliers/1', 'PUT', true],
  ['/api/suppliers/1?debug=1', 'PUT', false],
  ['/api/suppliers/1/', 'PUT', false],
  ['/api/suppliers/01', 'PUT', false],
  ['/api/suppliers/0', 'PUT', false],
  ['https://foreign.test/api/suppliers/1', 'PUT', false],
  ['/api/suppliers/1', 'DELETE', false],
  ['https://foreign.test/api/suppliers', 'POST', false],
  ['/api/suppliers', 'GET', false],
])('scopes creation proof for %s %s', async (url, method, withProof) => {
  const fetchImpl = vi.fn(
    async () => new globalThis.Response(null, { status: 204 }),
  );
  const client = createApiClient({ fetchImpl });
  const response = client(url, { method }, { protectedWrite: true });
  if (withProof) {
    await expect(response).rejects.toMatchObject({ beforeDispatch: true });
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/auth/csrf');
  } else {
    await response;
    expect(fetchImpl.mock.calls[0][0]).toBe(url);
    expect(fetchImpl.mock.calls[0][1].headers.has('X-XSRF-TOKEN')).toBe(false);
  }
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test('owner updates a supplier and the update is visible in the Products supplier list', async () => {
  const { open } = setup();
  const owner = open('Owner');

  const updated = await owner.suppliers.updateSupplier(1, {
    name: '  Оновлений постачальник  ',
    phone: '  +380449999999  ',
    deliveryDays: 4,
    deliveryNote: 'Нова примітка',
  });

  expect(updated).toEqual({
    id: 1,
    name: 'Оновлений постачальник',
    phone: '+380449999999',
    deliveryDays: 4,
    deliveryNote: 'Нова примітка',
  });
  const listed = await owner.admin.listSuppliers();
  expect(listed.find((supplier) => supplier.id === 1)).toEqual(updated);
});

test('omitting deliveryNote on update clears the stored note', async () => {
  const { open } = setup();
  const owner = open('Owner');

  await owner.suppliers.updateSupplier(1, {
    name: 'Постачальник',
    phone: '+380440000001',
    deliveryDays: 2,
    deliveryNote: 'Тимчасова примітка',
  });
  const cleared = await owner.suppliers.updateSupplier(1, {
    name: 'Постачальник',
    phone: '+380440000001',
    deliveryDays: 2,
  });

  expect(cleared.deliveryNote).toBeNull();
  const listed = await owner.admin.listSuppliers();
  expect(listed.find((supplier) => supplier.id === 1).deliveryNote).toBeNull();
});

test('treats an update for a missing supplier as 404 without changing inventory', async () => {
  const { inventory, open } = setup();
  const original = globalThis.structuredClone(inventory);

  await expect(
    open('Owner').suppliers.updateSupplier(9999, draft),
  ).rejects.toMatchObject({ status: 404 });
  expect(inventory).toEqual(original);
});

test('maps a 422 update to field errors without storing changes', async () => {
  const { inventory, open } = setup();
  const original = globalThis.structuredClone(inventory);

  const submission = open('Owner').suppliers.updateSupplier(1, {
    ...draft,
    phone: '1'.repeat(41),
  });

  await expect(submission).rejects.toHaveProperty('status', 422);
  await expect(submission).rejects.toHaveProperty('fieldErrors', {
    phone: 'Введіть телефон до 40 символів.',
  });
  expect(inventory).toEqual(original);
});

test('requires a session and Owner role for updates', async () => {
  const { open } = setup();
  await expect(open().suppliers.updateSupplier(1, draft)).rejects.toMatchObject(
    { status: 401 },
  );
  await expect(
    open('Employee').suppliers.updateSupplier(1, draft),
  ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
});

test('treats a malformed 200 update response as unconfirmed and does not replay', async () => {
  const { fetchImpl } = setup().open('Owner');
  const transport = vi.fn((url, options) =>
    url === '/api/suppliers/1'
      ? Promise.resolve(globalThis.Response.json({}, { status: 200 }))
      : fetchImpl(url, options),
  );
  const suppliers = createSupplierAdminEndpoints(
    createApiClient({ fetchImpl: transport }),
  );
  await expect(suppliers.updateSupplier(1, draft)).rejects.toMatchObject({
    kind: 'decode',
  });
  expect(transport.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/csrf',
    '/api/suppliers/1',
  ]);
});

test('treats a mismatched id in a 200 update response as unconfirmed and does not replay', async () => {
  const { fetchImpl } = setup().open('Owner');
  const transport = vi.fn((url, options) =>
    url === '/api/suppliers/1'
      ? Promise.resolve(
          globalThis.Response.json(
            {
              id: 2,
              name: 'Інший постачальник',
              phone: '+380440000000',
              deliveryDays: 3,
              deliveryNote: null,
            },
            { status: 200 },
          ),
        )
      : fetchImpl(url, options),
  );
  const suppliers = createSupplierAdminEndpoints(
    createApiClient({ fetchImpl: transport }),
  );
  await expect(suppliers.updateSupplier(1, draft)).rejects.toMatchObject({
    kind: 'decode',
  });
  expect(transport.mock.calls.map(([url]) => url)).toEqual([
    '/api/auth/csrf',
    '/api/suppliers/1',
  ]);
});
