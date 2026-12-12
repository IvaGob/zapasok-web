// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router';
import { ApiError } from '../../src/api/client.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import AppRouter from '../../src/routing/AppRouter.jsx';
import PurchasePage from '../../src/pages/PurchasePage.jsx';
import { sessionResponse } from '../fixtures/discovery.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ownerAccount = { username: 'owner.fixture', role: 'Owner' };

const purchasePlan = {
  generatedAt: '2026-12-11T08:30:00+02:00',
  suppliersCount: 2,
  itemsCount: 4,
  suppliers: [
    {
      supplierId: 'supplier-moloko',
      supplierName: 'ТДВ «Молокопродукт»',
      phone: '+380 67 123 45 67',
      deliveryDays: 1,
      formattedMessage: 'Замовлення для ТДВ «Молокопродукт»',
      items: [
        {
          productId: 'p-milk',
          productName: 'Молоко пастеризоване',
          quantity: 2.5,
          unit: 'KG',
          urgent: true,
        },
        {
          productId: 'p-cream',
          productName: 'Вершки питні',
          quantity: 0.5,
          unit: 'L',
          urgent: false,
        },
      ],
    },
    {
      supplierId: 'supplier-prod',
      supplierName: 'ТОВ «Продпостач»',
      phone: '+380 50 765 43 21',
      deliveryDays: 3,
      formattedMessage: 'Замовлення для ТОВ «Продпостач»',
      items: [
        {
          productId: 'p-oil',
          productName: 'Олія соняшникова',
          quantity: 24,
          unit: 'L',
          urgent: false,
        },
        {
          productId: 'p-eggs',
          productName: 'Яйця курячі',
          quantity: 500,
          unit: 'PCS',
          urgent: false,
        },
      ],
    },
  ],
};

const altPurchasePlan = {
  generatedAt: '2026-12-11T09:15:00+02:00',
  suppliersCount: 1,
  itemsCount: 1,
  suppliers: [
    {
      supplierId: 'supplier-alt',
      supplierName: 'ФОП «Тестовий»',
      phone: '+380 44 000 00 00',
      deliveryDays: 2,
      formattedMessage: 'Замовлення для ФОП «Тестовий»',
      items: [
        {
          productId: 'p-sugar',
          productName: 'Цукор білий',
          quantity: 10,
          unit: 'KG',
          urgent: false,
        },
      ],
    },
  ],
};

const emptyPurchasePlan = {
  generatedAt: '2026-12-11T08:30:00+02:00',
  suppliersCount: 0,
  itemsCount: 0,
  suppliers: [],
};

function pageElement(requestFn, account = ownerAccount) {
  return (
    <MemoryRouter>
      <AuthContext.Provider
        value={{
          phase: 'authenticated',
          account,
          protectedRequest: requestFn,
        }}
      >
        <PurchasePage />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

function renderPurchase(requestFn, account) {
  return render(pageElement(requestFn, account));
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

function CurrentLocation() {
  const { pathname, search } = useLocation();
  return (
    <output data-testid="location" hidden>
      {pathname + search}
    </output>
  );
}

test('renders supplied groups, quantities, urgency and totals without recalculating', async () => {
  const requestFn = vi.fn(async () => globalThis.structuredClone(purchasePlan));
  renderPurchase(requestFn);

  expect(screen.getByRole('heading', { name: 'Закупівля' })).toBeTruthy();
  expect(await screen.findByText('Молоко пастеризоване')).toBeTruthy();

  expect(screen.getByText('Вершки питні')).toBeTruthy();
  expect(screen.getByText('Олія соняшникова')).toBeTruthy();
  expect(screen.getByText('Яйця курячі')).toBeTruthy();

  expect(screen.getByText('+380 67 123 45 67 · везуть 1 день')).toBeTruthy();
  expect(screen.getByText('+380 50 765 43 21 · везуть 3 дні')).toBeTruthy();

  expect(screen.getByText('2,5 кг')).toBeTruthy();
  expect(screen.getByText('0,5 л')).toBeTruthy();
  expect(screen.getByText('24 л')).toBeTruthy();
  expect(screen.getByText('500 шт')).toBeTruthy();

  expect(screen.getAllByText('Терміново')).toHaveLength(1);

  expect(document.body.textContent).toContain('Сформовано 11 грудня о 08:30');
  expect(document.body.textContent).toContain('2 постачальника');
  expect(document.body.textContent).toContain('4 позиції');

  const secondLevelHeadings = screen
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent);
  expect(secondLevelHeadings).toEqual([
    'ТДВ «Молокопродукт»',
    'ТОВ «Продпостач»',
    'Як рахується кількість',
  ]);

  expect(
    screen.getByRole('complementary', { name: 'Як рахується кількість' }),
  ).toBeTruthy();
  expect(screen.getByText(/округлено до упаковки/)).toBeTruthy();

  expect(requestFn).toHaveBeenCalledTimes(1);
  expect(requestFn.mock.calls[0][0]).toBe('/api/purchase');
});

test('keeps the heading visible with a distinct pending state', async () => {
  const requestFn = vi.fn(() => new Promise(() => {}));
  renderPurchase(requestFn);

  expect(screen.getByRole('heading', { name: 'Закупівля' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Завантаження');
  expect(screen.queryByText('Закупівлі не потрібні')).toBeNull();
});

test('renders the empty plan message without supplier groups', async () => {
  const requestFn = vi.fn(async () =>
    globalThis.structuredClone(emptyPurchasePlan),
  );
  renderPurchase(requestFn);

  expect(await screen.findByText('Закупівлі не потрібні')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Закупівля' })).toBeTruthy();
  expect(
    screen.queryByRole('complementary', { name: 'Як рахується кількість' }),
  ).toBeNull();
  expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
});

test('shows a generic error with retry for an invalid plan', async () => {
  const requestFn = vi
    .fn()
    .mockRejectedValue(new Error('Invalid purchase response'));
  renderPurchase(requestFn);

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Не вдалося завантажити дані',
  );
  expect(screen.getByRole('heading', { name: 'Закупівля' })).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Спробувати ще раз' }),
  ).toBeTruthy();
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
    .mockResolvedValueOnce(globalThis.structuredClone(purchasePlan));
  renderPurchase(requestFn);

  expect(
    await screen.findByRole('button', { name: 'Спробувати ще раз' }),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Закупівля' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Спробувати ще раз' }));

  expect(await screen.findByText('Молоко пастеризоване')).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Спробувати ще раз' }),
  ).toBeNull();
  expect(screen.getByRole('heading', { name: 'Закупівля' })).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(2);
});

test('shows access denied without a retry control', async () => {
  const requestFn = vi.fn(async () => {
    throw new ApiError('http', 'Forbidden', {
      status: 403,
      code: 'FORBIDDEN',
    });
  });
  renderPurchase(requestFn);

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('Доступ заборонено');
  expect(screen.getByRole('heading', { name: 'Закупівля' })).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Спробувати ще раз' }),
  ).toBeNull();
});

test('clears restricted content when access is denied after a successful load', async () => {
  const allowedRequest = vi.fn(async () =>
    globalThis.structuredClone(purchasePlan),
  );
  const { rerender } = renderPurchase(allowedRequest);

  expect(await screen.findByText('Молоко пастеризоване')).toBeTruthy();

  const deniedRequest = vi.fn(async () => {
    throw new ApiError('http', 'Forbidden', {
      status: 403,
      code: 'FORBIDDEN',
    });
  });
  rerender(
    pageElement(deniedRequest, {
      username: 'other.owner',
      role: 'Owner',
    }),
  );

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('Доступ заборонено');
  expect(screen.queryByText('Молоко пастеризоване')).toBeNull();
  expect(screen.queryByText('ТДВ «Молокопродукт»')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Спробувати ще раз' }),
  ).toBeNull();
});

test('retains central handling for unauthorized responses', async () => {
  const requestFn = vi.fn(async () => {
    throw new ApiError('http', 'Unauthorized', {
      status: 401,
      code: 'SESSION_REQUIRED',
    });
  });
  renderPurchase(requestFn);

  await act(async () => {
    await Promise.resolve();
  });

  expect(requestFn).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Спробувати ще раз' }),
  ).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('Завантаження');
  expect(screen.getByRole('heading', { name: 'Закупівля' })).toBeTruthy();
});

test('aborts the purchase request on unmount', async () => {
  const pending = deferred();
  const requestFn = vi.fn(() => pending.promise);
  const { unmount } = renderPurchase(requestFn);

  expect(requestFn).toHaveBeenCalledTimes(1);
  const { signal } = requestFn.mock.calls[0][1];
  expect(signal.aborted).toBe(false);

  unmount();

  expect(signal.aborted).toBe(true);
});

test('aborts and ignores the stale result after an identity change', async () => {
  const firstRequest = deferred();
  const secondRequest = deferred();
  const firstRequestFn = vi.fn(() => firstRequest.promise);
  const secondRequestFn = vi.fn(() => secondRequest.promise);
  const { rerender } = renderPurchase(firstRequestFn);

  expect(firstRequestFn).toHaveBeenCalledTimes(1);
  const firstSignal = firstRequestFn.mock.calls[0][1].signal;

  rerender(
    pageElement(secondRequestFn, {
      username: 'other.owner',
      role: 'Owner',
    }),
  );

  expect(secondRequestFn).toHaveBeenCalledTimes(1);
  expect(firstSignal.aborted).toBe(true);

  await act(async () => {
    firstRequest.resolve(globalThis.structuredClone(purchasePlan));
  });

  expect(screen.queryByText('Молоко пастеризоване')).toBeNull();
  expect(screen.queryByText('Цукор білий')).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('Завантаження');

  await act(async () => {
    secondRequest.resolve(globalThis.structuredClone(altPurchasePlan));
  });

  expect(await screen.findByText('Цукор білий')).toBeTruthy();
  expect(screen.queryByText('Молоко пастеризоване')).toBeNull();
});

async function renderRouterAtPurchase(role) {
  const urls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input) => {
      urls.push(
        typeof input === 'string' ? input : String(input?.url ?? input),
      );
      return sessionResponse(role);
    }),
  );
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/purchase']}>
        <AppRouter />
        <CurrentLocation />
      </MemoryRouter>
    </AuthProvider>,
  );
  return urls;
}

test('redirects a signed-out visitor to login without requesting the plan', async () => {
  const urls = await renderRouterAtPurchase(undefined);

  expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/login');
  expect(urls.some((url) => url.includes('/api/purchase'))).toBe(false);
});

test('redirects an employee to today without requesting the plan', async () => {
  const urls = await renderRouterAtPurchase('Employee');

  expect(await screen.findByRole('heading', { name: 'Сьогодні' })).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/');
  expect(urls.some((url) => url.includes('/api/purchase'))).toBe(false);
});
