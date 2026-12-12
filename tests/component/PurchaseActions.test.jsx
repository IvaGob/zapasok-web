// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { ApiError } from '../../src/api/client.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import PurchasePage from '../../src/pages/PurchasePage.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete globalThis.navigator.clipboard;
});

const ownerAccount = { username: 'owner.fixture', role: 'Owner' };
const employeeAccount = { username: 'employee.fixture', role: 'Employee' };

const supplierOneMessage =
  'Доброго дня! Просимо привезти:\n- Молоко пастеризоване: 2,5 кг\n- Вершки питні: 0,5 л';
const supplierTwoMessage =
  'Доброго дня! Просимо привезти:\n- Олія соняшникова: 24 л\n\nТерміново: яйця курячі — 500 шт';

const purchasePlan = {
  generatedAt: '2026-12-11T08:30:00+02:00',
  suppliersCount: 2,
  itemsCount: 4,
  suppliers: [
    {
      supplierId: 7,
      supplierName: 'ТДВ «Молокопродукт»',
      phone: '+380 67 123 45 67',
      deliveryDays: 1,
      formattedMessage: supplierOneMessage,
      items: [
        {
          productId: 42,
          productName: 'Молоко пастеризоване',
          quantity: 2.5,
          unit: 'KG',
          urgent: true,
        },
        {
          productId: 43,
          productName: 'Вершки питні',
          quantity: 0.5,
          unit: 'L',
          urgent: false,
        },
      ],
    },
    {
      supplierId: 11,
      supplierName: 'ТОВ «Продпостач»',
      phone: '+380 50 765 43 21',
      deliveryDays: 3,
      formattedMessage: supplierTwoMessage,
      items: [
        {
          productId: 44,
          productName: 'Олія соняшникова',
          quantity: 24,
          unit: 'L',
          urgent: false,
        },
        {
          productId: 45,
          productName: 'Яйця курячі',
          quantity: 500,
          unit: 'PCS',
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

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

function csvBytes() {
  const text =
    'Постачальник,Телефон,Днів доставки,Продукт,Кількість,Одиниця,Терміново\n' +
    'ТДВ «Молокопродукт»,+380671234567,1,Молоко пастеризоване,2.5,кг,Так';
  return new globalThis.TextEncoder().encode(text);
}

beforeEach(() => {
  vi.spyOn(globalThis.URL, 'createObjectURL').mockReturnValue('blob:test-url');
  vi.spyOn(globalThis.URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(globalThis.HTMLAnchorElement.prototype, 'click').mockImplementation(
    () => {},
  );
});

function okRequestFn() {
  return vi.fn(async (url, options, handlers) => {
    if (url === '/api/purchase/csv') {
      return handlers.decodeSuccess(csvBytes(), {
        status: 200,
        mediaType: 'text/csv',
        headers: new globalThis.Headers({
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="purchase.csv"',
          'Cache-Control': 'no-store',
        }),
      });
    }
    return globalThis.structuredClone(purchasePlan);
  });
}

async function renderReady(requestFn) {
  const view = render(pageElement(requestFn));
  await screen.findByText('Молоко пастеризоване');
  return view;
}

test('per-card copy copies only that supplier exact message and confirms after resolution', async () => {
  const requestFn = okRequestFn();
  const pending = deferred();
  const writeText = vi.fn(() => pending.promise);
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  await renderReady(requestFn);

  fireEvent.click(
    screen.getByRole('button', {
      name: 'Скопіювати текст для постачальника ТОВ «Продпостач»',
    }),
  );

  expect(writeText).toHaveBeenCalledTimes(1);
  expect(writeText).toHaveBeenCalledWith(supplierTwoMessage);
  expect(screen.queryByText('Текст скопійовано.')).toBeNull();

  await act(async () => {
    pending.resolve();
  });

  expect(await screen.findByText('Текст скопійовано.')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('preview starts with first supplier, follows selection, and copies matching read-only text', async () => {
  const requestFn = okRequestFn();
  const writeText = vi.fn(async () => {});
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  await renderReady(requestFn);

  const select = screen.getByLabelText('Постачальник');
  const preview = screen.getByLabelText(
    'Попередній перегляд тексту для постачальника',
  );
  expect(select.value).toBe('7');
  expect(preview.value).toBe(supplierOneMessage);
  expect(preview.readOnly).toBe(true);

  fireEvent.change(select, { target: { value: '11' } });
  expect(preview.value).toBe(supplierTwoMessage);
  expect(screen.getByText('Олія соняшникова')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Скопіювати текст' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  expect(writeText).toHaveBeenCalledWith(supplierTwoMessage);

  fireEvent.change(select, { target: { value: '7' } });
  fireEvent.click(screen.getByRole('button', { name: 'Скопіювати текст' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
  expect(writeText).toHaveBeenLastCalledWith(supplierOneMessage);
});

test('copy-all copies labelled messages in plan order separated by blank lines', async () => {
  const requestFn = okRequestFn();
  const writeText = vi.fn(async () => {});
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  await renderReady(requestFn);

  fireEvent.click(screen.getByRole('button', { name: 'Скопіювати все' }));

  const expected =
    'ТДВ «Молокопродукт»\n' +
    supplierOneMessage +
    '\n\nТОВ «Продпостач»\n' +
    supplierTwoMessage;
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  expect(writeText).toHaveBeenCalledWith(expected);
  expect(await screen.findByText('Текст скопійовано.')).toBeTruthy();
});

test('failed copy shows alert, keeps list usable, and can be retried', async () => {
  const requestFn = okRequestFn();
  const writeText = vi
    .fn()
    .mockRejectedValueOnce(new Error('denied'))
    .mockResolvedValue(undefined);
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  await renderReady(requestFn);

  fireEvent.click(screen.getByRole('button', { name: 'Скопіювати все' }));
  expect(
    await screen.findByText('Не вдалося скопіювати текст. Спробуйте ще раз.'),
  ).toBeTruthy();
  expect(screen.queryByText('Текст скопійовано.')).toBeNull();
  expect(screen.getByText('Молоко пастеризоване')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Скопіювати все' }));
  expect(await screen.findByText('Текст скопійовано.')).toBeTruthy();
  expect(writeText).toHaveBeenCalledTimes(2);
});

test('missing clipboard API is a retryable copy failure', async () => {
  const requestFn = okRequestFn();
  await renderReady(requestFn);

  fireEvent.click(screen.getByRole('button', { name: 'Скопіювати все' }));

  expect(
    await screen.findByText('Не вдалося скопіювати текст. Спробуйте ще раз.'),
  ).toBeTruthy();
});

test('pending copy disables repeat actions until resolution', async () => {
  const requestFn = okRequestFn();
  const pending = deferred();
  const writeText = vi.fn(() => pending.promise);
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  await renderReady(requestFn);

  const copyAll = screen.getByRole('button', { name: 'Скопіювати все' });
  fireEvent.click(copyAll);
  expect(copyAll.disabled).toBe(true);
  expect(
    screen.getByRole('button', {
      name: 'Скопіювати текст для постачальника ТДВ «Молокопродукт»',
    }).disabled,
  ).toBe(true);
  expect(
    screen.getByRole('button', { name: 'Скопіювати текст' }).disabled,
  ).toBe(true);

  fireEvent.click(copyAll);
  expect(writeText).toHaveBeenCalledTimes(1);

  await act(async () => {
    pending.resolve();
  });
  expect(await screen.findByText('Текст скопійовано.')).toBeTruthy();
  expect(copyAll.disabled).toBe(false);
});

test('valid CSV download uses safe date filename, clicks anchor and revokes URL', async () => {
  const requestFn = okRequestFn();
  await renderReady(requestFn);

  fireEvent.click(screen.getAllByRole('button', { name: 'CSV' })[0]);

  await waitFor(() =>
    expect(globalThis.URL.createObjectURL).toHaveBeenCalledTimes(1),
  );
  const blob = globalThis.URL.createObjectURL.mock.calls[0][0];
  expect(blob.type).toBe('text/csv');
  expect(await blob.text()).toContain('ТДВ «Молокопродукт»');
  const anchor = globalThis.HTMLAnchorElement.prototype.click.mock.instances[0];
  expect(anchor.download).toBe('purchase-2026-12-11.csv');
  expect(anchor.href).toContain('blob:test-url');
  expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-url');
  expect(
    requestFn.mock.calls.filter(([url]) => url === '/api/purchase/csv'),
  ).toHaveLength(1);
});

test('invalid CSV bytes never create a download and show retryable alert', async () => {
  const requestFn = vi.fn(async (url, options, handlers) => {
    if (url === '/api/purchase/csv') {
      return handlers.decodeSuccess(new Uint8Array([0xff, 0xfe, 0x00]), {
        status: 200,
        mediaType: 'text/csv',
        headers: new globalThis.Headers({
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="purchase.csv"',
          'Cache-Control': 'no-store',
        }),
      });
    }
    return globalThis.structuredClone(purchasePlan);
  });
  await renderReady(requestFn);

  fireEvent.click(screen.getAllByRole('button', { name: 'CSV' })[0]);

  expect(
    await screen.findByText('Не вдалося завантажити CSV. Спробуйте ще раз.'),
  ).toBeTruthy();
  expect(globalThis.URL.createObjectURL).not.toHaveBeenCalled();
  expect(screen.getByText('Молоко пастеризоване')).toBeTruthy();
});

test('denied CSV export is retryable and never downloads', async () => {
  let csvAttempts = 0;
  const requestFn = vi.fn(async (url) => {
    if (url === '/api/purchase/csv') {
      csvAttempts += 1;
      if (csvAttempts === 1) {
        throw new ApiError('http', 'Forbidden', {
          status: 403,
          code: 'FORBIDDEN',
        });
      }
      return csvBytes();
    }
    return globalThis.structuredClone(purchasePlan);
  });
  await renderReady(requestFn);

  fireEvent.click(screen.getAllByRole('button', { name: 'CSV' })[0]);
  expect(
    await screen.findByText('Не вдалося завантажити CSV. Спробуйте ще раз.'),
  ).toBeTruthy();
  expect(globalThis.URL.createObjectURL).not.toHaveBeenCalled();

  fireEvent.click(screen.getAllByRole('button', { name: 'CSV' })[0]);
  await waitFor(() =>
    expect(globalThis.URL.createObjectURL).toHaveBeenCalledTimes(1),
  );
  expect(csvAttempts).toBe(2);
});

test('CSV is not requested when current session is no longer Owner', async () => {
  const requestFn = okRequestFn();
  const view = await renderReady(requestFn);

  // Same mounted page, now with an Employee session: the page reloads but
  // the recheck before download must block the CSV request.
  view.rerender(pageElement(requestFn, employeeAccount));
  await screen.findByText('Молоко пастеризоване');
  requestFn.mockClear();

  const [csvButton] = screen.getAllByRole('button', { name: 'CSV' });

  fireEvent.click(csvButton);
  await act(async () => {});
  expect(
    requestFn.mock.calls.filter(([url]) => url === '/api/purchase/csv'),
  ).toHaveLength(0);
  expect(globalThis.URL.createObjectURL).not.toHaveBeenCalled();
});

test('pending CSV is aborted and stale on identity change without download or feedback', async () => {
  const pending = deferred();
  let csvSignal = null;
  const requestFn = vi.fn((url, options) => {
    if (url === '/api/purchase/csv') {
      csvSignal = options?.signal;
      return pending.promise;
    }
    return Promise.resolve(globalThis.structuredClone(purchasePlan));
  });
  const view = await renderReady(requestFn);

  fireEvent.click(screen.getAllByRole('button', { name: 'CSV' })[0]);
  expect(csvSignal).toBeTruthy();
  expect(csvSignal.aborted).toBe(false);

  view.rerender(pageElement(requestFn, employeeAccount));

  await waitFor(() => expect(csvSignal.aborted).toBe(true));
  await act(async () => {
    pending.resolve(csvBytes());
  });
  expect(globalThis.URL.createObjectURL).not.toHaveBeenCalled();
  expect(
    screen.queryByText('Не вдалося завантажити CSV. Спробуйте ще раз.'),
  ).toBeNull();
});

test('late clipboard resolution after access loss shows no success feedback', async () => {
  const pending = deferred();
  const writeText = vi.fn(() => pending.promise);
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  const requestFn = okRequestFn();
  const view = await renderReady(requestFn);

  fireEvent.click(screen.getByRole('button', { name: 'Скопіювати все' }));
  expect(writeText).toHaveBeenCalledTimes(1);

  view.rerender(pageElement(requestFn, employeeAccount));
  await act(async () => {
    pending.resolve();
  });

  await waitFor(() =>
    expect(screen.queryByText('Текст скопійовано.')).toBeNull(),
  );
});

test('repeated CSV clicks while pending issue one request', async () => {
  const pending = deferred();
  let csvCalls = 0;
  const requestFn = vi.fn((url) => {
    if (url === '/api/purchase/csv') {
      csvCalls += 1;
      return pending.promise;
    }
    return Promise.resolve(globalThis.structuredClone(purchasePlan));
  });
  await renderReady(requestFn);

  const [csvButton] = screen.getAllByRole('button', { name: 'CSV' });
  fireEvent.click(csvButton);
  expect(csvButton.disabled).toBe(true);
  fireEvent.click(csvButton);
  expect(csvCalls).toBe(1);

  await act(async () => {
    pending.resolve(csvBytes());
  });
  await waitFor(() =>
    expect(globalThis.URL.createObjectURL).toHaveBeenCalledTimes(1),
  );
});

test('print invokes window.print and keeps every displayed group in the DOM', async () => {
  const requestFn = okRequestFn();
  const printSpy = vi.spyOn(globalThis, 'print').mockImplementation(() => {});
  await renderReady(requestFn);

  fireEvent.click(screen.getByRole('button', { name: 'Друк' }));
  expect(printSpy).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Молоко пастеризоване')).toBeTruthy();
  expect(screen.getByText('Яйця курячі')).toBeTruthy();
});

test('print CSS hides controls and navigation while keeping groups', () => {
  const css = readFileSync('src/pages/PurchasePage.module.css', 'utf8');
  const layoutCss = readFileSync('src/layouts/AppLayout.module.css', 'utf8');
  const appLayoutJsx = readFileSync('src/layouts/AppLayout.jsx', 'utf8');
  const printBlock = css.slice(css.indexOf('@media print'));
  expect(printBlock).toContain('.copyIconButton');
  expect(printBlock).toContain('.previewCard');
  expect(printBlock).toContain('.mobileActions');
  expect(printBlock).toContain('.headerActions');
  expect(printBlock).toContain('Бічна панель');
  expect(printBlock).toContain('Нижня навігація');
  expect(printBlock).toContain('display: block');
  // The AppLayout grid track is a hashed CSS Module class, so a plain
  // `:global(.layout)` selector can never reset it in print.
  expect(printBlock).not.toContain(':global(.layout)');
  expect(appLayoutJsx).toContain('<main className={styles.main}>');
  expect(layoutCss).toContain('grid-template: minmax(0, 1fr) / 248px');
  expect(layoutCss).toContain('block-size: 100dvh');
  expect(layoutCss).toContain('overflow: auto');
  const printRules = [...printBlock.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
    ([, selector, declarations]) => ({
      selector: selector.trim(),
      declarations,
    }),
  );
  const findRule = (predicate) =>
    printRules.find((rule) => predicate(rule.selector));
  const gridAncestorRule = findRule(
    (selector) =>
      selector.includes('#root > div') && selector.includes('main > .page'),
  );
  expect(gridAncestorRule).toBeTruthy();
  expect(gridAncestorRule.declarations).toContain(
    'grid-template: none !important',
  );
  expect(gridAncestorRule.declarations).toContain('display: block !important');
  expect(gridAncestorRule.declarations).toContain(
    'block-size: auto !important',
  );
  expect(gridAncestorRule.declarations).toContain(
    'overflow: visible !important',
  );
  const mainRule = findRule((selector) =>
    selector.includes(':global(main):has(> .page)'),
  );
  expect(mainRule).toBeTruthy();
  expect(mainRule.declarations).toContain('overflow: visible !important');
  expect(mainRule.declarations).toContain('block-size: auto !important');
  const rootRule = findRule((selector) => selector.includes(':global(#root)'));
  expect(rootRule).toBeTruthy();
  expect(rootRule.declarations).toContain('height: auto !important');
  expect(rootRule.declarations).toContain('overflow: visible !important');
});

test('loading and empty plans render no copy, CSV or print actions', async () => {
  const pending = deferred();
  const requestFn = vi.fn(() => pending.promise);
  const view = render(pageElement(requestFn));
  expect(await screen.findByText('Завантаження…')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Скопіювати все' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'CSV' })).toBeNull();
  view.unmount();

  cleanup();
  const emptyRequest = vi.fn(async () =>
    globalThis.structuredClone(emptyPurchasePlan),
  );
  render(pageElement(emptyRequest));
  expect(await screen.findByText('Закупівлі не потрібні')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Скопіювати все' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'CSV' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Друк' })).toBeNull();
});
