// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { ApiError } from '../../src/api/client.js';
import {
  populatedProductList,
  productDetails,
} from '../../src/api/mocks/stockHandlers.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import ProductPage from '../../src/pages/ProductPage.jsx';
import StockPage from '../../src/pages/StockPage.jsx';

afterEach(cleanup);

function cloneProduct(id) {
  return globalThis.structuredClone(productDetails[id]);
}

function renderProduct(requestFn, initialEntry = '/stock/42') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthContext.Provider
        value={{
          phase: 'authenticated',
          account: { username: 'stock.fixture', role: 'Employee' },
          protectedRequest: requestFn,
        }}
      >
        <Routes>
          <Route path="/stock" element={<StockPage />} />
          <Route path="/stock/:id" element={<ProductPage />} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>,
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

function NavigationButtons() {
  const navigate = useNavigate();
  return (
    <div>
      <button type="button" onClick={() => navigate('/stock/14')}>
        До борошна
      </button>
      <button type="button" onClick={() => navigate('/stock/42')}>
        До молока
      </button>
    </div>
  );
}

function renderWithNavigation(requestFn) {
  return render(
    <MemoryRouter initialEntries={['/stock/42']}>
      <AuthContext.Provider
        value={{
          phase: 'authenticated',
          account: { username: 'stock.fixture', role: 'Employee' },
          protectedRequest: requestFn,
        }}
      >
        <NavigationButtons />
        <Routes>
          <Route path="/stock/:id" element={<ProductPage />} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

test('opens product 42 from the stock list link', async () => {
  const requestFn = vi.fn(async (url) => {
    if (url === '/api/products') {
      return globalThis.structuredClone(populatedProductList);
    }
    if (url === '/api/products/42') return cloneProduct(42);
    throw new Error(`Unexpected URL: ${url}`);
  });
  renderProduct(requestFn, '/stock');

  const link = await screen.findByRole('link', {
    name: 'Молоко пастеризоване 2,5%',
  });
  expect(link.getAttribute('href')).toBe('/stock/42');
  fireEvent.click(link);

  expect(
    await screen.findByRole('heading', {
      name: 'Молоко пастеризоване 2,5%',
    }),
  ).toBeTruthy();
  expect(requestFn.mock.calls.map(([url]) => url)).toContain(
    '/api/products/42',
  );
});

test('renders localized details for direct entry to product 42 in supplied order', async () => {
  const requestFn = vi.fn(async () => cloneProduct(42));
  const view = renderProduct(requestFn);

  expect(
    await screen.findByRole('heading', {
      name: 'Молоко пастеризоване 2,5%',
    }),
  ).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(1);
  expect(requestFn.mock.calls[0][0]).toBe('/api/products/42');
  expect(requestFn.mock.calls[0][1].signal).toBeInstanceOf(
    globalThis.AbortSignal,
  );

  const text = view.container.textContent;
  expect(text).toContain('Молочка');
  expect(text).toContain('Молочна ферма «Луг»');
  expect(text).toContain('Доставка: 2 дні');
  expect(screen.getAllByText('Норма')).toHaveLength(2);
  expect(screen.getByText('18 л')).toBeTruthy();
  expect(screen.getByText('4 л')).toBeTruthy();
  expect(screen.getByText('4,5 дн')).toBeTruthy();
  expect(screen.getByText('Залишок')).toBeTruthy();
  expect(screen.getByText('Витрата / день')).toBeTruthy();
  expect(screen.getByText('Вистачить')).toBeTruthy();

  expect(
    screen
      .getAllByText(/^\d+(?:,\d+)? л з \d+(?:,\d+)? л$/)
      .map((el) => el.textContent),
  ).toEqual(['10 л з 20 л', '8 л з 10 л']);
  expect(screen.getByText('08.12.2026')).toBeTruthy();
  expect(screen.getByText('14.12.2026')).toBeTruthy();
  expect(screen.getByText('10.12.2026')).toBeTruthy();
  expect(screen.getByText('Спливає')).toBeTruthy();

  expect(screen.getByText('Використано')).toBeTruthy();
  expect(screen.getByText('Надійшло')).toBeTruthy();
  expect(screen.getByText('Зіпсовано')).toBeTruthy();
  expect(text.indexOf('Використано')).toBeLessThan(text.indexOf('Надійшло'));
  expect(text.indexOf('Надійшло')).toBeLessThan(text.indexOf('Зіпсовано'));
  expect(screen.getByText('2 л')).toBeTruthy();
  expect(screen.getAllByText('10 л').length).toBeGreaterThanOrEqual(1);
  expect(screen.getByText('0,5 л')).toBeTruthy();
  expect(screen.getAllByText(/Олена Коваль/).length).toBeGreaterThanOrEqual(1);
  expect(screen.getByText(/Іван Петренко/)).toBeTruthy();

  const back = screen.getByRole('link', { name: 'Склад' });
  expect(back.getAttribute('href')).toBe('/stock');
});

test('shows empty batches independently from movements and measures', async () => {
  const detail = cloneProduct(42);
  detail.batches = [];
  const requestFn = vi.fn(async () => detail);
  renderProduct(requestFn);

  expect(
    await screen.findByRole('heading', {
      name: 'Молоко пастеризоване 2,5%',
    }),
  ).toBeTruthy();
  expect(screen.getByText('Партій немає')).toBeTruthy();
  expect(screen.getByText('Використано')).toBeTruthy();
  expect(screen.getByText('18 л')).toBeTruthy();
  expect(screen.queryByText('10 л з 20 л')).toBeNull();
});

test('shows empty movements independently from batches and measures', async () => {
  const detail = cloneProduct(42);
  detail.recentMovements = [];
  const requestFn = vi.fn(async () => detail);
  renderProduct(requestFn);

  expect(
    await screen.findByRole('heading', {
      name: 'Молоко пастеризоване 2,5%',
    }),
  ).toBeTruthy();
  expect(screen.getByText('Останніх рухів немає')).toBeTruthy();
  expect(screen.getByText('10 л з 20 л')).toBeTruthy();
  expect(screen.getByText('18 л')).toBeTruthy();
  expect(screen.queryByText('Використано')).toBeNull();
});

test('shows loading without product data', () => {
  const requestFn = vi.fn(() => new Promise(() => {}));
  renderProduct(requestFn);

  expect(screen.getByRole('heading', { name: 'Продукт' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Завантаження');
  expect(screen.getByRole('link', { name: 'Склад' }).getAttribute('href')).toBe(
    '/stock',
  );
  expect(screen.queryByText('Молоко пастеризоване 2,5%')).toBeNull();
  expect(requestFn.mock.calls[0][0]).toBe('/api/products/42');
});

test('shows forbidden state without data or retry', async () => {
  const requestFn = vi.fn(async () => {
    throw new ApiError('http', 'Forbidden', { status: 403, code: 'FORBIDDEN' });
  });
  renderProduct(requestFn);

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('Доступ заборонено');
  expect(screen.getByRole('heading', { name: 'Продукт' })).toBeTruthy();
  expect(screen.queryByText('Молоко пастеризоване 2,5%')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Повторити' })).toBeNull();
});

test('shows missing product for HTTP 404 without retry', async () => {
  const requestFn = vi.fn(async () => {
    throw new ApiError('http', 'Not Found', {
      status: 404,
      code: 'BAD_REQUEST',
    });
  });
  renderProduct(requestFn);

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Продукт не знайдено',
  );
  expect(screen.getByRole('heading', { name: 'Продукт' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Повторити' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Склад' }).getAttribute('href')).toBe(
    '/stock',
  );
});

test('treats a non-numeric id as missing without requesting', async () => {
  const requestFn = vi.fn(async () => cloneProduct(42));
  renderProduct(requestFn, '/stock/abc');

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Продукт не знайдено',
  );
  expect(requestFn).not.toHaveBeenCalled();
});

test('retries after a generic failure and renders recovered data', async () => {
  const requestFn = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError('http', 'Service unavailable', {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      }),
    )
    .mockResolvedValueOnce(cloneProduct(42));
  renderProduct(requestFn);

  expect(await screen.findByRole('button', { name: 'Повторити' })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Не вдалося завантажити дані',
  );
  expect(screen.getByRole('heading', { name: 'Продукт' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));

  expect(
    await screen.findByRole('heading', {
      name: 'Молоко пастеризоване 2,5%',
    }),
  ).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('link', { name: 'Склад' }).getAttribute('href')).toBe(
    '/stock',
  );
});

test('ignores late success after the id changes', async () => {
  const milk = deferred();
  const flour = deferred();
  const requestFn = vi.fn((url) => {
    if (url === '/api/products/42') return milk.promise;
    if (url === '/api/products/14') return flour.promise;
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  });
  renderWithNavigation(requestFn);

  fireEvent.click(screen.getByRole('button', { name: 'До борошна' }));
  await act(async () => {
    flour.resolve(cloneProduct(14));
  });

  expect(
    await screen.findByRole('heading', { name: 'Борошно пшеничне' }),
  ).toBeTruthy();
  expect(requestFn.mock.calls[0][1].signal.aborted).toBe(true);

  await act(async () => {
    milk.resolve(cloneProduct(42));
  });

  expect(
    screen.getByRole('heading', { name: 'Борошно пшеничне' }),
  ).toBeTruthy();
  expect(
    screen.queryByRole('heading', { name: 'Молоко пастеризоване 2,5%' }),
  ).toBeNull();
});

test('ignores late failure after the id changes', async () => {
  const milk = deferred();
  const flour = deferred();
  const requestFn = vi.fn((url) => {
    if (url === '/api/products/42') return milk.promise;
    if (url === '/api/products/14') return flour.promise;
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  });
  renderWithNavigation(requestFn);

  fireEvent.click(screen.getByRole('button', { name: 'До борошна' }));
  await act(async () => {
    flour.resolve(cloneProduct(14));
  });

  expect(
    await screen.findByRole('heading', { name: 'Борошно пшеничне' }),
  ).toBeTruthy();
  expect(requestFn.mock.calls[0][1].signal.aborted).toBe(true);

  await act(async () => {
    milk.reject(
      new ApiError('http', 'Service unavailable', {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      }),
    );
  });

  expect(
    screen.getByRole('heading', { name: 'Борошно пшеничне' }),
  ).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('aborts the request on unmount and ignores late success', async () => {
  const pending = deferred();
  const requestFn = vi.fn(() => pending.promise);
  const view = renderProduct(requestFn);

  const signal = requestFn.mock.calls[0][1].signal;
  expect(signal).toBeInstanceOf(globalThis.AbortSignal);
  view.unmount();
  expect(signal.aborted).toBe(true);

  await act(async () => {
    pending.resolve(cloneProduct(42));
  });
});

test('aborts the request on unmount and ignores late failure', async () => {
  const pending = deferred();
  const requestFn = vi.fn(() => pending.promise);
  const view = renderProduct(requestFn);

  const signal = requestFn.mock.calls[0][1].signal;
  view.unmount();
  expect(signal.aborted).toBe(true);

  await act(async () => {
    pending.reject(
      new ApiError('http', 'Service unavailable', {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      }),
    );
  });
});
