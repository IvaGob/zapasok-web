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
  emptyToday,
  populatedToday,
} from '../../src/api/mocks/todayHandlers.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import TodayPage from '../../src/pages/TodayPage.jsx';

afterEach(cleanup);

function renderToday(requestFn) {
  return render(
    <MemoryRouter>
      <AuthContext.Provider
        value={{
          phase: 'authenticated',
          account: { username: 'owner.fixture', role: 'Owner' },
          protectedRequest: requestFn,
        }}
      >
        <TodayPage />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

test('renders server counts, dates, quantities and forecast details', async () => {
  const requestFn = vi.fn(async () =>
    globalThis.structuredClone(populatedToday),
  );
  renderToday(requestFn);

  expect(screen.getByRole('heading', { name: 'Сьогодні' })).toBeTruthy();
  expect(await screen.findByText('Молоко пастеризоване')).toBeTruthy();

  const summary = within(screen.getByLabelText('Підсумок за сьогодні'));
  expect(summary.getAllByText('2')).toHaveLength(2);
  expect(summary.getByText('1')).toBeTruthy();
  expect(summary.getByText('25')).toBeTruthy();
  expect(summary.getByText('партії спливають сьогодні')).toBeTruthy();
  expect(summary.getByText('треба використати першими')).toBeTruthy();
  expect(summary.getByText('продукти закінчуються')).toBeTruthy();
  expect(summary.getByText('продуктів на складі')).toBeTruthy();

  expect(screen.getByText(/11 грудня/)).toBeTruthy();
  expect(screen.getByText(/дані оновлено о 08:30/)).toBeTruthy();

  const page = within(document.body);
  expect(page.getByText('Сир твердий')).toBeTruthy();
  expect(page.getByText('Йогурт натуральний')).toBeTruthy();
  expect(page.getByText('Борошно пшеничне')).toBeTruthy();
  expect(page.getByText('Цукор білий')).toBeTruthy();

  expect(page.getByText(/4 л з партії від 1\.12/)).toBeTruthy();
  expect(page.getByText(/2,5 кг/)).toBeTruthy();
  expect(page.getByText(/прострочено на 2 дні/)).toBeTruthy();
  expect(page.getByText(/Не встигнете 1 шт з 6/)).toBeTruthy();

  expect(page.getAllByText('Сьогодні').length).toBeGreaterThanOrEqual(2);
  expect(page.getByText('9.12')).toBeTruthy();
  expect(page.getByText('До 12.12')).toBeTruthy();
  expect(page.getByText('Критично')).toBeTruthy();
  expect(page.getByText('Мало')).toBeTruthy();
  expect(page.getByText('Вистачить на 1 день')).toBeTruthy();
  expect(page.getByText('Прогноз недоступний')).toBeTruthy();

  const bell = screen.getByRole('link', {
    name: /Перейти до сповіщень: 5/,
  });
  expect(bell.textContent).toContain('5');
  expect(bell.getAttribute('href')).toBe('#today-alerts');

  bell.focus();
  expect(document.activeElement).toBe(bell);
  fireEvent.click(bell);
  const region = screen.getByRole('region', {
    name: 'Групи сповіщень',
  });
  expect(document.activeElement).toBe(region);

  expect(requestFn).toHaveBeenCalledTimes(1);
  expect(requestFn.mock.calls[0][0]).toBe('/api/today');
});

test('keeps the heading visible with a distinct pending state', async () => {
  const requestFn = vi.fn(() => new Promise(() => {}));
  renderToday(requestFn);

  expect(screen.getByRole('heading', { name: 'Сьогодні' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Завантаження');
  expect(screen.queryByText('Сповіщень немає — усе в порядку')).toBeNull();
});

test('renders zero-alert data with the empty message and total', async () => {
  const requestFn = vi.fn(async () => globalThis.structuredClone(emptyToday));
  renderToday(requestFn);

  expect(
    await screen.findByText('Сповіщень немає — усе в порядку'),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Сьогодні' })).toBeTruthy();

  const summary = within(screen.getByLabelText('Підсумок за сьогодні'));
  expect(summary.getAllByText('0')).toHaveLength(3);
  expect(summary.getByText('25')).toBeTruthy();
  expect(screen.getAllByText('Немає записів')).toHaveLength(3);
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
    .mockResolvedValueOnce(globalThis.structuredClone(populatedToday));
  renderToday(requestFn);

  expect(
    await screen.findByRole('button', { name: 'Спробувати ще раз' }),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Сьогодні' })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(
    'Не вдалося завантажити дані',
  );

  fireEvent.click(screen.getByRole('button', { name: 'Спробувати ще раз' }));

  expect(await screen.findByText('Молоко пастеризоване')).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Спробувати ще раз' }),
  ).toBeNull();
  expect(screen.getByRole('heading', { name: 'Сьогодні' })).toBeTruthy();
  expect(requestFn).toHaveBeenCalledTimes(2);
});

test('shows access denied without a retry control', async () => {
  const requestFn = vi.fn(async () => {
    throw new ApiError('http', 'Forbidden', {
      status: 403,
      code: 'FORBIDDEN',
    });
  });
  renderToday(requestFn);

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('Доступ заборонено');
  expect(screen.getByRole('heading', { name: 'Сьогодні' })).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: 'Спробувати ще раз' }),
  ).toBeNull();
});
