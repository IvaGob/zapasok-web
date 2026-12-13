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

const createdSupplier = {
  id: 4,
  name: 'Новий постачальник',
  phone: '+380440000000',
  deliveryDays: 3,
  deliveryNote: null,
};

function creationRequestFn({ onCreate } = {}) {
  const state = { created: null };
  return vi.fn(async (url, options) => {
    if (options?.method === 'POST') {
      const result = await onCreate();
      state.created = result;
      return result;
    }
    return {
      items: [
        globalThis.structuredClone(suppliersFixture[1]),
        ...(state.created ? [state.created] : []),
      ],
    };
  });
}

async function openCreationForm() {
  expect(
    await screen.findByRole('button', { name: 'Додати постачальника' }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Додати постачальника' }));
  return screen.getByRole('heading', { name: 'Новий постачальник' });
}

function fillCreationForm({ name, phone, deliveryDays, deliveryNote } = {}) {
  if (name !== undefined)
    fireEvent.change(screen.getByLabelText('Назва постачальника'), {
      target: { value: name },
    });
  if (phone !== undefined)
    fireEvent.change(screen.getByLabelText('Телефон'), {
      target: { value: phone },
    });
  if (deliveryDays !== undefined)
    fireEvent.change(screen.getByLabelText('Термін доставки (днів)'), {
      target: { value: String(deliveryDays) },
    });
  if (deliveryNote !== undefined)
    fireEvent.change(screen.getByLabelText('Примітка (необов’язково)'), {
      target: { value: deliveryNote },
    });
}

test('opens the creation form with focus on its heading', async () => {
  const requestFn = creationRequestFn({
    onCreate: async () => createdSupplier,
  });
  renderSuppliers(requestFn);

  const heading = await openCreationForm();

  expect(document.activeElement).toBe(heading);
  expect(screen.getByLabelText('Назва постачальника')).toBeTruthy();
  expect(screen.getByLabelText('Телефон')).toBeTruthy();
  expect(screen.getByLabelText('Термін доставки (днів)')).toBeTruthy();
  expect(screen.getByLabelText('Примітка (необов’язково)')).toBeTruthy();
});

test('cancels creation without sending a request and returns focus to the add button', async () => {
  const requestFn = creationRequestFn({
    onCreate: async () => createdSupplier,
  });
  renderSuppliers(requestFn);
  await openCreationForm();
  fillCreationForm({
    name: 'Скасовано',
    phone: '+380440000001',
    deliveryDays: 2,
  });

  fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }));

  expect(
    screen.queryByRole('heading', { name: 'Новий постачальник' }),
  ).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Додати постачальника' }),
  );
  expect(
    requestFn.mock.calls.filter(([, options]) => options?.method === 'POST'),
  ).toHaveLength(0);
});

test('creates a supplier, reloads the catalog and confirms the result', async () => {
  const requestFn = creationRequestFn({
    onCreate: async () => createdSupplier,
  });
  renderSuppliers(requestFn);
  await openCreationForm();
  fillCreationForm({
    name: ' Новий постачальник ',
    phone: ' +380440000000 ',
    deliveryDays: 3,
  });

  fireEvent.click(
    screen.getByRole('button', { name: 'Зберегти постачальника' }),
  );

  expect(await screen.findByText('Постачальника створено.')).toBeTruthy();
  expect(await screen.findByText('Новий постачальник')).toBeTruthy();
  expect(
    screen.queryByRole('heading', { name: 'Новий постачальник' }),
  ).toBeNull();
  const posts = requestFn.mock.calls.filter(
    ([, options]) => options?.method === 'POST',
  );
  expect(posts).toHaveLength(1);
  expect(JSON.parse(posts[0][1].body)).toEqual({
    name: 'Новий постачальник',
    phone: '+380440000000',
    deliveryDays: 3,
  });
});

test('keeps the draft after a 422 and allows correcting the flagged field', async () => {
  let attempt = 0;
  const requestFn = creationRequestFn({
    onCreate: async () => {
      attempt += 1;
      if (attempt === 1) {
        throw Object.assign(new Error('validation'), {
          status: 422,
          code: 'VALIDATION_FAILED',
          fieldErrors: { phone: 'Введіть телефон до 40 символів.' },
          message: 'Перевірте дані постачальника.',
        });
      }
      return createdSupplier;
    },
  });
  renderSuppliers(requestFn);
  await openCreationForm();
  fillCreationForm({
    name: 'Новий постачальник',
    phone: '+380440000000',
    deliveryDays: 3,
  });

  fireEvent.click(
    screen.getByRole('button', { name: 'Зберегти постачальника' }),
  );

  expect(
    await screen.findByText('Введіть телефон до 40 символів.'),
  ).toBeTruthy();
  expect(await screen.findByText(/повторіть збереження/)).toBeTruthy();
  expect(screen.getByLabelText('Телефон').value).toBe('+380440000000');

  fillCreationForm({ phone: '+380440000001' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Зберегти постачальника' }),
  );

  expect(await screen.findByText('Постачальника створено.')).toBeTruthy();
});

test('shows field errors for a blank submission without sending a request', async () => {
  const requestFn = creationRequestFn({
    onCreate: async () => createdSupplier,
  });
  renderSuppliers(requestFn);
  await openCreationForm();

  fireEvent.click(
    screen.getByRole('button', { name: 'Зберегти постачальника' }),
  );

  expect(
    await screen.findByText('Введіть назву до 120 символів.'),
  ).toBeTruthy();
  expect(
    await screen.findByText('Введіть телефон до 40 символів.'),
  ).toBeTruthy();
  expect(
    await screen.findByText('Введіть ціле число днів від 1.'),
  ).toBeTruthy();
  expect(
    requestFn.mock.calls.filter(([, options]) => options?.method === 'POST'),
  ).toHaveLength(0);
});

test('blocks duplicate submissions while creation is pending', async () => {
  const pending = deferred();
  const requestFn = creationRequestFn({ onCreate: () => pending.promise });
  renderSuppliers(requestFn);
  await openCreationForm();
  fillCreationForm({
    name: 'Новий постачальник',
    phone: '+380440000000',
    deliveryDays: 3,
  });
  const save = screen.getByRole('button', {
    name: 'Зберегти постачальника',
  });

  fireEvent.click(save);
  fireEvent.click(save);
  fireEvent.click(save);

  expect(
    requestFn.mock.calls.filter(([, options]) => options?.method === 'POST'),
  ).toHaveLength(1);

  pending.resolve(createdSupplier);
  expect(await screen.findByText('Постачальника створено.')).toBeTruthy();
});
