// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ApiError } from '../../src/api/client.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import AppRouter from '../../src/routing/AppRouter.jsx';
import ShiftClosePage from '../../src/pages/ShiftClosePage.jsx';
import { sessionResponse } from '../fixtures/discovery.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const productList = {
  totalCount: 3,
  attentionCount: 0,
  items: [
    {
      id: 1,
      name: 'Молоко пастеризоване 2,5%',
      category: 'DRINKS',
      unit: 'L',
      packageSize: 1,
      supplier: { id: 1, name: 'Постачальник' },
      currentStock: 20,
      dailyConsumption: 5,
      daysRemaining: 4,
      status: 'OK',
      batches: [],
      recentMovements: [],
    },
    {
      id: 2,
      name: 'Напій вівсяний',
      category: 'DRINKS',
      unit: 'L',
      packageSize: 1,
      supplier: { id: 1, name: 'Постачальник' },
      currentStock: 9,
      dailyConsumption: 3,
      daysRemaining: 3,
      status: 'OK',
      batches: [],
      recentMovements: [],
    },
    {
      id: 3,
      name: 'Кава в зернах',
      category: 'OTHER',
      unit: 'KG',
      packageSize: 1,
      supplier: { id: 1, name: 'Постачальник' },
      currentStock: 3,
      dailyConsumption: 1,
      daysRemaining: 3,
      status: 'OK',
      batches: [],
      recentMovements: [],
    },
  ],
};

function renderShift(requestFn, role = 'Employee') {
  return render(
    <MemoryRouter initialEntries={['/shift']}>
      <Routes>
        <Route
          path="/shift"
          element={
            <AuthContext.Provider
              value={{
                phase: 'authenticated',
                account: { username: 'iryna.shift', role },
                protectedRequest: requestFn,
              }}
            >
              <ShiftClosePage />
            </AuthContext.Provider>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

function populatedRequest() {
  return vi.fn(async () => globalThis.structuredClone(productList));
}

async function renderReady(role = 'Employee') {
  const requestFn = populatedRequest();
  const view = renderShift(requestFn, role);
  expect(
    await screen.findByLabelText('Молоко пастеризоване 2,5% — використано'),
  ).toBeTruthy();
  expect(requestFn.mock.calls[0][0]).toBe('/api/products');
  return { requestFn, view };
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

test('renders the shift closing draft for both roles from the unfiltered list', async () => {
  for (const role of ['Employee', 'Owner']) {
    cleanup();
    const { requestFn } = await renderReady(role);
    expect(
      screen.getByRole('heading', { name: 'Закриття зміни' }),
    ).toBeTruthy();
    expect(screen.getByText(/iryna\.shift/)).toBeTruthy();
    for (const product of productList.items) {
      expect(screen.getByText(product.name)).toBeTruthy();
      expect(
        screen.getByLabelText(`${product.name} — використано`),
      ).toBeTruthy();
      expect(screen.getByLabelText(`${product.name} — зіпсовано`)).toBeTruthy();
    }
    expect(screen.getByText(/л · є 20/)).toBeTruthy();
    expect(screen.getByText(/кг · є 3/)).toBeTruthy();
    expect(
      screen.getByText('Заповнено 0 з 3 · зіпсовано 0 позицій'),
    ).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    expect(requestFn).toHaveBeenCalledTimes(1);
  }
});

test('redirects a signed-out user from /shift to login', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => sessionResponse(undefined)),
  );
  render(
    <MemoryRouter initialEntries={['/shift']}>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </MemoryRouter>,
  );
  expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeTruthy();
});

test('keeps the heading visible with a distinct pending state and disabled save', async () => {
  const requestFn = vi.fn(() => new Promise(() => {}));
  renderShift(requestFn);
  expect(screen.getByRole('heading', { name: 'Закриття зміни' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Завантаження');
  expect(saveButton().disabled).toBe(true);
});

test('renders the empty product state without a retry control', async () => {
  const requestFn = vi.fn(async () => ({
    totalCount: 0,
    attentionCount: 0,
    items: [],
  }));
  renderShift(requestFn);
  expect(
    await screen.findByText('Немає доступних продуктів для закриття зміни.'),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Закриття зміни' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Повторити' })).toBeNull();
  expect(saveButton().disabled).toBe(true);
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
  renderShift(requestFn);
  expect(await screen.findByRole('button', { name: 'Повторити' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Закриття зміни' })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Не вдалося завантажити дані',
  );
  expect(saveButton().disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));
  expect(
    await screen.findByLabelText('Молоко пастеризоване 2,5% — використано'),
  ).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(2);
});

test('treats blank as absent, counts explicit zero as filled, and accepts comma decimals', async () => {
  await renderReady();
  const milkUsed = screen.getByLabelText(
    'Молоко пастеризоване 2,5% — використано',
  );
  const milkSpoiled = screen.getByLabelText(
    'Молоко пастеризоване 2,5% — зіпсовано',
  );
  expect(milkUsed.value).toBe('');
  expect(milkSpoiled.value).toBe('');
  expect(milkUsed.getAttribute('placeholder')).toBe('0');

  setField('Молоко пастеризоване 2,5% — використано', '1,5');
  setField('Молоко пастеризоване 2,5% — зіпсовано', '0,5');
  setField('Напій вівсяний — використано', '2');
  expect(
    screen.getByText('Заповнено 2 з 3 · зіпсовано 1 позицію'),
  ).toBeTruthy();
  expect(milkUsed.getAttribute('aria-invalid')).toBeNull();
  expect(saveButton().disabled).toBe(false);

  setField('Кава в зернах — зіпсовано', '0');
  expect(
    screen.getByText('Заповнено 3 з 3 · зіпсовано 1 позицію'),
  ).toBeTruthy();

  setField('Напій вівсяний — використано', '');
  expect(
    screen.getByText('Заповнено 2 з 3 · зіпсовано 1 позицію'),
  ).toBeTruthy();
});

test('requires a valid non-empty draft before saving and confirms the shift', async () => {
  const requestFn = vi.fn(async (...args) => {
    const [input] = args;
    const url = typeof input === 'string' ? input : input?.url;
    if (String(url).includes('/api/shift-close')) {
      return {
        closedAt: '2026-12-12T16:05:00Z',
        performedBy: 'iryna.shift',
        processedItemsCount: 1,
        spoiledItemsCount: 0,
      };
    }
    return globalThis.structuredClone(productList);
  });
  renderShift(requestFn);
  expect(
    await screen.findByLabelText('Молоко пастеризоване 2,5% — використано'),
  ).toBeTruthy();
  submitForm();
  expect(requestFn).toHaveBeenCalledTimes(1);

  setField('Молоко пастеризоване 2,5% — використано', '0');
  expect(saveButton().disabled).toBe(false);
  submitForm();
  expect(await screen.findByText(/Підтверджено:/)).toBeTruthy();
  await waitFor(() =>
    expect(
      requestFn.mock.calls.filter(([url]) =>
        String(url).includes('/api/shift-close'),
      ),
    ).toHaveLength(1),
  );
  expect(
    screen.getByLabelText('Молоко пастеризоване 2,5% — використано').value,
  ).toBe('');
});

test('links invalid populated fields to Ukrainian errors and blocks submit', async () => {
  const { requestFn } = await renderReady();
  for (const invalid of ['-1', 'abc', '1,2,3', '1e3', '1.2.3']) {
    setField('Молоко пастеризоване 2,5% — використано', invalid);
    const input = screen.getByLabelText(
      'Молоко пастеризоване 2,5% — використано',
    );
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy).textContent).toContain(
      'не менше нуля',
    );
    expect(saveButton().disabled).toBe(true);
    submitForm();
    expect(requestFn).toHaveBeenCalledTimes(1);
  }

  setField('Молоко пастеризоване 2,5% — використано', '');
  const cleared = screen.getByLabelText(
    'Молоко пастеризоване 2,5% — використано',
  );
  expect(cleared.getAttribute('aria-invalid')).toBeNull();
  expect(
    screen.getByText('Заповнено 0 з 3 · зіпсовано 0 позицій'),
  ).toBeTruthy();
});
