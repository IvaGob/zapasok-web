// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { ApiError } from '../../src/api/client.js';
import {
  emptyProductList,
  populatedProductList,
} from '../../src/api/mocks/stockHandlers.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import StockPage from '../../src/pages/StockPage.jsx';

afterEach(cleanup);

function renderStock(requestFn, role = 'Owner') {
  return render(
    <MemoryRouter>
      <AuthContext.Provider
        value={{
          phase: 'authenticated',
          account: { username: 'stock.fixture', role },
          protectedRequest: requestFn,
        }}
      >
        <StockPage />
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

function requestUrl(call) {
  return new globalThis.URL(call[0], 'http://localhost');
}

function searchParams(call) {
  return requestUrl(call).searchParams;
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

function productLinkNames() {
  return screen
    .getAllByRole('link')
    .filter((link) => link.getAttribute('href')?.startsWith('/stock/'))
    .map((link) => link.textContent);
}

function categoryButton(name) {
  return screen.getByRole('button', { name });
}

async function expectInitialList(requestFn) {
  expect(
    await screen.findByText('6 продуктів · 4 потребують уваги'),
  ).toBeTruthy();
  expect(screen.getByText('Показано 6 з 6')).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(1);
  const call = requestFn.mock.calls[0];
  expect(requestUrl(call).pathname).toBe('/api/products');
  expect(searchParams(call).has('search')).toBe(false);
  expect(searchParams(call).has('category')).toBe(false);
}

const milk = productByName('Молоко пастеризоване 2,5%');
const cheese = productByName('Сир твердий');
const yogurt = productByName('Йогурт натуральний');
const coffee = productByName('Кава мелена');
const flour = productByName('Борошно пшеничне');
const syrup = productByName('Сироп карамель');

test('shows an accessible search and every category choice with «Усі» selected', async () => {
  const requestFn = vi.fn(async () =>
    globalThis.structuredClone(populatedProductList),
  );
  renderStock(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', {
    name: 'Пошук продукту',
  });
  expect(searchbox.getAttribute('placeholder')).toBe('Пошук продукту');
  expect(screen.getByLabelText('Пошук продукту')).toBe(searchbox);

  for (const label of [
    'Усі',
    'Молочка',
    'Кава',
    'Випічка',
    'Сиропи',
    'Упаковка',
    'Бакалія',
  ]) {
    expect(categoryButton(label)).toBeTruthy();
  }
  expect(categoryButton('Усі').getAttribute('aria-pressed')).toBe('true');
  expect(categoryButton('Молочка').getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByRole('group', { name: 'Категорія' })).toBeTruthy();
});

test('requests combined filters and displays returned rows in service order', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValue(listPayload([coffee, milk]));
  renderStock(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', {
    name: 'Пошук продукту',
  });
  fireEvent.change(searchbox, { target: { value: 'молоко' } });
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  let params = searchParams(requestFn.mock.calls[1]);
  expect(params.get('search')).toBe('молоко');
  expect(params.has('category')).toBe(false);

  fireEvent.click(categoryButton('Молочка'));

  expect(await screen.findByText('Показано 2 з 6')).toBeTruthy();
  params = searchParams(requestFn.mock.calls[2]);
  expect(params.get('search')).toBe('молоко');
  expect(params.get('category')).toBe('DAIRY');
  expect(screen.getByText('6 продуктів · 4 потребують уваги')).toBeTruthy();
  expect(categoryButton('Молочка').getAttribute('aria-pressed')).toBe('true');
  expect(categoryButton('Усі').getAttribute('aria-pressed')).toBe('false');
  expect(searchbox.value).toBe('молоко');
  expect(productLinkNames()).toEqual([coffee.name, milk.name]);
});

test('keeps the search term when «Усі» is selected again', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValueOnce(listPayload([coffee]))
    .mockResolvedValue(listPayload([coffee]));
  renderStock(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', {
    name: 'Пошук продукту',
  });
  fireEvent.change(searchbox, { target: { value: 'кава' } });
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();

  fireEvent.click(categoryButton('Кава'));
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  let params = searchParams(requestFn.mock.calls[2]);
  expect(params.get('search')).toBe('кава');
  expect(params.get('category')).toBe('COFFEE');

  fireEvent.click(categoryButton('Усі'));
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  params = searchParams(requestFn.mock.calls[3]);
  expect(params.get('search')).toBe('кава');
  expect(params.has('category')).toBe(false);
  expect(searchbox.value).toBe('кава');
  expect(categoryButton('Усі').getAttribute('aria-pressed')).toBe('true');
});

test('shows a distinct no-matches state and clearing restores results', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValueOnce(listPayload([]))
    .mockResolvedValueOnce(listPayload([]))
    .mockResolvedValue(globalThis.structuredClone(populatedProductList));
  renderStock(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', {
    name: 'Пошук продукту',
  });
  fireEvent.change(searchbox, { target: { value: 'відсутній продукт' } });

  expect(await screen.findByText('Продуктів не знайдено')).toBeTruthy();
  expect(screen.getByText('6 продуктів · 4 потребують уваги')).toBeTruthy();
  expect(screen.getByText('Показано 0 з 6')).toBeTruthy();
  expect(screen.queryByText('На складі немає продуктів')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();

  fireEvent.click(categoryButton('Випічка'));
  expect(await screen.findByText('Продуктів не знайдено')).toBeTruthy();
  let params = searchParams(requestFn.mock.calls[2]);
  expect(params.get('search')).toBe('відсутній продукт');
  expect(params.get('category')).toBe('BAKERY');

  fireEvent.change(searchbox, { target: { value: '' } });
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  params = searchParams(requestFn.mock.calls[3]);
  expect(params.has('search')).toBe(false);
  expect(params.get('category')).toBe('BAKERY');
  expect(screen.queryByText('Продуктів не знайдено')).toBeNull();
  expect(productLinkNames()).toContain(flour.name);
});

test('omits a blank search while keeping the selected category', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValue(listPayload([syrup]));
  renderStock(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', {
    name: 'Пошук продукту',
  });
  fireEvent.change(searchbox, { target: { value: '   ' } });
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  expect(searchParams(requestFn.mock.calls[1]).has('search')).toBe(false);

  fireEvent.click(categoryButton('Сиропи'));
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  const params = searchParams(requestFn.mock.calls[2]);
  expect(params.has('search')).toBe(false);
  expect(params.get('category')).toBe('SYRUPS');
  expect(productLinkNames()).toEqual([syrup.name]);
});

test('restores the full list when «Усі» follows a category', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValueOnce(listPayload([milk]))
    .mockResolvedValue(globalThis.structuredClone(populatedProductList));
  renderStock(requestFn);
  await expectInitialList(requestFn);

  fireEvent.click(categoryButton('Молочка'));
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  expect(searchParams(requestFn.mock.calls[1]).get('category')).toBe('DAIRY');

  fireEvent.click(categoryButton('Усі'));
  expect(await screen.findByText('Показано 6 з 6')).toBeTruthy();
  const params = searchParams(requestFn.mock.calls[2]);
  expect(params.has('category')).toBe(false);
  expect(params.has('search')).toBe(false);
  expect(categoryButton('Усі').getAttribute('aria-pressed')).toBe('true');
});

test('maps the Бакалія choice to the GROCERY category', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValue(listPayload([]));
  renderStock(requestFn);
  await expectInitialList(requestFn);

  fireEvent.click(categoryButton('Бакалія'));
  expect(await screen.findByText('Продуктів не знайдено')).toBeTruthy();
  const params = searchParams(requestFn.mock.calls[1]);
  expect(params.get('category')).toBe('GROCERY');
  expect(categoryButton('Бакалія').getAttribute('aria-pressed')).toBe('true');
});

test('retries a failed combined request with the same filters', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValueOnce(listPayload([cheese]))
    .mockRejectedValueOnce(
      new ApiError('http', 'Service unavailable', {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      }),
    )
    .mockResolvedValue(listPayload([cheese]));
  renderStock(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', {
    name: 'Пошук продукту',
  });
  fireEvent.change(searchbox, { target: { value: 'сир' } });
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();

  fireEvent.click(categoryButton('Молочка'));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Не вдалося завантажити дані',
  );

  const failedUrl = requestFn.mock.calls[2][0];
  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));

  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  expect(requestFn.mock.calls[3][0]).toBe(failedUrl);
  const params = searchParams(requestFn.mock.calls[3]);
  expect(params.get('search')).toBe('сир');
  expect(params.get('category')).toBe('DAIRY');
  expect(searchbox.value).toBe('сир');
  expect(productLinkNames()).toEqual([cheese.name]);
});

test('aborts obsolete reads and ignores a stale success on rapid changes', async () => {
  const stale = deferred();
  const current = deferred();
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockReturnValueOnce(stale.promise)
    .mockReturnValueOnce(current.promise);
  renderStock(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', {
    name: 'Пошук продукту',
  });
  fireEvent.change(searchbox, { target: { value: 'молоко' } });
  const staleSignal = requestFn.mock.calls[1][1].signal;
  expect(staleSignal.aborted).toBe(false);

  fireEvent.change(searchbox, { target: { value: 'йогурт' } });
  expect(staleSignal.aborted).toBe(true);
  expect(searchParams(requestFn.mock.calls[2]).get('search')).toBe('йогурт');

  current.resolve(listPayload([yogurt]));
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  expect(productLinkNames()).toEqual([yogurt.name]);

  stale.resolve(listPayload([milk]));
  await waitFor(() => {
    expect(screen.queryByRole('alert')).toBeNull();
  });
  expect(productLinkNames()).toEqual([yogurt.name]);
  expect(screen.getByText('Показано 1 з 6')).toBeTruthy();
});

test('ignores a stale error after a rapid combined change', async () => {
  const stale = deferred();
  const current = deferred();
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockReturnValueOnce(stale.promise)
    .mockReturnValueOnce(current.promise);
  renderStock(requestFn);
  await expectInitialList(requestFn);

  const searchbox = screen.getByRole('searchbox', {
    name: 'Пошук продукту',
  });
  fireEvent.change(searchbox, { target: { value: 'кава' } });
  const staleSignal = requestFn.mock.calls[1][1].signal;

  fireEvent.click(categoryButton('Кава'));
  expect(staleSignal.aborted).toBe(true);
  const params = searchParams(requestFn.mock.calls[2]);
  expect(params.get('search')).toBe('кава');
  expect(params.get('category')).toBe('COFFEE');

  current.resolve(listPayload([coffee]));
  expect(await screen.findByText('Показано 1 з 6')).toBeTruthy();
  expect(productLinkNames()).toEqual([coffee.name]);

  stale.reject(
    new ApiError('http', 'Service unavailable', {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
    }),
  );
  await waitFor(() => {
    expect(screen.queryByRole('alert')).toBeNull();
  });
  expect(productLinkNames()).toEqual([coffee.name]);
});

test('keeps the empty inventory state distinct from no matches', async () => {
  const requestFn = vi.fn(async () =>
    globalThis.structuredClone(emptyProductList),
  );
  renderStock(requestFn, 'Employee');

  expect(await screen.findByText('На складі немає продуктів')).toBeTruthy();
  expect(screen.getByText('0 продуктів · 0 потребують уваги')).toBeTruthy();
  expect(screen.getByText('Показано 0 з 0')).toBeTruthy();
  expect(screen.queryByText('Продуктів не знайдено')).toBeNull();
  expect(
    screen.getByRole('searchbox', { name: 'Пошук продукту' }),
  ).toBeTruthy();
});

test('re-clicking the active «Усі» category keeps data and makes no request', async () => {
  const requestFn = vi.fn(async () =>
    globalThis.structuredClone(populatedProductList),
  );
  renderStock(requestFn);
  await expectInitialList(requestFn);

  fireEvent.click(categoryButton('Усі'));

  expect(requestFn).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Завантаження…')).toBeNull();
  expect(screen.getByText('Показано 6 з 6')).toBeTruthy();
  expect(categoryButton('Усі').getAttribute('aria-pressed')).toBe('true');
});

test('re-clicking the active category keeps filtered data and makes no request', async () => {
  const requestFn = vi
    .fn()
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList))
    .mockResolvedValue(listPayload([milk, cheese]));
  renderStock(requestFn);
  await expectInitialList(requestFn);

  fireEvent.click(categoryButton('Молочка'));
  expect(await screen.findByText('Показано 2 з 6')).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(2);

  fireEvent.click(categoryButton('Молочка'));

  expect(requestFn).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Завантаження…')).toBeNull();
  expect(screen.getByText('Показано 2 з 6')).toBeTruthy();
  expect(productLinkNames()).toEqual([milk.name, cheese.name]);
  expect(categoryButton('Молочка').getAttribute('aria-pressed')).toBe('true');
});
