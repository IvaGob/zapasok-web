// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router';
import { ApiError } from '../../src/api/client.js';
import {
  emptyProductList,
  populatedProductList,
} from '../../src/api/mocks/stockHandlers.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import AppRouter from '../../src/routing/AppRouter.jsx';
import ProductsAdminPage from '../../src/pages/ProductsAdminPage.jsx';
import { sessionResponse } from '../fixtures/discovery.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderProducts(requestFn, role = 'Owner') {
  return render(
    <MemoryRouter>
      <AuthContext.Provider
        value={{
          phase: 'authenticated',
          account: { username: 'products.fixture', role },
          protectedRequest: requestFn,
        }}
      >
        <ProductsAdminPage />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

function listPayload(items, overrides = {}) {
  return {
    totalCount: 6,
    attentionCount: 4,
    items: globalThis.structuredClone(items),
    ...overrides,
  };
}

function productByName(name) {
  return populatedProductList.items.find((item) => item.name === name);
}

function searchParams(call) {
  return new globalThis.URL(call[0], 'http://localhost').searchParams;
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

function visibleProductNames() {
  return populatedProductList.items
    .map((item) => item.name)
    .filter((name) => screen.queryByText(name));
}

function categoryButton(name) {
  return screen.getByRole('button', { name });
}

async function expectInitialList(requestFn) {
  expect(await screen.findByRole('heading', { name: 'Продукти' })).toBeTruthy();
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(1);
  const params = searchParams(requestFn.mock.calls[0]);
  expect(params.has('search')).toBe(false);
  expect(params.has('category')).toBe(false);
}

test('owner sees active products with category, unit and supplier', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValue(globalThis.structuredClone(populatedProductList));
  renderProducts(requestFn);
  await expectInitialList(requestFn);

  const milk = productByName('Молоко пастеризоване 2,5%');
  expect(screen.getByText(milk.name)).toBeTruthy();
  expect(screen.getAllByText('Молочка').length).toBeGreaterThan(0);
  expect(screen.getAllByText('л').length).toBeGreaterThan(0);
  expect(screen.getByText(`Молочка · л · ${milk.supplierName}`)).toBeTruthy();
  expect(screen.getByText('Кава Плюс')).toBeTruthy();
  expect(screen.getByText('6 продуктів')).toBeTruthy();
  expect(visibleProductNames()).toHaveLength(6);
  expect(screen.queryByRole('link', { name: milk.name })).toBeNull();
});

test('shows loading while the products read is pending', async () => {
  const pending = deferred();
  const requestFn = vi.fn().mockReturnValue(pending.promise);
  renderProducts(requestFn);

  expect(screen.getByRole('status').textContent).toContain('Завантаження');
  expect(screen.queryByText('Показано 6 з 6')).toBeNull();
});

test('filters by trimmed partial name and keeps the global total', async () => {
  const milk = productByName('Молоко пастеризоване 2,5%');
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValue(listPayload([milk]));
  renderProducts(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', { name: 'Пошук продукту' });
  fireEvent.change(searchbox, { target: { value: '  МОЛОКО ' } });

  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  expect(screen.getByText('6 продуктів')).toBeTruthy();
  expect(searchParams(requestFn.mock.calls[1]).get('search')).toBe('МОЛОКО');
  expect(visibleProductNames()).toEqual([milk.name]);
});

test('filters by exact category and by name and category together', async () => {
  const cheese = productByName('Сир твердий');
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValueOnce(listPayload([cheese]))
    .mockResolvedValue(listPayload([cheese]));
  renderProducts(requestFn);
  await expectInitialList(requestFn);

  fireEvent.click(categoryButton('Молочка'));
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  expect(searchParams(requestFn.mock.calls[1]).get('category')).toBe('DAIRY');
  expect(visibleProductNames()).toEqual([cheese.name]);

  const searchbox = screen.getByRole('searchbox', { name: 'Пошук продукту' });
  fireEvent.change(searchbox, { target: { value: 'сир' } });
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  const params = searchParams(requestFn.mock.calls[2]);
  expect(params.get('search')).toBe('сир');
  expect(params.get('category')).toBe('DAIRY');
  expect(visibleProductNames()).toEqual([cheese.name]);
});

test('clearing filters restores all active products', async () => {
  const cheese = productByName('Сир твердий');
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValueOnce(listPayload([cheese]))
    .mockResolvedValueOnce(listPayload([cheese]))
    .mockResolvedValue(globalThis.structuredClone(populatedProductList));
  renderProducts(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', { name: 'Пошук продукту' });
  fireEvent.change(searchbox, { target: { value: 'сир' } });
  await screen.findByText('Показано 1 з 6');
  fireEvent.click(categoryButton('Молочка'));
  await screen.findByText('Показано 1 з 6');

  fireEvent.click(screen.getByRole('button', { name: 'Очистити фільтри' }));
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  expect(searchbox.value).toBe('');
  expect(categoryButton('Усі').getAttribute('aria-pressed')).toBe('true');

  const params = searchParams(requestFn.mock.calls.at(-1));
  expect(params.has('search')).toBe(false);
  expect(params.has('category')).toBe(false);
  expect(visibleProductNames()).toHaveLength(6);
});

test('distinguishes an empty catalog from no matches and offers clearing', async () => {
  const emptyRequest = vi
    .fn()
    .mockResolvedValue(globalThis.structuredClone(emptyProductList));
  const emptyView = renderProducts(emptyRequest);
  expect(await screen.findByText('Немає продуктів')).toBeTruthy();
  expect(screen.queryByText('Продуктів не знайдено')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
  emptyView.unmount();

  const noMatchRequest = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValueOnce(listPayload([], { totalCount: 6 }))
    .mockResolvedValue(globalThis.structuredClone(populatedProductList));
  renderProducts(noMatchRequest);
  await expectInitialList(noMatchRequest);

  const searchbox = screen.getByRole('searchbox', { name: 'Пошук продукту' });
  fireEvent.change(searchbox, { target: { value: 'невідомий продукт' } });
  expect(await screen.findByText('Продуктів не знайдено')).toBeTruthy();
  expect(screen.queryByText('Немає продуктів')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Очистити фільтри' }));
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
});

test('retries a failed read with the same filters', async () => {
  const cheese = productByName('Сир твердий');
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockRejectedValueOnce(
      new ApiError('http', 'Service unavailable', {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      }),
    )
    .mockResolvedValue(listPayload([cheese]));
  renderProducts(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', { name: 'Пошук продукту' });
  fireEvent.change(searchbox, { target: { value: 'сир' } });
  expect(await screen.findByRole('alert')).toBeTruthy();

  const failedUrl = requestFn.mock.calls[1][0];
  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));

  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  expect(requestFn.mock.calls[2][0]).toBe(failedUrl);
  expect(searchbox.value).toBe('сир');
  expect(visibleProductNames()).toEqual([cheese.name]);
});

function CurrentLocation() {
  const { pathname } = useLocation();
  return (
    <output data-testid="location" hidden>
      {pathname}
    </output>
  );
}

function productsResponse() {
  return new globalThis.Response(
    JSON.stringify(globalThis.structuredClone(populatedProductList)),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    },
  );
}

function renderApp(path, role) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      const pathOnly = new globalThis.URL(url, 'http://localhost').pathname;
      if (pathOnly.startsWith('/api/products')) return productsResponse();
      return sessionResponse(role);
    }),
  );
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
        <CurrentLocation />
      </MemoryRouter>
    </AuthProvider>,
  );
}

test('employee is redirected from products to today and keeps stock reads', async () => {
  const { container } = renderApp('/products', 'Employee');

  expect(await screen.findByRole('heading', { name: 'Сьогодні' })).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/');
  expect(container.querySelectorAll('a[href="/products"]')).toHaveLength(0);
  expect(container.querySelector('nav[aria-label="Адмінка"]')).toBeNull();

  cleanup();
  renderApp('/stock', 'Employee');
  expect(await screen.findByRole('heading', { name: 'Склад' })).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/stock');
});

test('signed-out access to products reaches login', async () => {
  renderApp('/products', undefined);

  expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/login');
});

const supplierPayload = {
  items: [
    {
      id: 1,
      name: 'Постачальник тестовий',
      phone: '+380442010001',
      deliveryDays: 2,
    },
  ],
};

async function openCreation(requestFn) {
  renderProducts(requestFn);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Додати продукт' }),
  );
}

async function fillCreation() {
  await screen.findByRole('option', { name: 'Постачальник тестовий' });
  const change = (label, value) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change('Назва продукту', 'Тестовий продукт');
  change('Категорія продукту', 'GROCERY');
  change('Одиниця виміру', 'PCS');
  change('Постачальник', '1');
  change('Розмір упаковки', '1');
  change('Початкова витрата за день', '0');
  return screen.getByRole('button', { name: 'Зберегти продукт' });
}

test.each([
  [
    'empty',
    { items: [] },
    'Немає активних постачальників. Зберегти продукт неможливо.',
  ],
  [
    'denied',
    new ApiError('http', '', { status: 403 }),
    'Доступ до списку постачальників заборонено.',
  ],
  [
    'failed',
    new ApiError('http', '', { status: 500 }),
    'Не вдалося завантажити список постачальників.',
  ],
])('blocks saving when suppliers are %s', async (scenario, result, message) => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockImplementationOnce(async () => {
      if (result instanceof Error) throw result;
      return result;
    })
    .mockResolvedValueOnce(supplierPayload);
  await openCreation(requestFn);
  expect(await screen.findByText(message)).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Зберегти продукт' }).disabled,
  ).toBe(true);
  expect(requestFn).toHaveBeenCalledTimes(2);
  if (scenario !== 'empty') {
    fireEvent.click(
      screen.getByRole('button', { name: 'Оновити постачальників' }),
    );
    expect(
      await screen.findByRole('option', {
        name: supplierPayload.items[0].name,
      }),
    ).toBeTruthy();
  }
});

test('retains values for correction, locks duplicate submits and retries only the failed catalog read after success', async () => {
  const submission = deferred();
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockResolvedValueOnce(supplierPayload)
    .mockRejectedValueOnce(
      new ApiError('http', '', {
        status: 422,
        fieldErrors: { packageSize: 'Уточніть розмір упаковки.' },
      }),
    )
    .mockReturnValueOnce(submission.promise)
    .mockRejectedValueOnce(new ApiError('http', '', { status: 500 }))
    .mockResolvedValueOnce(populatedProductList);
  await openCreation(requestFn);
  const save = await fillCreation();
  fireEvent.click(save);
  expect(await screen.findByText('Уточніть розмір упаковки.')).toBeTruthy();
  expect(screen.getByLabelText('Назва продукту').value).toBe(
    'Тестовий продукт',
  );
  expect(screen.getByLabelText('Початкова витрата за день').value).toBe('0');
  fireEvent.change(screen.getByLabelText('Розмір упаковки'), {
    target: { value: '2' },
  });

  const form = save.form;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(requestFn).toHaveBeenCalledTimes(4);
  expect(JSON.parse(requestFn.mock.calls[3][1].body)).toMatchObject({
    packageSize: 2,
    initialDailyConsumption: 0,
  });
  expect(JSON.parse(requestFn.mock.calls[3][1].body)).not.toHaveProperty(
    'defaultShelfLifeDays',
  );
  submission.resolve({});
  expect(await screen.findByText('Продукт створено.')).toBeTruthy();
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Продукти' }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Повторити' }));
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  expect(requestFn.mock.calls.slice(4).map(([url]) => url)).toEqual([
    '/api/products',
    '/api/products',
  ]);
  expect(
    requestFn.mock.calls.filter(([, options]) => options?.method === 'POST'),
  ).toHaveLength(2);
});

test('offers a catalog read after an uncertain write without replaying the submission', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockResolvedValueOnce(supplierPayload)
    .mockRejectedValueOnce(new ApiError('transport', ''))
    .mockResolvedValueOnce(populatedProductList);
  await openCreation(requestFn);
  fireEvent.click(await fillCreation());
  expect(await screen.findByText(/Продукт міг бути створений/)).toBeTruthy();
  expect(screen.queryByText('Продукт створено.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Перевірити каталог' }));
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Продукти' }),
  );
  expect(
    requestFn.mock.calls.filter(([, options]) => options?.method === 'POST'),
  ).toHaveLength(1);
});

const editSupplierPayload = {
  items: [
    {
      id: 1,
      name: 'Постачальник тестовий',
      phone: '+380442010001',
      deliveryDays: 2,
    },
    {
      id: 4,
      name: 'Сиропи України',
      phone: '+380442010004',
      deliveryDays: 4,
    },
  ],
};

async function openEdit(requestFn, productName) {
  renderProducts(requestFn);
  fireEvent.click(
    await screen.findByRole('button', {
      name: `Редагувати ${productName}`,
    }),
  );
  return document.querySelector('form');
}

function putCalls(requestFn) {
  return requestFn.mock.calls.filter(
    ([, options]) => options?.method === 'PUT',
  );
}

test('prefills the edit form from the summary and submits unchanged values over protected PUT', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockResolvedValueOnce(editSupplierPayload)
    .mockResolvedValueOnce(productByName('Молоко пастеризоване 2,5%'))
    .mockResolvedValueOnce(populatedProductList);
  await openEdit(requestFn, 'Молоко пастеризоване 2,5%');
  expect(
    screen.getByRole('heading', { name: 'Редагувати продукт' }),
  ).toBeTruthy();
  await screen.findByRole('option', {
    name: 'Постачальник тестовий',
  });
  const field = (label) => screen.getByLabelText(label);
  expect(field('Назва продукту').value).toBe('Молоко пастеризоване 2,5%');
  expect(field('Категорія продукту').value).toBe('DAIRY');
  expect(field('Одиниця виміру').value).toBe('L');
  expect(field('Постачальник').value).toBe('1');
  expect(field('Розмір упаковки').value).toBe('1');
  expect(field('Початкова витрата за день').value).toBe('4');
  expect(
    field('Термін придатності за замовчуванням (днів, необов’язково)').value,
  ).toBe('5');

  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
  expect(await screen.findByText('Продукт оновлено.')).toBeTruthy();
  expect(screen.queryByRole('form')).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Продукти' }),
  );
  expect(putCalls(requestFn)).toHaveLength(1);
  const [url, options, transportOptions] = putCalls(requestFn)[0];
  expect(url).toBe('/api/products/42');
  expect(transportOptions.protectedWrite).toBe(true);
  expect(options.redirect).toBe('error');
  expect(JSON.parse(options.body)).toEqual({
    name: 'Молоко пастеризоване 2,5%',
    category: 'DAIRY',
    unit: 'L',
    supplierId: 1,
    packageSize: 1,
    initialDailyConsumption: 4,
    defaultShelfLifeDays: 5,
  });
  expect(
    requestFn.mock.calls.filter(
      ([, callOptions]) => callOptions?.method === 'POST',
    ),
  ).toHaveLength(0);
});

test('trims an edited name and omits a cleared shelf life from the PUT body', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockResolvedValueOnce(editSupplierPayload)
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce(populatedProductList);
  await openEdit(requestFn, 'Молоко пастеризоване 2,5%');
  await screen.findByRole('option', {
    name: 'Постачальник тестовий',
  });
  const change = (label, value) =>
    fireEvent.change(screen.getByLabelText(label), {
      target: { value },
    });
  change('Назва продукту', '  Молоко згущене  ');
  change('Одиниця виміру', 'PCS');
  change('Термін придатності за замовчуванням (днів, необов’язково)', '');
  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
  expect(await screen.findByText('Продукт оновлено.')).toBeTruthy();
  const body = JSON.parse(putCalls(requestFn)[0][1].body);
  expect(body.name).toBe('Молоко згущене');
  expect(body.unit).toBe('PCS');
  expect(body).not.toHaveProperty('defaultShelfLifeDays');
});

test('prefills zero daily consumption and an existing shelf life when editing', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockResolvedValueOnce(editSupplierPayload)
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce(populatedProductList);
  await openEdit(requestFn, 'Сироп карамель');
  await screen.findByRole('option', {
    name: 'Сиропи України',
  });
  expect(screen.getByLabelText('Початкова витрата за день').value).toBe('0');
  expect(screen.getByLabelText('Постачальник').value).toBe('4');
  expect(
    screen.getByLabelText(
      'Термін придатності за замовчуванням (днів, необов’язково)',
    ).value,
  ).toBe('365');
  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
  expect(await screen.findByText('Продукт оновлено.')).toBeTruthy();
  const body = JSON.parse(putCalls(requestFn)[0][1].body);
  expect(body.initialDailyConsumption).toBe(0);
  expect(body.supplierId).toBe(4);
  expect(body.defaultShelfLifeDays).toBe(365);
});

test('retains edited values after validation errors and resubmits a corrected PUT', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockResolvedValueOnce(editSupplierPayload)
    .mockRejectedValueOnce(
      new ApiError('http', '', {
        status: 422,
        fieldErrors: { packageSize: 'Уточніть розмір упаковки.' },
      }),
    )
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce(populatedProductList);
  await openEdit(requestFn, 'Молоко пастеризоване 2,5%');
  await screen.findByRole('option', {
    name: 'Постачальник тестовий',
  });
  fireEvent.change(screen.getByLabelText('Розмір упаковки'), {
    target: { value: '2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
  expect(await screen.findByText('Уточніть розмір упаковки.')).toBeTruthy();
  expect(screen.queryByText('Продукт оновлено.')).toBeNull();
  expect(screen.getByRole('button', { name: 'Зберегти зміни' })).toBeTruthy();
  expect(screen.getByLabelText('Розмір упаковки').value).toBe('2');
  fireEvent.change(screen.getByLabelText('Розмір упаковки'), {
    target: { value: '3' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
  expect(await screen.findByText('Продукт оновлено.')).toBeTruthy();
  expect(putCalls(requestFn)).toHaveLength(2);
  expect(JSON.parse(putCalls(requestFn)[1][1].body).packageSize).toBe(3);
});

test('retains values after a forbidden update and keeps the submit action available', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockResolvedValueOnce(editSupplierPayload)
    .mockRejectedValueOnce(new ApiError('http', '', { status: 403 }));
  await openEdit(requestFn, 'Молоко пастеризоване 2,5%');
  await screen.findByRole('option', {
    name: 'Постачальник тестовий',
  });
  fireEvent.change(screen.getByLabelText('Назва продукту'), {
    target: { value: 'Молоко фермерське' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
  expect(
    await screen.findByText(
      'Доступ заборонено або не вдалося підтвердити запит.',
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Продукт оновлено.')).toBeNull();
  expect(screen.getByLabelText('Назва продукту').value).toBe(
    'Молоко фермерське',
  );
  expect(screen.getByRole('button', { name: 'Зберегти зміни' }).disabled).toBe(
    false,
  );
  expect(putCalls(requestFn)).toHaveLength(1);
});

test('offers a catalog check after a stale product or supplier reference', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockResolvedValueOnce(editSupplierPayload)
    .mockRejectedValueOnce(new ApiError('http', '', { status: 404 }))
    .mockResolvedValueOnce(populatedProductList);
  await openEdit(requestFn, 'Молоко пастеризоване 2,5%');
  await screen.findByRole('option', {
    name: 'Постачальник тестовий',
  });
  fireEvent.change(screen.getByLabelText('Назва продукту'), {
    target: { value: 'Молоко фермерське' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
  expect(
    await screen.findByText(
      /посилання на продукт або постачальника могло застаріти/,
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Продукт оновлено.')).toBeNull();
  expect(screen.getByLabelText('Назва продукту').value).toBe(
    'Молоко фермерське',
  );
  expect(screen.queryByRole('button', { name: 'Зберегти зміни' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Перевірити каталог' }));
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  expect(putCalls(requestFn)).toHaveLength(1);
});

test('locks duplicate edit submits and never replays an uncertain update', async () => {
  const submission = deferred();
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(populatedProductList)
    .mockResolvedValueOnce(editSupplierPayload)
    .mockReturnValueOnce(submission.promise)
    .mockResolvedValueOnce(populatedProductList);
  await openEdit(requestFn, 'Молоко пастеризоване 2,5%');
  await screen.findByRole('option', {
    name: 'Постачальник тестовий',
  });
  const save = screen.getByRole('button', { name: 'Зберегти зміни' });
  fireEvent.submit(save.form);
  fireEvent.submit(save.form);
  expect(putCalls(requestFn)).toHaveLength(1);
  submission.reject(new ApiError('transport', ''));
  expect(await screen.findByText(/Продукт міг бути оновлений/)).toBeTruthy();
  expect(screen.queryByText('Продукт оновлено.')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Зберегти зміни' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Перевірити каталог' }));
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Продукти' }),
  );
  expect(putCalls(requestFn)).toHaveLength(1);
});

function deleteCalls(requestFn) {
  return requestFn.mock.calls.filter(
    ([, options]) => options?.method === 'DELETE',
  );
}

async function openArchive(requestFn, productName) {
  renderProducts(requestFn);
  const trigger = await screen.findByRole('button', {
    name: `Архівувати ${productName}`,
  });
  fireEvent.click(trigger);
  return {
    trigger,
    dialog: await screen.findByRole('alertdialog', {
      name: 'Архівувати продукт?',
    }),
  };
}

test('shows the product name, remaining balance and retention note and focuses cancel', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(listPayload(populatedProductList.items));
  const { dialog } = await openArchive(requestFn, 'Сир твердий');
  const description = within(dialog).getByText(/буде архівовано/);
  expect(description.textContent).toContain('Сир твердий');
  expect(description.textContent).toContain('Залишок: 2,5 кг');
  expect(within(dialog).getByText(/збережуться без змін/)).toBeTruthy();
  expect(
    within(dialog).getByText(
      /більше не буде доступний для активного використання/,
    ),
  ).toBeTruthy();
  expect(document.activeElement).toBe(
    within(dialog).getByRole('button', { name: 'Скасувати' }),
  );
  expect(deleteCalls(requestFn)).toHaveLength(0);
});

test('cancels archive without a DELETE request and restores focus to the trigger', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(listPayload(populatedProductList.items));
  const { trigger, dialog } = await openArchive(requestFn, 'Сир твердий');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(deleteCalls(requestFn)).toHaveLength(0);
  expect(screen.getByText('Сир твердий')).toBeTruthy();
  expect(document.activeElement).toBe(trigger);
});

test('cancels archive with Escape without a DELETE request', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(listPayload(populatedProductList.items));
  const { trigger, dialog } = await openArchive(requestFn, 'Сир твердий');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(deleteCalls(requestFn)).toHaveLength(0);
  expect(document.activeElement).toBe(trigger);
});

test('archives a stocked product over protected DELETE and reloads the catalog', async () => {
  const reload = listPayload(
    populatedProductList.items.filter((item) => item.id !== 11),
    { totalCount: 5, attentionCount: 3 },
  );
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(listPayload(populatedProductList.items))
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(reload);
  const { dialog } = await openArchive(requestFn, 'Сир твердий');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Архівувати' }));
  expect(await screen.findByText('Продукт архівовано.')).toBeTruthy();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(deleteCalls(requestFn)).toHaveLength(1);
  const [url, options, transportOptions] = deleteCalls(requestFn)[0];
  expect(url).toBe('/api/products/11');
  expect(options.redirect).toBe('error');
  expect(transportOptions.protectedWrite).toBe(true);
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Продукти' }),
  );
  expect(requestFn).toHaveBeenCalledTimes(3);
});

test('keeps the archive dialog and product context after a denied write', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(listPayload(populatedProductList.items))
    .mockRejectedValueOnce(new ApiError('http', '', { status: 403 }));
  const { dialog } = await openArchive(requestFn, 'Сир твердий');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Архівувати' }));
  const message = await within(dialog).findByText(
    'Доступ заборонено або не вдалося підтвердити запит.',
  );
  expect(message).toBeTruthy();
  expect(screen.getByRole('alertdialog')).toBe(dialog);
  expect(
    within(dialog).getByRole('button', { name: 'Архівувати' }).disabled,
  ).toBe(false);
  expect(
    within(dialog).getByRole('button', { name: 'Скасувати' }).disabled,
  ).toBe(false);
  expect(deleteCalls(requestFn)).toHaveLength(1);
});

test('keeps archive retryable when the request was not dispatched', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(listPayload(populatedProductList.items))
    .mockRejectedValueOnce(
      Object.assign(new ApiError('transport', ''), { beforeDispatch: true }),
    );
  const { dialog } = await openArchive(requestFn, 'Сир твердий');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Архівувати' }));
  expect(
    await within(dialog).findByText(
      'Не вдалося підготувати запит. Спробуйте ще раз.',
    ),
  ).toBeTruthy();
  expect(screen.getByRole('alertdialog')).toBe(dialog);
  expect(
    within(dialog).getByRole('button', { name: 'Архівувати' }).disabled,
  ).toBe(false);
  expect(
    within(dialog).queryByRole('button', { name: 'Перевірити каталог' }),
  ).toBeNull();
  expect(deleteCalls(requestFn)).toHaveLength(1);
});

test('never replays a lost archive response and offers a catalog check instead', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(listPayload(populatedProductList.items))
    .mockRejectedValueOnce(new ApiError('transport', ''))
    .mockResolvedValueOnce(listPayload(populatedProductList.items));
  const { dialog } = await openArchive(requestFn, 'Сир твердий');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Архівувати' }));
  expect(
    await within(dialog).findByText(
      'Продукт міг бути архівований. Перевірте каталог перед новою спробою.',
    ),
  ).toBeTruthy();
  expect(
    within(dialog).queryByRole('button', { name: 'Архівувати' }),
  ).toBeNull();
  expect(
    within(dialog).queryByRole('button', { name: 'Скасувати' }),
  ).toBeNull();
  expect(deleteCalls(requestFn)).toHaveLength(1);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Перевірити каталог' }),
  );
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Продукти' }),
  );
  expect(deleteCalls(requestFn)).toHaveLength(1);
});

test('locks duplicate archive confirms to a single DELETE', async () => {
  const submission = deferred();
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(listPayload(populatedProductList.items))
    .mockReturnValueOnce(submission.promise)
    .mockResolvedValueOnce(listPayload(populatedProductList.items));
  const { dialog } = await openArchive(requestFn, 'Сир твердий');
  const confirm = within(dialog).getByRole('button', { name: 'Архівувати' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(deleteCalls(requestFn)).toHaveLength(1);
  submission.resolve(null);
  expect(await screen.findByText('Продукт архівовано.')).toBeTruthy();
  expect(deleteCalls(requestFn)).toHaveLength(1);
});

test('cancel once then archives the stocked fixture (independent check)', async () => {
  const reload = listPayload(
    populatedProductList.items.filter((item) => item.id !== 11),
    { totalCount: 5, attentionCount: 3 },
  );
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(listPayload(populatedProductList.items))
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(reload);
  const { trigger, dialog } = await openArchive(requestFn, 'Сир твердий');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(deleteCalls(requestFn)).toHaveLength(0);
  expect(document.activeElement).toBe(trigger);
  expect(screen.getByText('Сир твердий')).toBeTruthy();

  fireEvent.click(trigger);
  const reopened = await screen.findByRole('alertdialog', {
    name: 'Архівувати продукт?',
  });
  fireEvent.click(within(reopened).getByRole('button', { name: 'Архівувати' }));
  expect(await screen.findByText('Продукт архівовано.')).toBeTruthy();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(deleteCalls(requestFn)).toHaveLength(1);
  expect(deleteCalls(requestFn)[0][0]).toBe('/api/products/11');
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Продукти' }),
  );
});
