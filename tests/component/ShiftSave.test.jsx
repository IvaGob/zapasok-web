// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createApiClient } from '../../src/api/client.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import ShiftClosePage from '../../src/pages/ShiftClosePage.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const milk = {
  id: 1,
  name: 'Молоко пастеризоване 2,5%',
  category: 'DAIRY',
  unit: 'L',
  supplierId: 2,
  supplierName: 'Молочар',
  packageSize: 1,
  currentStock: 20,
  dailyConsumption: 5,
  daysRemaining: 4,
  status: 'OK',
  defaultShelfLifeDays: null,
  nearestExpiryDate: null,
};

const oat = {
  id: 2,
  name: 'Напій вівсяний',
  category: 'DAIRY',
  unit: 'L',
  supplierId: 1,
  supplierName: 'Постачальник напоїв',
  packageSize: 1,
  currentStock: 9,
  dailyConsumption: 3,
  daysRemaining: 3,
  status: 'OK',
  defaultShelfLifeDays: null,
  nearestExpiryDate: null,
};

const coffee = {
  id: 3,
  name: 'Кава в зернах',
  category: 'COFFEE',
  unit: 'KG',
  supplierId: 1,
  supplierName: 'Постачальник зерна',
  packageSize: 1,
  currentStock: 3,
  dailyConsumption: 1,
  daysRemaining: 3,
  status: 'OK',
  defaultShelfLifeDays: 30,
  nearestExpiryDate: null,
};

const products = [milk, oat, coffee];

function jsonResponse(
  body,
  { status = 200, contentType = 'application/json', headers = {} } = {},
) {
  return new globalThis.Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': contentType, ...headers },
  });
}

function stockListResponse(items) {
  return jsonResponse(
    { totalCount: items.length, attentionCount: 0, items },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

function problemResponse(status, code, extra = {}) {
  return jsonResponse(
    { type: 'about:blank', title: code, status, code, ...extra },
    {
      status,
      contentType: 'application/problem+json',
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}

function shiftResponse(overrides = {}, items = []) {
  const spoiled = items.filter((item) => item.spoiledQuantity > 0).length;
  return jsonResponse(
    {
      closedAt: '2026-12-12T16:05:00Z',
      performedBy: 'iryna.shift',
      processedItemsCount: items.length,
      spoiledItemsCount: spoiled,
      ...overrides,
    },
    { status: 200 },
  );
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setupFetch({ onCsrf, onProducts, onShift } = {}) {
  const counts = { csrf: 0, products: 0, posts: 0 };
  const calls = [];
  let proof = 0;
  const fetchImpl = vi.fn(async (url, options = {}) => {
    const target = String(url);
    calls.push({ url: target, options });
    if (target.includes('/api/auth/csrf')) {
      counts.csrf += 1;
      if (onCsrf) return onCsrf(counts.csrf);
      proof += 1;
      return jsonResponse({ token: `proof-${proof}` });
    }
    if (target.includes('/api/shift-close')) {
      counts.posts += 1;
      if (onShift) return onShift(counts.posts, options);
      const body = JSON.parse(options.body ?? '{}');
      return shiftResponse({}, body.items ?? []);
    }
    if (target.includes('/api/products')) {
      counts.products += 1;
      if (onProducts) return onProducts(counts.products);
      return stockListResponse(products);
    }
    throw new Error(`Unexpected fetch ${target}`);
  });
  return { fetchImpl, counts, calls };
}

function tree(requestFn) {
  return (
    <MemoryRouter initialEntries={['/shift']}>
      <Routes>
        <Route
          path="/shift"
          element={
            <AuthContext.Provider
              value={{
                phase: 'authenticated',
                account: { username: 'iryna.shift', role: 'Employee' },
                protectedRequest: requestFn,
              }}
            >
              <ShiftClosePage />
            </AuthContext.Provider>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

async function renderReady(handlers) {
  const { fetchImpl, counts, calls } = setupFetch(handlers);
  const requestFn = createApiClient({ fetchImpl, onUnauthorized: vi.fn() });
  const view = render(tree(requestFn));
  await screen.findByLabelText(`${milk.name} — використано`);
  return { ...view, counts, calls, requestFn };
}

function setField(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function saveButton() {
  return screen.getByRole('button', { name: /Зберегти зміну/ });
}

function submitForm() {
  fireEvent.submit(saveButton().closest('form'));
}

async function flush(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => globalThis.setTimeout(resolve, ms));
  });
}

test('sends one POST despite rapid activation and retires the confirmed draft', async () => {
  const gate = deferred();
  const { counts, calls } = await renderReady({
    onShift: () => gate.promise,
  });
  setField(`${milk.name} — використано`, '2');
  setField(`${milk.name} — зіпсовано`, '1');
  setField(`${coffee.name} — використано`, '1');
  submitForm();

  await waitFor(() => expect(counts.posts).toBe(1));
  expect(screen.getByText('Збереження…')).toBeTruthy();
  for (const label of [
    `${milk.name} — використано`,
    `${milk.name} — зіпсовано`,
    `${coffee.name} — використано`,
    `${coffee.name} — зіпсовано`,
  ]) {
    expect(screen.getByLabelText(label).disabled).toBe(true);
  }
  expect(saveButton().disabled).toBe(true);

  submitForm();
  fireEvent.click(saveButton());
  await flush();
  expect(counts.posts).toBe(1);

  const post = calls.find((call) => call.url.includes('/api/shift-close'));
  expect(JSON.parse(post.options.body)).toEqual({
    items: [
      { productId: milk.id, usedQuantity: 2, spoiledQuantity: 1 },
      { productId: coffee.id, usedQuantity: 1, spoiledQuantity: 0 },
    ],
  });
  expect(
    new globalThis.Headers(post.options.headers).get('X-XSRF-TOKEN'),
  ).toBeTruthy();

  await act(async () => {
    gate.resolve(shiftResponse({}, JSON.parse(post.options.body).items));
  });
  expect((await screen.findByText(/Підтверджено:/)).textContent).toContain(
    'оброблено 2 позиції',
  );
  expect(screen.getByText(/Підтверджено:/).textContent).toContain(
    'зіпсовано 1 позицію',
  );
  expect(screen.getByText(/Підтверджено:/).textContent).toContain(
    'iryna.shift',
  );
  expect(screen.getByLabelText(`${milk.name} — використано`).value).toBe('');
  expect(screen.getByLabelText(`${milk.name} — зіпсовано`).value).toBe('');
  expect(screen.queryByText('Збереження…')).toBeNull();
  expect(counts.posts).toBe(1);
});

test('sends nothing when proof preparation fails and allows explicit retry', async () => {
  const { counts } = await renderReady({
    onCsrf: (n) => (n === 1 ? jsonResponse({}) : jsonResponse({ token: 'p2' })),
  });
  setField(`${milk.name} — використано`, '2');
  submitForm();

  expect(await screen.findByText(/дані не надіслано/)).toBeTruthy();
  await flush();
  expect(counts.posts).toBe(0);
  expect(screen.getByLabelText(`${milk.name} — використано`).value).toBe('2');
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
  expect(screen.queryByText(/Збереження не підтверджено/)).toBeNull();

  submitForm();
  expect(await screen.findByText(/Підтверджено:/)).toBeTruthy();
  expect(counts.posts).toBe(1);
  expect(screen.getByLabelText(`${milk.name} — використано`).value).toBe('');
});

test('maps indexed errors across omitted rows, explains combined excess and allows correction', async () => {
  const { counts } = await renderReady({
    onShift: (n, options) => {
      if (n === 1) {
        return problemResponse(422, 'VALIDATION_FAILED', {
          fieldErrors: { 'items[1].usedQuantity': ['INVALID_FORMAT'] },
        });
      }
      const body = JSON.parse(options.body ?? '{}');
      return shiftResponse({}, body.items ?? []);
    },
  });
  setField(`${milk.name} — використано`, '1');
  setField(`${coffee.name} — використано`, '3');
  setField(`${coffee.name} — зіпсовано`, '1');
  submitForm();

  const error = await screen.findByText(/Перевірте формат введених даних\./);
  expect(error.textContent).toContain(
    'Використано разом із зіпсованим не може перевищувати наявний запас: 3 кг',
  );
  const coffeeUsed = screen.getByLabelText(`${coffee.name} — використано`);
  expect(coffeeUsed.value).toBe('3');
  expect(coffeeUsed.getAttribute('aria-invalid')).toBe('true');
  expect(coffeeUsed.getAttribute('aria-describedby')).toBe(
    'shift-3-used-error',
  );
  expect(document.getElementById('shift-3-used-error').textContent).toContain(
    'Використано разом із зіпсованим',
  );
  const milkUsed = screen.getByLabelText(`${milk.name} — використано`);
  expect(milkUsed.value).toBe('1');
  expect(milkUsed.getAttribute('aria-invalid')).toBeNull();
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
  expect(counts.posts).toBe(1);

  fireEvent.change(coffeeUsed, { target: { value: '2' } });
  expect(document.getElementById('shift-3-used-error')).toBeNull();

  submitForm();
  expect(await screen.findByText(/Підтверджено:/)).toBeTruthy();
  expect(screen.getByLabelText(`${coffee.name} — використано`).value).toBe('');
  expect(counts.posts).toBe(2);
});

test('shows unindexed validation errors at form level and preserves entries', async () => {
  const { counts } = await renderReady({
    onShift: () =>
      problemResponse(422, 'VALIDATION_FAILED', {
        fieldErrors: { items: ['REQUIRED'] },
      }),
  });
  setField(`${milk.name} — використано`, '1');
  submitForm();

  expect(await screen.findByText('Заповніть це поле.')).toBeTruthy();
  const milkUsed = screen.getByLabelText(`${milk.name} — використано`);
  expect(milkUsed.value).toBe('1');
  expect(milkUsed.getAttribute('aria-invalid')).toBeNull();
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
  expect(counts.posts).toBe(1);
});

async function expectUncertain(handlers) {
  const { counts } = await renderReady(handlers);
  setField(`${milk.name} — використано`, '2');
  submitForm();

  expect(await screen.findByText(/Збереження не підтверджено/)).toBeTruthy();
  expect(
    screen.getByRole('link', { name: '«Склад»' }).getAttribute('href'),
  ).toBe('/stock');
  expect(screen.getByText(/історію рухів/).textContent).toContain(
    'історію рухів',
  );
  expect(saveButton().disabled).toBe(true);
  submitForm();
  await flush();
  expect(counts.posts).toBe(1);
  expect(screen.getByLabelText(`${milk.name} — використано`).value).toBe('2');
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
}

test('transport loss after dispatch is uncertain and blocks replay', async () => {
  await expectUncertain({
    onShift: () => {
      throw new TypeError('network down');
    },
  });
});

test('server failure after dispatch is uncertain and blocks replay', async () => {
  await expectUncertain({
    onShift: () => problemResponse(500, 'INTERNAL_ERROR'),
  });
});

test('malformed confirmation after dispatch is uncertain and blocks replay', async () => {
  await expectUncertain({
    onShift: () =>
      shiftResponse({ processedItemsCount: 99 }, [
        { productId: milk.id, usedQuantity: 2, spoiledQuantity: 0 },
      ]),
  });
});

test('keeps confirmation when follow-up refresh fails and retries only the read', async () => {
  const { counts } = await renderReady({
    onProducts: (n) =>
      n === 2
        ? problemResponse(500, 'INTERNAL_ERROR')
        : stockListResponse(products),
  });
  setField(`${milk.name} — використано`, '1');
  submitForm();

  expect(await screen.findByText(/Підтверджено:/)).toBeTruthy();
  expect(
    await screen.findByText('Не вдалося завантажити дані. Спробуйте ще раз.'),
  ).toBeTruthy();
  expect(screen.getByText(/Підтверджено:/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));
  expect(
    await screen.findByLabelText(`${milk.name} — використано`),
  ).toBeTruthy();
  expect(screen.getByText(/Підтверджено:/)).toBeTruthy();
  expect(screen.getByLabelText(`${milk.name} — використано`).value).toBe('');
  expect(counts.products).toBe(3);
  expect(counts.posts).toBe(1);
});

test('allows explicit retry after a rejected proof', async () => {
  const { counts } = await renderReady({
    onShift: (n, options) => {
      if (n === 1) return problemResponse(403, 'CSRF_REJECTED');
      const body = JSON.parse(options.body ?? '{}');
      return shiftResponse({}, body.items ?? []);
    },
  });
  setField(`${milk.name} — використано`, '1');
  submitForm();

  expect(
    await screen.findByText(
      /Не вдалося підтвердити запит\. Спробуйте ще раз\./,
    ),
  ).toBeTruthy();
  expect(screen.getByLabelText(`${milk.name} — використано`).value).toBe('1');
  expect(counts.posts).toBe(1);

  submitForm();
  expect(await screen.findByText(/Підтверджено:/)).toBeTruthy();
  expect(counts.posts).toBe(2);
});

test('ignores a late result after the request function changes', async () => {
  const gate = deferred();
  const first = setupFetch({ onShift: () => gate.promise });
  const firstRequest = createApiClient({
    fetchImpl: first.fetchImpl,
    onUnauthorized: vi.fn(),
  });
  const view = render(tree(firstRequest));
  await screen.findByLabelText(`${milk.name} — використано`);
  setField(`${milk.name} — використано`, '1');
  submitForm();
  await waitFor(() => expect(first.counts.posts).toBe(1));

  const second = setupFetch({});
  const secondRequest = createApiClient({
    fetchImpl: second.fetchImpl,
    onUnauthorized: vi.fn(),
  });
  view.rerender(tree(secondRequest));

  await act(async () => {
    gate.resolve(
      shiftResponse({ processedItemsCount: 1, spoiledItemsCount: 0 }),
    );
  });
  await flush();
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
  expect(screen.queryByText(/Збереження не підтверджено/)).toBeNull();
  expect(first.counts.posts).toBe(1);
  expect(second.counts.posts).toBe(0);
});
