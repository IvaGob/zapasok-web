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
import ReceivePage from '../../src/pages/ReceivePage.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const flour = {
  id: 14,
  name: 'Борошно пшеничне',
  category: 'BAKERY',
  unit: 'KG',
  supplierId: 1,
  supplierName: 'Постачальник зерна',
  packageSize: 1,
  currentStock: 3,
  dailyConsumption: 0.5,
  daysRemaining: 9,
  status: 'OK',
  defaultShelfLifeDays: 30,
  nearestExpiryDate: null,
};

const milk = {
  id: 15,
  name: 'Молоко пастеризоване 2,5%',
  category: 'DAIRY',
  unit: 'L',
  supplierId: 2,
  supplierName: 'Молочар',
  packageSize: 1,
  currentStock: 4,
  dailyConsumption: 1,
  daysRemaining: 6,
  status: 'OK',
  defaultShelfLifeDays: null,
  nearestExpiryDate: null,
};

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

function receiptResponse(overrides = {}) {
  return jsonResponse(
    {
      batchId: 101,
      movementId: 202,
      productId: 14,
      newStock: 13,
      daysRemaining: 9,
      status: 'OK',
      ...overrides,
    },
    { status: 201 },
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

function setupFetch({ onCsrf, onProducts, onReceipt } = {}) {
  const counts = { csrf: 0, products: 0, receipts: 0 };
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
    if (target.includes('/api/receipts')) {
      counts.receipts += 1;
      if (onReceipt) return onReceipt(counts.receipts, options);
      return receiptResponse();
    }
    if (target.includes('/api/products')) {
      counts.products += 1;
      if (onProducts) return onProducts(counts.products);
      return stockListResponse([flour]);
    }
    throw new Error(`Unexpected fetch ${target}`);
  });
  return { fetchImpl, counts, calls };
}

function tree(requestFn) {
  return (
    <MemoryRouter initialEntries={['/receive']}>
      <Routes>
        <Route
          path="/receive"
          element={
            <AuthContext.Provider
              value={{
                phase: 'authenticated',
                account: { username: 'receive.fixture', role: 'Owner' },
                protectedRequest: requestFn,
              }}
            >
              <ReceivePage />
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
  await screen.findByRole('option', { name: flour.name });
  return { ...view, counts, calls, requestFn };
}

function fillDraft() {
  fireEvent.change(screen.getByLabelText('Продукт'), {
    target: { value: '14' },
  });
  fireEvent.change(screen.getByLabelText('Кількість'), {
    target: { value: '10' },
  });
  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-12-12' },
  });
}

function submitForm() {
  fireEvent.submit(
    screen
      .getByRole('button', { name: 'Зберегти надходження' })
      .closest('form'),
  );
}

async function flush(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => globalThis.setTimeout(resolve, ms));
  });
}

test('sends one POST, locks the form while pending and confirms the balance', async () => {
  const gate = deferred();
  const { counts, calls } = await renderReady({
    onReceipt: () => gate.promise,
  });
  fillDraft();
  submitForm();

  await waitFor(() => expect(counts.receipts).toBe(1));
  expect(screen.getByText('Збереження…')).toBeTruthy();
  for (const label of [
    'Продукт',
    'Кількість',
    'Дата надходження',
    'Придатне до',
  ]) {
    expect(screen.getByLabelText(label).disabled).toBe(true);
  }
  expect(
    screen.getByRole('button', { name: 'Зберегти надходження' }).disabled,
  ).toBe(true);

  submitForm();
  fireEvent.click(screen.getByRole('button', { name: 'Зберегти надходження' }));
  await flush();
  expect(counts.receipts).toBe(1);

  const post = calls.find((c) => c.url.includes('/api/receipts'));
  expect(JSON.parse(post.options.body)).toMatchObject({
    productId: 14,
    quantity: 10,
    receivedDate: '2026-12-12',
    expiryDate: '2027-01-11',
  });
  expect(
    new globalThis.Headers(post.options.headers).get('X-XSRF-TOKEN'),
  ).toBeTruthy();

  await act(async () => {
    gate.resolve(receiptResponse());
  });
  expect(await screen.findByText(/Підтверджено:/)).toBeTruthy();
  expect(screen.getByText(/Борошно пшеничне — 13 кг/)).toBeTruthy();
  expect(screen.queryByText('Збереження…')).toBeNull();
  expect(counts.receipts).toBe(1);
});

async function expectPreparationError(handlers) {
  const { counts } = await renderReady(handlers);
  fillDraft();
  submitForm();

  expect(
    await screen.findByText(
      'Не вдалося підготувати збереження. Спробуйте ще раз.',
    ),
  ).toBeTruthy();
  await flush();
  expect(counts.receipts).toBe(0);
  expect(screen.getByLabelText('Кількість').value).toBe('10');
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
  expect(screen.queryByText(/Збереження не підтверджено/)).toBeNull();
  expect(screen.queryByRole('link', { name: '«Склад»' })).toBeNull();
}

test('does not POST when proof preparation fails', async () => {
  await expectPreparationError({
    onCsrf: () => jsonResponse({}),
  });
});

test('does not POST when proof transport fails before dispatch', async () => {
  await expectPreparationError({
    onCsrf: () => {
      throw new TypeError('network down');
    },
  });
});

test('does not POST when proof endpoint returns a server error', async () => {
  await expectPreparationError({
    onCsrf: () => problemResponse(500, 'INTERNAL_ERROR'),
  });
});

test('keeps the draft after 422 and allows an explicit corrected resubmit', async () => {
  const { counts } = await renderReady({
    onReceipt: (n) =>
      n === 1
        ? problemResponse(422, 'VALIDATION_FAILED', {
            fieldErrors: { quantity: ['REQUIRED'] },
          })
        : receiptResponse({ newStock: 8 }),
  });
  fillDraft();
  submitForm();

  expect(await screen.findByText('Заповніть це поле.')).toBeTruthy();
  const quantity = screen.getByLabelText('Кількість');
  expect(quantity.value).toBe('10');
  expect(quantity.getAttribute('aria-invalid')).toBe('true');
  expect(quantity.getAttribute('aria-describedby')).toBe(
    'receive-quantity-error',
  );
  expect(counts.receipts).toBe(1);
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();

  fireEvent.change(quantity, { target: { value: '5' } });
  submitForm();
  expect(await screen.findByText(/Підтверджено:/)).toBeTruthy();
  expect(screen.getByText(/8 кг/)).toBeTruthy();
  expect(counts.receipts).toBe(2);
});

test('reloads choices and reports an unavailable product', async () => {
  const { counts } = await renderReady({
    onProducts: (n) => stockListResponse(n === 1 ? [flour, milk] : [milk]),
    onReceipt: () => problemResponse(404, 'NOT_FOUND'),
  });
  fillDraft();
  submitForm();

  expect(
    await screen.findByText(
      'Обраний продукт недоступний. Оберіть інший продукт.',
    ),
  ).toBeTruthy();
  await waitFor(() => expect(counts.products).toBe(2));
  await waitFor(() =>
    expect(screen.queryByRole('option', { name: flour.name })).toBeNull(),
  );
  expect(counts.receipts).toBe(1);
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
});

test('shows denial without confirmation or replay', async () => {
  const { counts } = await renderReady({
    onReceipt: () => problemResponse(403, 'FORBIDDEN'),
  });
  fillDraft();
  submitForm();

  expect(
    await screen.findByText(
      'Доступ заборонено. У вас немає прав для збереження надходження.',
    ),
  ).toBeTruthy();
  await flush();
  expect(counts.receipts).toBe(1);
  expect(screen.getByLabelText('Кількість').value).toBe('10');
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
});

async function expectUncertain(handlers) {
  const { counts } = await renderReady(handlers);
  fillDraft();
  submitForm();

  expect(await screen.findByText(/Збереження не підтверджено/)).toBeTruthy();
  expect(
    screen.getByRole('link', { name: '«Склад»' }).getAttribute('href'),
  ).toBe('/stock');
  await flush();
  expect(counts.receipts).toBe(1);
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
}

test('transport loss after dispatch is unconfirmed and never replayed', async () => {
  await expectUncertain({
    onReceipt: () => {
      throw new TypeError('network down');
    },
  });
});

test('a mismatched confirmation is unconfirmed and never replayed', async () => {
  await expectUncertain({
    onReceipt: () => receiptResponse({ productId: 999 }),
  });
});

test('a server failure is unconfirmed and never replayed', async () => {
  await expectUncertain({
    onReceipt: () => problemResponse(500, 'INTERNAL_ERROR'),
  });
});

test('an invalid success (HTTP 200) is unconfirmed and never replayed', async () => {
  await expectUncertain({
    onReceipt: () =>
      jsonResponse(
        {
          batchId: 101,
          movementId: 202,
          productId: 14,
          newStock: 13,
          daysRemaining: 9,
          status: 'OK',
        },
        { status: 200 },
      ),
  });
});

test('keeps confirmation when the follow-up read fails and retries only the read', async () => {
  const { counts } = await renderReady({
    onProducts: (n) =>
      n === 2
        ? problemResponse(500, 'INTERNAL_ERROR')
        : stockListResponse([flour]),
  });
  fillDraft();
  submitForm();

  expect(await screen.findByText(/Підтверджено:/)).toBeTruthy();
  expect(
    await screen.findByText('Не вдалося завантажити дані. Спробуйте ще раз.'),
  ).toBeTruthy();
  expect(screen.getByText(/Підтверджено:/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));
  expect(await screen.findByRole('option', { name: flour.name })).toBeTruthy();
  expect(screen.getByText(/Підтверджено:/)).toBeTruthy();
  expect(counts.products).toBe(3);
  expect(counts.receipts).toBe(1);
});

test('ignores a late result after the request function changes', async () => {
  const gate = deferred();
  const first = setupFetch({ onReceipt: () => gate.promise });
  const firstRequest = createApiClient({
    fetchImpl: first.fetchImpl,
    onUnauthorized: vi.fn(),
  });
  const view = render(tree(firstRequest));
  await screen.findByRole('option', { name: flour.name });
  fillDraft();
  submitForm();
  await waitFor(() => expect(first.counts.receipts).toBe(1));

  const second = setupFetch({});
  const secondRequest = createApiClient({
    fetchImpl: second.fetchImpl,
    onUnauthorized: vi.fn(),
  });
  view.rerender(tree(secondRequest));

  await act(async () => {
    gate.resolve(receiptResponse());
  });
  await flush();
  expect(screen.queryByText(/Підтверджено:/)).toBeNull();
  expect(first.counts.receipts).toBe(1);
  expect(second.counts.receipts).toBe(0);
});
