// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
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

function editRequestFn({ onUpdate, onRead } = {}) {
  const state = { updated: null, readCount: 0 };
  return vi.fn(async (url, options) => {
    if (options?.method === 'PUT') {
      const id = Number(url.split('/').pop());
      const body = JSON.parse(options.body);
      const result = await onUpdate();
      state.updated = { id, ...body, deliveryNote: body.deliveryNote ?? null };
      return result;
    }
    state.readCount += 1;
    if (state.readCount > 1 && onRead) {
      await onRead(state.readCount);
    }
    return {
      items: globalThis.structuredClone(
        suppliersFixture.map((supplier) =>
          state.updated && supplier.id === state.updated.id
            ? state.updated
            : supplier,
        ),
      ),
    };
  });
}

async function openEditForm(name) {
  expect(
    await screen.findByRole('button', { name: `Редагувати ${name}` }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: `Редагувати ${name}` }));
  return screen.getByRole('heading', { name: 'Редагувати постачальника' });
}

function fillEditForm({ name, phone, deliveryDays, deliveryNote } = {}) {
  fillCreationForm({ name, phone, deliveryDays, deliveryNote });
}

function putCalls(requestFn) {
  return requestFn.mock.calls.filter(
    ([, options]) => options?.method === 'PUT',
  );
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

test('shows an actions column with an edit button for every supplier', async () => {
  const requestFn = editRequestFn({
    onUpdate: async () => ({ ...suppliersFixture[0] }),
  });
  renderSuppliers(requestFn);

  expect(await screen.findByRole('columnheader', { name: 'Дії' })).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Редагувати Молочний Двір' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Редагувати Фруктовий Світ' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Редагувати Кава Плюс' }),
  ).toBeTruthy();
});

test('opens the edit form prefilled from the selected supplier row', async () => {
  const requestFn = editRequestFn({
    onUpdate: async () => ({ ...suppliersFixture[0] }),
  });
  renderSuppliers(requestFn);

  const heading = await openEditForm('Кава Плюс');

  expect(document.activeElement).toBe(heading);
  expect(screen.getByLabelText('Назва постачальника').value).toBe('Кава Плюс');
  expect(screen.getByLabelText('Телефон').value).toBe('+380443000003');
  expect(screen.getByLabelText('Термін доставки (днів)').value).toBe('5');
  expect(screen.getByLabelText('Примітка (необов’язково)').value).toBe(
    'Щопʼятниці',
  );
  expect(document.getElementById('edit-supplier-name')).toBeTruthy();
  expect(document.getElementById('edit-supplier-phone')).toBeTruthy();
  expect(document.getElementById('edit-supplier-deliveryDays')).toBeTruthy();
  expect(document.getElementById('edit-supplier-deliveryNote')).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Додати постачальника' }),
  ).toBeNull();
});

test('opens the edit form with an empty note for a supplier without one', async () => {
  const requestFn = editRequestFn({
    onUpdate: async () => ({ ...suppliersFixture[1] }),
  });
  renderSuppliers(requestFn);

  await openEditForm('Молочний Двір');

  expect(screen.getByLabelText('Назва постачальника').value).toBe(
    'Молочний Двір',
  );
  expect(screen.getByLabelText('Примітка (необов’язково)').value).toBe('');
});

test('updates a supplier, reloads the catalog and confirms the result', async () => {
  const updatedSupplier = {
    id: 3,
    name: 'Кава Плюс Оновлено',
    phone: '+380449999999',
    deliveryDays: 4,
    deliveryNote: null,
  };
  const requestFn = editRequestFn({
    onUpdate: async () => updatedSupplier,
  });
  renderSuppliers(requestFn);
  await openEditForm('Кава Плюс');
  fillEditForm({
    name: ' Кава Плюс Оновлено ',
    phone: ' +380449999999 ',
    deliveryDays: 4,
    deliveryNote: '',
  });

  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

  expect(await screen.findByText('Постачальника оновлено.')).toBeTruthy();
  expect(await screen.findByText('Кава Плюс Оновлено')).toBeTruthy();
  expect(screen.queryByText('Щопʼятниці')).toBeNull();
  expect(screen.getByText('+380449999999 · 4 дні')).toBeTruthy();
  expect(
    screen.queryByRole('heading', { name: 'Редагувати постачальника' }),
  ).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Постачальники' }),
  );

  const puts = putCalls(requestFn);
  expect(puts).toHaveLength(1);
  expect(puts[0][0]).toBe('/api/suppliers/3');
  const body = JSON.parse(puts[0][1].body);
  expect(body).toEqual({
    name: 'Кава Плюс Оновлено',
    phone: '+380449999999',
    deliveryDays: 4,
  });
  expect(Object.hasOwn(body, 'deliveryNote')).toBe(false);
});

test('keeps the edit draft after a 422 and allows correcting the flagged field', async () => {
  let attempt = 0;
  const requestFn = editRequestFn({
    onUpdate: async () => {
      attempt += 1;
      if (attempt === 1) {
        throw Object.assign(new Error('validation'), {
          status: 422,
          code: 'VALIDATION_FAILED',
          fieldErrors: { phone: 'Введіть телефон до 40 символів.' },
          message: 'Перевірте дані постачальника.',
        });
      }
      return {
        id: 1,
        name: 'Молочний Двір',
        phone: '+380442010002',
        deliveryDays: 1,
        deliveryNote: null,
      };
    },
  });
  renderSuppliers(requestFn);
  await openEditForm('Молочний Двір');

  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

  expect(
    await screen.findByText('Введіть телефон до 40 символів.'),
  ).toBeTruthy();
  expect(await screen.findByText(/повторіть збереження/)).toBeTruthy();
  expect(screen.getByLabelText('Телефон').value).toBe('+380442010001');
  expect(screen.getByRole('button', { name: 'Зберегти зміни' })).toBeTruthy();

  fillEditForm({ phone: '+380442010002' });
  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

  expect(await screen.findByText('Постачальника оновлено.')).toBeTruthy();
});

test('blocks resubmission after a stale edit 404 and offers a catalog review', async () => {
  const requestFn = editRequestFn({
    onUpdate: async () => {
      throw Object.assign(new Error('not found'), { status: 404 });
    },
  });
  renderSuppliers(requestFn);
  await openEditForm('Фруктовий Світ');
  fillEditForm({ name: 'Застаріла назва' });

  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

  expect(
    await screen.findByText(/міг застаріти або більше недоступний/),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Перевірити каталог' }),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Зберегти зміни' })).toBeNull();
  expect(putCalls(requestFn)).toHaveLength(1);
});

test('treats a failed update dispatch as uncertain and blocks resubmission', async () => {
  const requestFn = editRequestFn({
    onUpdate: async () => {
      throw Object.assign(new Error('server error'), { status: 500 });
    },
  });
  renderSuppliers(requestFn);
  await openEditForm('Кава Плюс');

  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

  expect(
    await screen.findByText(
      'Постачальник міг бути оновлений. Перевірте каталог перед новою спробою.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Перевірити каталог' }),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Зберегти зміни' })).toBeNull();
  expect(putCalls(requestFn)).toHaveLength(1);
});

test('confirmed update with a failed refresh offers read retry only', async () => {
  const updatedSupplier = {
    id: 2,
    name: 'Фруктовий Світ Оновлено',
    phone: '+380442000099',
    deliveryDays: 3,
    deliveryNote: 'Нова примітка',
  };
  let refreshAttempt = 0;
  const requestFn = editRequestFn({
    onUpdate: async () => updatedSupplier,
    onRead: async () => {
      refreshAttempt += 1;
      if (refreshAttempt === 1) {
        throw Object.assign(new Error('boom'), { status: 500 });
      }
    },
  });
  renderSuppliers(requestFn);
  await openEditForm('Фруктовий Світ');
  fillEditForm({
    name: 'Фруктовий Світ Оновлено',
    phone: '+380442000099',
    deliveryDays: 3,
    deliveryNote: 'Нова примітка',
  });

  fireEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

  expect(
    await screen.findByText('Не вдалося завантажити дані. Спробуйте ще раз.'),
  ).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Не вдалося завантажити дані',
  );
  expect(putCalls(requestFn)).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: 'Повторити' }));

  expect(await screen.findByText('Фруктовий Світ Оновлено')).toBeTruthy();
  expect(putCalls(requestFn)).toHaveLength(1);
});

test('cancels editing without sending a request and returns focus to the add button', async () => {
  const requestFn = editRequestFn({
    onUpdate: async () => ({ ...suppliersFixture[0] }),
  });
  renderSuppliers(requestFn);
  await openEditForm('Кава Плюс');
  fillEditForm({ name: 'Не зберігати' });

  fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }));

  expect(
    screen.queryByRole('heading', { name: 'Редагувати постачальника' }),
  ).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Додати постачальника' }),
  );
  expect(putCalls(requestFn)).toHaveLength(0);
});

function archiveRequestFn({ onDelete } = {}) {
  let items = globalThis.structuredClone(suppliersFixture);
  const requestFn = vi.fn(async (url, options) => {
    if (options?.method === 'DELETE') {
      if (onDelete) return onDelete(url, options);
      items = items.filter(
        (supplier) => url !== `/api/suppliers/${supplier.id}`,
      );
      return null;
    }
    return { items: globalThis.structuredClone(items) };
  });
  return requestFn;
}

const deleteCalls = (requestFn) =>
  requestFn.mock.calls.filter((call) => call[1]?.method === 'DELETE');

async function openArchive(requestFn, name) {
  renderSuppliers(requestFn);
  await screen.findByRole('heading', { name: 'Постачальники' });
  const trigger = await screen.findByRole('button', {
    name: `Архівувати ${name}`,
  });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('alertdialog', {
    name: 'Архівувати постачальника?',
  });
  return { trigger, dialog };
}

test('shows a named archive button for every supplier', async () => {
  const requestFn = archiveRequestFn();
  renderSuppliers(requestFn);
  for (const supplier of suppliersFixture) {
    expect(
      await screen.findByRole('button', {
        name: `Архівувати ${supplier.name}`,
      }),
    ).toBeTruthy();
  }
});

test('opens a named confirmation focused on cancel', async () => {
  const requestFn = archiveRequestFn();
  const { dialog } = await openArchive(requestFn, 'Кава Плюс');
  expect(
    within(dialog).getByText('Постачальника «Кава Плюс» буде архівовано.'),
  ).toBeTruthy();
  expect(document.activeElement).toBe(
    within(dialog).getByRole('button', { name: 'Скасувати' }),
  );
});

test('cancel closes the dialog without a request and restores focus to the opener', async () => {
  const requestFn = archiveRequestFn();
  const { trigger, dialog } = await openArchive(requestFn, 'Кава Плюс');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(deleteCalls(requestFn)).toHaveLength(0);
  expect(
    screen.getByRole('button', { name: 'Архівувати Кава Плюс' }),
  ).toBeTruthy();
  expect(document.activeElement).toBe(trigger);
});

test('escape cancels the archive dialog without a request', async () => {
  const requestFn = archiveRequestFn();
  const { trigger, dialog } = await openArchive(requestFn, 'Кава Плюс');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(deleteCalls(requestFn)).toHaveLength(0);
  expect(document.activeElement).toBe(trigger);
});

test('confirms archive with one bodyless DELETE and focuses the heading', async () => {
  const requestFn = archiveRequestFn();
  const { dialog } = await openArchive(requestFn, 'Кава Плюс');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Архівувати' }));
  expect(await screen.findByText('Постачальника архівовано.')).toBeTruthy();
  expect(deleteCalls(requestFn)).toHaveLength(1);
  const [url, options] = deleteCalls(requestFn)[0];
  expect(url).toBe('/api/suppliers/3');
  expect(options.method).toBe('DELETE');
  expect(options.body).toBeUndefined();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Архівувати Кава Плюс' }),
  ).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Постачальники' }),
  );
});

test('explains a 409 active-product refusal and keeps data unchanged', async () => {
  const requestFn = archiveRequestFn({
    onDelete: async () => {
      throw Object.assign(new Error('conflict'), {
        status: 409,
        code: 'SUPPLIER_HAS_ACTIVE_PRODUCTS',
      });
    },
  });
  const { trigger, dialog } = await openArchive(requestFn, 'Кава Плюс');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Архівувати' }));
  expect(
    await within(dialog).findByText(
      'Активні продукти досі використовують цього постачальника, тому його не можна архівувати. Дані постачальника та продуктів не змінено.',
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Постачальника архівовано.')).toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(
    screen.getByRole('button', { name: 'Архівувати Кава Плюс' }),
  ).toBeTruthy();
  expect(document.activeElement).toBe(trigger);
  expect(deleteCalls(requestFn)).toHaveLength(1);
});

test('explains a 404 and keeps the dialog available', async () => {
  const requestFn = archiveRequestFn({
    onDelete: async () => {
      throw Object.assign(new Error('missing'), { status: 404 });
    },
  });
  const { dialog } = await openArchive(requestFn, 'Кава Плюс');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Архівувати' }));
  expect(
    await within(dialog).findByText(
      'Постачальника вже архівовано або не знайдено. Перевірте каталог.',
    ),
  ).toBeTruthy();
  expect(
    within(dialog).queryByRole('button', { name: 'Перевірити каталог' }),
  ).toBeNull();
});

test('explains a 403 refusal without closing the dialog', async () => {
  const requestFn = archiveRequestFn({
    onDelete: async () => {
      throw Object.assign(new Error('forbidden'), {
        status: 403,
        code: 'CSRF_REJECTED',
      });
    },
  });
  const { dialog } = await openArchive(requestFn, 'Кава Плюс');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Архівувати' }));
  expect(
    await within(dialog).findByText(
      'Доступ заборонено або не вдалося підтвердити запит.',
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Постачальника архівовано.')).toBeNull();
});

test('warns on an uncertain archive outcome and blocks resubmission until catalog review', async () => {
  const requestFn = archiveRequestFn({
    onDelete: async () => {
      throw Object.assign(new Error('boom'), { status: 500 });
    },
  });
  const { dialog } = await openArchive(requestFn, 'Кава Плюс');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Архівувати' }));
  expect(
    await within(dialog).findByText(
      'Постачальник міг бути архівований. Перевірте каталог перед новою спробою.',
    ),
  ).toBeTruthy();
  expect(
    within(dialog).queryByRole('button', { name: 'Скасувати' }),
  ).toBeNull();
  expect(
    within(dialog).queryByRole('button', { name: 'Архівувати' }),
  ).toBeNull();
  const readsBefore = requestFn.mock.calls.filter(
    (call) => call[1]?.method !== 'DELETE',
  ).length;
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Перевірити каталог' }),
  );
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(
    requestFn.mock.calls.filter((call) => call[1]?.method !== 'DELETE').length,
  ).toBeGreaterThan(readsBefore);
  expect(deleteCalls(requestFn)).toHaveLength(1);
  expect(document.activeElement).toBe(
    screen.getByRole('heading', { name: 'Постачальники' }),
  );
});

test('locks the dialog while an archive request is pending', async () => {
  const submission = deferred();
  const requestFn = archiveRequestFn({
    onDelete: () => submission.promise,
  });
  const { dialog } = await openArchive(requestFn, 'Кава Плюс');
  const confirm = within(dialog).getByRole('button', { name: 'Архівувати' });
  fireEvent.click(confirm);
  await waitFor(() => expect(confirm.disabled).toBe(true));
  fireEvent.click(confirm);
  expect(deleteCalls(requestFn)).toHaveLength(1);
  submission.resolve(null);
  expect(await screen.findByText('Постачальника архівовано.')).toBeTruthy();
  expect(deleteCalls(requestFn)).toHaveLength(1);
});
