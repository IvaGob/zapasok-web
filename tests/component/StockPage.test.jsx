// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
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

function populatedRequest() {
  return vi.fn(async () => globalThis.structuredClone(populatedProductList));
}

test('renders counts, table facts and named statuses for an owner', async () => {
  const requestFn = populatedRequest();
  renderStock(requestFn, 'Owner');

  expect(screen.getByRole('heading', { name: 'Склад' })).toBeTruthy();
  expect(
    await screen.findByText('6 продуктів · 4 потребують уваги'),
  ).toBeTruthy();
  expect(screen.getByText('Показано 6 з 6')).toBeTruthy();

  expect(screen.getAllByText('Норма')).toHaveLength(2);
  expect(screen.getByText('Мало')).toBeTruthy();
  expect(screen.getByText('Критично')).toBeTruthy();
  expect(screen.getByText('Спливає')).toBeTruthy();
  expect(screen.getByText('Прострочено')).toBeTruthy();

  const table = screen.getByRole('table', { name: 'Продукти на складі' });
  expect(within(table).getAllByText('Молочка')).toHaveLength(3);
  expect(screen.getByText('2,5 кг')).toBeTruthy();
  expect(screen.getByText('0,5 кг')).toBeTruthy();
  expect(screen.getByText('18 л')).toBeTruthy();
  expect(screen.getByText('3 шт')).toBeTruthy();
  expect(screen.getByText('4,5 дн')).toBeTruthy();
  expect(screen.getByText('1,5 дн')).toBeTruthy();
  expect(screen.getByText('14.12.2026')).toBeTruthy();
  expect(screen.getByText('01.03.2027')).toBeTruthy();

  const milk = screen
    .getByRole('link', { name: 'Молоко пастеризоване 2,5%' })
    .closest('tr');
  expect(
    screen.getByRole('link', { name: 'Молоко пастеризоване 2,5%' }),
  ).toBeTruthy();
  expect(
    screen
      .getByRole('link', { name: 'Молоко пастеризоване 2,5%' })
      .getAttribute('href'),
  ).toBe('/stock/42');
  expect(
    screen.getByRole('link', { name: 'Сироп карамель' }).getAttribute('href'),
  ).toBe('/stock/15');
  expect(within(milk).getByText('18 л · вистачить на 4,5 дн')).toBeTruthy();

  const receive = screen.getByRole('link', { name: /Надходження/ });
  expect(receive.getAttribute('href')).toBe('/receive');

  expect(requestFn).toHaveBeenCalledTimes(1);
  expect(requestFn.mock.calls[0][0]).toBe('/api/products');
});

test('renders the same stock overview for an employee', async () => {
  const requestFn = populatedRequest();
  renderStock(requestFn, 'Employee');

  expect(
    await screen.findByText('6 продуктів · 4 потребують уваги'),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Склад' })).toBeTruthy();
  expect(screen.getByText('Показано 6 з 6')).toBeTruthy();
  expect(screen.getByText('Борошно пшеничне')).toBeTruthy();
  expect(screen.getByText('Критично')).toBeTruthy();
});

test('shows zero and unavailable values without hiding missing data', async () => {
  const requestFn = populatedRequest();
  renderStock(requestFn);

  expect(await screen.findByText('Сироп карамель')).toBeTruthy();

  const syrupRow = screen.getByText('Сироп карамель').closest('tr');
  expect(within(syrupRow).getByText('0 л')).toBeTruthy();
  expect(within(syrupRow).getAllByText('—')).toHaveLength(2);

  const flourRow = screen.getByText('Борошно пшеничне').closest('tr');
  expect(within(flourRow).getByText('—')).toBeTruthy();
  expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3);
});

test('keeps the heading visible with a distinct pending state', async () => {
  const requestFn = vi.fn(() => new Promise(() => {}));
  renderStock(requestFn);

  expect(screen.getByRole('heading', { name: 'Склад' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Завантаження');
  expect(screen.queryByText('6 продуктів · 4 потребують уваги')).toBeNull();
  expect(screen.queryByText('Молоко пастеризоване 2,5%')).toBeNull();
});

test('renders the empty inventory state with zero counts', async () => {
  const requestFn = vi.fn(async () =>
    globalThis.structuredClone(emptyProductList),
  );
  renderStock(requestFn);

  expect(await screen.findByText('На складі немає продуктів')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Склад' })).toBeTruthy();
  expect(screen.getByText('0 продуктів · 0 потребують уваги')).toBeTruthy();
  expect(screen.getByText('Показано 0 з 0')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('shows access denied without data or a retry control', async () => {
  const requestFn = vi.fn(async () => {
    throw new ApiError('http', 'Forbidden', {
      status: 403,
      code: 'FORBIDDEN',
    });
  });
  renderStock(requestFn);

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('Доступ заборонено');
  expect(screen.getByRole('heading', { name: 'Склад' })).toBeTruthy();
  expect(screen.queryByText('Молоко пастеризоване 2,5%')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Повторити' })).toBeNull();
});

test('retries after a failed load and renders the recovered data', async () => {
  const requestFn = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError('http', 'Service unavailable', {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      }),
    )
    .mockResolvedValueOnce(globalThis.structuredClone(populatedProductList));
  renderStock(requestFn);

  expect(await screen.findByRole('button', { name: 'Повторити' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Склад' })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Не вдалося завантажити дані',
  );

  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));

  expect(
    await screen.findByText('6 продуктів · 4 потребують уваги'),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Повторити' })).toBeNull();
  expect(screen.getByRole('heading', { name: 'Склад' })).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(2);
});
