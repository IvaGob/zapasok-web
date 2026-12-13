// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { populatedToday } from '../../src/api/mocks/todayHandlers.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import TodayPage from '../../src/pages/TodayPage.jsx';
import RequireOwner from '../../src/routing/RequireOwner.jsx';

afterEach(cleanup);

function ownerPayload() {
  return globalThis.structuredClone(populatedToday);
}

function employeePayload() {
  const payload = globalThis.structuredClone(populatedToday);
  delete payload.purchaseBanner;
  for (const alert of payload.lowStock) {
    delete alert.recommendedOrderQuantity;
  }
  return payload;
}

function renderTodayAt(requestFn, role, { initialEntries = ['/'] } = {}) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthContext.Provider
        value={{
          phase: 'authenticated',
          account: { username: 'fixture.user', role },
          protectedRequest: requestFn,
        }}
      >
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route element={<RequireOwner />}>
            <Route path="/purchase" element={<div>Список закупівель</div>} />
          </Route>
          <Route path="/shift" element={<div>Зміна</div>} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

test('owner sees purchase summary, urgency, recommended quantities and chart', async () => {
  const requestFn = vi.fn(async () => ownerPayload());
  renderTodayAt(requestFn, 'Owner');

  expect(
    await screen.findByText(
      'Список закупівель готовий: 2 постачальника, 5 позицій',
    ),
  ).toBeTruthy();
  expect(
    screen.getByText(
      'Борошно пшеничне: постачальник везе 3 дні, а запасу на 1 день',
    ),
  ).toBeTruthy();
  expect(screen.getByText(/купити 20 кг/)).toBeTruthy();
  expect(screen.getByText(/купити 10 кг/)).toBeTruthy();

  const purchaseLink = screen.getByRole('link', {
    name: 'Відкрити список',
  });
  expect(purchaseLink.getAttribute('href')).toBe('/purchase');
  fireEvent.click(purchaseLink);
  expect(screen.getByText('Список закупівель')).toBeTruthy();
});

test('owner sees 14 accessible dated bars and the supplied seven-day average', async () => {
  const requestFn = vi.fn(async () => ownerPayload());
  renderTodayAt(requestFn, 'Owner');

  const chart = await screen.findByRole('region', {
    name: 'Витрата Борошно пшеничне за 14 днів',
  });
  expect(
    within(chart).getByText('Витрата Борошно пшеничне за 14 днів'),
  ).toBeTruthy();
  expect(
    within(chart).getByText('Середнє за 7 днів: 2 кг на день'),
  ).toBeTruthy();
  expect(within(chart).getByText('середнє 2 кг')).toBeTruthy();

  const bars = within(chart).getAllByRole('listitem');
  expect(bars).toHaveLength(14);
  expect(
    within(chart).getByRole('listitem', { name: '27.11: 2 кг' }),
  ).toBeTruthy();
  expect(
    within(chart).getByRole('listitem', { name: '28.11: 1,5 кг' }),
  ).toBeTruthy();
  expect(
    within(chart).getByRole('listitem', { name: '4.12: 3 кг' }),
  ).toBeTruthy();
  expect(
    within(chart).getByRole('listitem', { name: '10.12: 2 кг' }),
  ).toBeTruthy();
});

test('owner desktop shift action opens shift', async () => {
  const requestFn = vi.fn(async () => ownerPayload());
  renderTodayAt(requestFn, 'Owner');

  const shiftLink = await screen.findByRole('link', {
    name: 'Закрити зміну',
  });
  expect(shiftLink.getAttribute('href')).toBe('/shift');
  fireEvent.click(shiftLink);
  expect(screen.getByText('Зміна')).toBeTruthy();
});

test('employee sees chart without purchasing data or actions', async () => {
  const requestFn = vi.fn(async () => employeePayload());
  renderTodayAt(requestFn, 'Employee');

  const chart = await screen.findByRole('region', {
    name: 'Витрата Борошно пшеничне за 14 днів',
  });
  expect(within(chart).getAllByRole('listitem')).toHaveLength(14);
  expect(
    within(chart).getByRole('listitem', { name: '28.11: 1,5 кг' }),
  ).toBeTruthy();

  expect(screen.queryByText(/Список закупівель готовий/)).toBeNull();
  expect(screen.queryByRole('link', { name: 'Відкрити список' })).toBeNull();
  expect(screen.queryByText(/купити/)).toBeNull();
  expect(screen.queryByText(/постачальник везе/)).toBeNull();

  const shiftLink = screen.getByRole('link', { name: 'Закрити зміну' });
  expect(shiftLink.getAttribute('href')).toBe('/shift');
});

test('employee direct purchase access returns to Today', async () => {
  const requestFn = vi.fn(async () => employeePayload());
  renderTodayAt(requestFn, 'Employee', { initialEntries: ['/purchase'] });

  expect(await screen.findByRole('heading', { name: 'Сьогодні' })).toBeTruthy();
  expect(screen.queryByText('Список закупівель', { exact: true })).toBeNull();
});

test('owner without banner or chart omits both sections', async () => {
  const payload = ownerPayload();
  delete payload.purchaseBanner;
  delete payload.consumptionChart;
  const requestFn = vi.fn(async () => payload);
  renderTodayAt(requestFn, 'Owner');

  expect(await screen.findByRole('heading', { name: 'Сьогодні' })).toBeTruthy();
  expect(await screen.findByText('Борошно пшеничне')).toBeTruthy();
  expect(screen.queryByText(/Список закупівель готовий/)).toBeNull();
  expect(screen.queryByText(/Витрата Борошно пшеничне за 14 днів/)).toBeNull();
  expect(screen.queryByRole('link', { name: 'Відкрити список' })).toBeNull();
});
