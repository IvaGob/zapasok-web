// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ApiError } from '../../src/api/client.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import AppRouter from '../../src/routing/AppRouter.jsx';
import ReceivePage from '../../src/pages/ReceivePage.jsx';
import { sessionResponse } from '../fixtures/discovery.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const productList = {
  totalCount: 2,
  attentionCount: 0,
  items: [
    {
      id: 7,
      name: 'Кавове зерно',
      unit: 'KG',
      defaultShelfLifeDays: 180,
    },
    {
      id: 8,
      name: 'Молоко пастеризоване 2,5%',
      unit: 'L',
      defaultShelfLifeDays: null,
    },
  ],
};

function renderReceive(requestFn, role = 'Owner') {
  return render(
    <MemoryRouter initialEntries={['/receive']}>
      <Routes>
        <Route
          path="/receive"
          element={
            <AuthContext.Provider
              value={{
                phase: 'authenticated',
                account: { username: 'receive.fixture', role },
                protectedRequest: requestFn,
              }}
            >
              <ReceivePage />
            </AuthContext.Provider>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

function populatedRequest() {
  return vi.fn(async (url, options) => {
    const target = String(url);
    if (target.endsWith('/api/receipts')) {
      const body = JSON.parse(options?.body ?? '{}');
      return {
        batchId: 1,
        movementId: 1,
        productId: body.productId,
        newStock: 13,
        daysRemaining: 9,
        status: 'OK',
      };
    }
    if (target.endsWith('/api/products')) {
      return globalThis.structuredClone(productList);
    }
    return globalThis.structuredClone(productList);
  });
}

async function renderReady(role = 'Owner') {
  const requestFn = populatedRequest();
  const view = renderReceive(requestFn, role);
  expect(
    await screen.findByRole('option', { name: 'Кавове зерно' }),
  ).toBeTruthy();
  expect(requestFn.mock.calls[0][0]).toBe('/api/products');
  return { requestFn, view };
}

function selectCoffee() {
  fireEvent.change(screen.getByLabelText('Продукт'), {
    target: { value: '7' },
  });
}

function submitForm() {
  fireEvent.submit(
    screen
      .getByRole('button', { name: 'Зберегти надходження' })
      .closest('form'),
  );
}

test('renders the receiving form for both roles from the unfiltered list', async () => {
  for (const role of ['Employee', 'Owner']) {
    cleanup();
    const { requestFn } = await renderReady(role);
    expect(screen.getByRole('heading', { name: 'Надходження' })).toBeTruthy();
    expect(screen.getByText('Прийом товару від постачальника')).toBeTruthy();
    expect(screen.getByLabelText('Продукт')).toBeTruthy();
    expect(screen.getByLabelText('Кількість')).toBeTruthy();
    expect(screen.getByLabelText('Дата надходження')).toBeTruthy();
    expect(screen.getByLabelText('Придатне до')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: /Назад/ }).getAttribute('href'),
    ).toBe('/stock');
    expect(requestFn).toHaveBeenCalledTimes(1);
  }
});

test('redirects a signed-out user from /receive to login', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => sessionResponse(undefined)),
  );
  render(
    <MemoryRouter initialEntries={['/receive']}>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </MemoryRouter>,
  );
  expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeTruthy();
});

test('keeps the heading visible with a distinct pending state', async () => {
  const requestFn = vi.fn(() => new Promise(() => {}));
  renderReceive(requestFn);
  expect(screen.getByRole('heading', { name: 'Надходження' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Завантаження');
});

test('renders the empty product state without a retry control', async () => {
  const requestFn = vi.fn(async () => ({
    totalCount: 0,
    attentionCount: 0,
    items: [],
  }));
  renderReceive(requestFn);
  expect(
    await screen.findByText('Немає доступних продуктів для надходження.'),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Надходження' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Повторити' })).toBeNull();
});

test('retries after a failed load and renders the recovered list', async () => {
  const requestFn = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError('http', 'Service unavailable', {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      }),
    )
    .mockResolvedValueOnce(globalThis.structuredClone(productList));
  renderReceive(requestFn);
  expect(await screen.findByRole('button', { name: 'Повторити' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Надходження' })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Не вдалося завантажити дані',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));
  expect(
    await screen.findByRole('option', { name: 'Кавове зерно' }),
  ).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(2);
});

test('shows the fixed unit label for the selected product', async () => {
  await renderReady();
  selectCoffee();
  expect(screen.getByText('кг')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Продукт'), {
    target: { value: '8' },
  });
  expect(screen.getByText('л')).toBeTruthy();
  expect(screen.queryByText('кг')).toBeNull();
});

test('accepts the minimum quantity and links below-minimum errors', async () => {
  await renderReady();
  selectCoffee();
  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-11-17' },
  });
  fireEvent.change(screen.getByLabelText('Кількість'), {
    target: { value: '0,001' },
  });
  submitForm();
  expect(await screen.findByText(/Підтверджено:/)).toBeTruthy();

  for (const invalid of ['0', '-1', '0,0005', 'abc', '']) {
    fireEvent.change(screen.getByLabelText('Кількість'), {
      target: { value: invalid },
    });
    submitForm();
    const quantity = screen.getByLabelText('Кількість');
    expect(quantity.getAttribute('aria-invalid')).toBe('true');
    expect(quantity.getAttribute('aria-describedby')).toBe(
      'receive-quantity-error',
    );
    expect(screen.getByText('Введіть кількість не менше 0,001.')).toBeTruthy();
  }
  const sentPaths = screen.queryByLabelText('Кількість');
  expect(sentPaths).toBeTruthy();
});

test('requires a product and a receipt date with linked errors', async () => {
  await renderReady();
  submitForm();
  const product = screen.getByLabelText('Продукт');
  expect(product.getAttribute('aria-invalid')).toBe('true');
  expect(product.getAttribute('aria-describedby')).toBe(
    'receive-product-error',
  );
  expect(screen.getByText('Оберіть продукт.')).toBeTruthy();
  const received = screen.getByLabelText('Дата надходження');
  expect(received.getAttribute('aria-invalid')).toBe('true');
  expect(received.getAttribute('aria-describedby')).toBe(
    'receive-received-date-error',
  );
  expect(screen.getByText('Введіть дату надходження.')).toBeTruthy();
});

test('rejects expiry earlier than receipt and accepts an equal date', async () => {
  await renderReady();
  selectCoffee();
  fireEvent.change(screen.getByLabelText('Кількість'), {
    target: { value: '2' },
  });
  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-11-17' },
  });
  fireEvent.change(screen.getByLabelText('Придатне до'), {
    target: { value: '2026-11-16' },
  });
  submitForm();
  const expiry = screen.getByLabelText('Придатне до');
  expect(expiry.getAttribute('aria-invalid')).toBe('true');
  expect(expiry.getAttribute('aria-describedby')).toContain(
    'receive-expiry-date-error',
  );
  expect(
    screen.getByText('Дата придатності не може бути раніше дати надходження.'),
  ).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Придатне до'), {
    target: { value: '2026-11-17' },
  });
  submitForm();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('leaves expiry blank without a default shelf life', async () => {
  await renderReady();
  fireEvent.change(screen.getByLabelText('Продукт'), {
    target: { value: '8' },
  });
  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-11-17' },
  });
  expect(screen.getByLabelText('Придатне до').value).toBe('');
  expect(screen.queryByText(/Підставлено автоматично/)).toBeNull();
});

test('suggests expiry from the receipt date and updates it automatically', async () => {
  await renderReady();
  selectCoffee();
  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-11-17' },
  });
  expect(screen.getByLabelText('Придатне до').value).toBe('2027-05-16');
  expect(
    screen.getByText(/Підставлено автоматично: \+180 днів\. Можна змінити\./),
  ).toBeTruthy();
  const expiry = screen.getByLabelText('Придатне до');
  expect(expiry.getAttribute('aria-describedby')).toBe(
    'receive-expiry-date-helper',
  );

  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-11-18' },
  });
  expect(screen.getByLabelText('Придатне до').value).toBe('2027-05-17');
});

test('respects manual edits and clearing across receipt-date changes', async () => {
  await renderReady();
  selectCoffee();
  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-11-17' },
  });
  expect(screen.getByLabelText('Придатне до').value).toBe('2027-05-16');

  fireEvent.change(screen.getByLabelText('Придатне до'), {
    target: { value: '2027-01-01' },
  });
  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-11-20' },
  });
  expect(screen.getByLabelText('Придатне до').value).toBe('2027-01-01');
  expect(screen.queryByText(/Підставлено автоматично/)).toBeNull();

  fireEvent.change(screen.getByLabelText('Придатне до'), {
    target: { value: '' },
  });
  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-11-25' },
  });
  expect(screen.getByLabelText('Придатне до').value).toBe('');
});

test('resets to automatic suggestion when the product changes', async () => {
  const requestFn = vi.fn(async () => ({
    totalCount: 2,
    attentionCount: 0,
    items: [
      { id: 7, name: 'Кавове зерно', unit: 'KG', defaultShelfLifeDays: 180 },
      { id: 9, name: 'Борошно пшеничне', unit: 'KG', defaultShelfLifeDays: 30 },
    ],
  }));
  renderReceive(requestFn);
  expect(
    await screen.findByRole('option', { name: 'Кавове зерно' }),
  ).toBeTruthy();
  selectCoffee();
  fireEvent.change(screen.getByLabelText('Дата надходження'), {
    target: { value: '2026-11-17' },
  });
  fireEvent.change(screen.getByLabelText('Придатне до'), {
    target: { value: '2027-01-01' },
  });
  expect(screen.getByLabelText('Придатне до').value).toBe('2027-01-01');

  fireEvent.change(screen.getByLabelText('Продукт'), {
    target: { value: '9' },
  });
  expect(screen.getByLabelText('Придатне до').value).toBe('2026-12-17');
  expect(
    screen.getByText(/Підставлено автоматично: \+30 днів\. Можна змінити\./),
  ).toBeTruthy();
});

test('sends nothing for an invalid draft', async () => {
  const { requestFn } = await renderReady();
  submitForm();
  expect(screen.getAllByRole('alert')).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(1);
  expect(requestFn.mock.calls[0][0]).toBe('/api/products');
  const paths = requestFn.mock.calls.map(([path]) => path);
  expect(paths.some((path) => String(path).includes('/api/receipts'))).toBe(
    false,
  );
});
