// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { AuthContext } from '../../src/auth/useAuth.js';
import SuppliersAdminPage from '../../src/pages/SuppliersAdminPage.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderSuppliers(requestFn) {
  return render(
    <MemoryRouter>
      <AuthContext.Provider
        value={{
          phase: 'authenticated',
          account: { username: 'suppliers.fixture', role: 'Owner' },
          protectedRequest: requestFn,
        }}
      >
        <SuppliersAdminPage />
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

const suppliersFixture = [
  {
    id: 3,
    name: 'Кава Плюс',
    phone: '+380443000003',
    deliveryDays: 5,
    deliveryNote: 'Щопʼятниці',
  },
  {
    id: 1,
    name: 'Молочний Двір',
    phone: '+380442010001',
    deliveryDays: 1,
    deliveryNote: null,
  },
  {
    id: 2,
    name: 'Фруктовий Світ',
    phone: '+380442000002',
    deliveryDays: 2,
    deliveryNote: 'Замовлення до 12:00',
  },
];

test('owner sees active suppliers ordered by id with all four fields', async () => {
  const requestFn = vi.fn().mockResolvedValue({
    items: globalThis.structuredClone(suppliersFixture),
  });
  renderSuppliers(requestFn);

  expect(
    await screen.findByRole('heading', { name: 'Постачальники' }),
  ).toBeTruthy();
  expect(await screen.findByText('3 постачальники')).toBeTruthy();

  const namesInDom = Array.from(document.querySelectorAll('tbody tr')).map(
    (row) => row.querySelector('td').textContent,
  );
  expect(namesInDom[0]).toContain('Молочний Двір');
  expect(namesInDom[1]).toContain('Фруктовий Світ');
  expect(namesInDom[2]).toContain('Кава Плюс');

  expect(screen.getByText('+380442010001')).toBeTruthy();
  expect(screen.getByText('1 день')).toBeTruthy();
  expect(screen.getByText('2 дні')).toBeTruthy();
  expect(screen.getByText('5 днів')).toBeTruthy();
  expect(screen.getByText('Замовлення до 12:00')).toBeTruthy();
  expect(screen.getByText('Щопʼятниці')).toBeTruthy();

  expect(screen.getByText('+380442010001 · 1 день')).toBeTruthy();
  expect(
    screen.getByText('+380442000002 · 2 дні · Замовлення до 12:00'),
  ).toBeTruthy();
  expect(screen.getByText('+380443000003 · 5 днів · Щопʼятниці')).toBeTruthy();

  expect(screen.getByRole('columnheader', { name: 'Телефон' })).toBeTruthy();
  expect(screen.getByRole('columnheader', { name: 'Доставка' })).toBeTruthy();
  expect(screen.getByRole('columnheader', { name: 'Примітка' })).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(1);
  expect(requestFn.mock.calls[0][0]).toBe('/api/suppliers');
});

test('has no search or filter controls', async () => {
  const requestFn = vi.fn().mockResolvedValue({ items: [] });
  renderSuppliers(requestFn);
  expect(await screen.findByText('Немає постачальників')).toBeTruthy();
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
});

test('shows loading while the suppliers read is pending', () => {
  const pending = deferred();
  const requestFn = vi.fn().mockReturnValue(pending.promise);
  renderSuppliers(requestFn);

  expect(screen.getByRole('status').textContent).toContain('Завантаження');
  expect(screen.getByRole('heading', { name: 'Постачальники' })).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
});

test('shows empty state for an empty supplier list', async () => {
  const requestFn = vi.fn().mockResolvedValue({ items: [] });
  renderSuppliers(requestFn);

  expect(await screen.findByText('Немає постачальників')).toBeTruthy();
  expect(screen.getByText('0 постачальників')).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
});

test('shows error and retries successfully after a failed read', async () => {
  const requestFn = vi
    .fn()
    .mockRejectedValueOnce(Object.assign(new Error('boom'), { status: 500 }))
    .mockResolvedValueOnce({
      items: [globalThis.structuredClone(suppliersFixture[1])],
    });
  renderSuppliers(requestFn);

  expect(
    await screen.findByText('Не вдалося завантажити дані. Спробуйте ще раз.'),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));

  expect(await screen.findByText('Молочний Двір')).toBeTruthy();
  expect(screen.getByText('1 постачальник')).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(2);
});

test('shows error state for a malformed supplier payload', async () => {
  const requestFn = vi.fn().mockResolvedValue({ items: 'not-an-array' });
  renderSuppliers(requestFn);

  expect(
    await screen.findByText('Не вдалося завантажити дані. Спробуйте ще раз.'),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Повторити' })).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
});

test('shows access denied without retry for a forbidden read', async () => {
  const requestFn = vi.fn().mockRejectedValue(
    Object.assign(new Error('forbidden'), {
      status: 403,
      code: 'FORBIDDEN',
    }),
  );
  renderSuppliers(requestFn);

  expect(
    await screen.findByText(
      'Доступ заборонено. У вас немає прав для перегляду цієї сторінки.',
    ),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Повторити' })).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
});
