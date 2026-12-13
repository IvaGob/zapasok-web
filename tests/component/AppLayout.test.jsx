// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { ApiError } from '../../src/api/client.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import AppLayout from '../../src/layouts/AppLayout.jsx';

afterEach(cleanup);

test('renders the passed links in both views alongside the outlet and alerts slot', () => {
  const items = [
    { to: '/', label: 'Огляд' },
    { to: '/stock', label: 'Залишки' },
  ];

  render(
    <MemoryRouter initialEntries={['/stock/42']}>
      <Routes>
        <Route
          element={
            <AppLayout items={items} alerts={<button>Сповіщення</button>} />
          }
        >
          <Route path="/stock/:id" element={<h1>Картка товару</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

  const main = within(screen.getByRole('main'));
  expect(main.getByRole('heading', { name: 'Картка товару' })).toBeTruthy();
  expect(main.getByRole('button', { name: 'Сповіщення' })).toBeTruthy();

  for (const name of ['Основна навігація', 'Нижня навігація']) {
    const nav = within(screen.getByRole('navigation', { name }));
    expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual(
      items.map(({ label }) => label),
    );
    for (const { to, label } of items) {
      const link = nav.getByRole('link', { name: label });
      expect(link.getAttribute('href')).toBe(to);
      expect(link.getAttribute('aria-current')).toBe(
        to === '/stock' ? 'page' : null,
      );
    }
  }
});

function renderWithSignOut({ role, signOut, initialEntry = '/stock/42' }) {
  return render(
    <AuthContext.Provider
      value={{
        phase: 'authenticated',
        account: {
          username: role === 'Owner' ? 'owner.fixture' : 'employee.fixture',
          role,
        },
        signOut,
      }}
    >
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            element={
              <AppLayout
                items={[
                  { to: '/', label: 'Огляд' },
                  { to: '/stock', label: 'Залишки' },
                ]}
              />
            }
          >
            <Route path="/stock/:id" element={<h1>Картка товару</h1>} />
            <Route path="/login" element={<h1>Вхід</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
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

test.each(['Employee', 'Owner'])(
  'signs out %s by keyboard activation and replaces the protected route',
  async (role) => {
    const signOut = vi.fn(async () => undefined);
    renderWithSignOut({ role, signOut });

    const sidebar = screen.getByRole('complementary', { name: 'Бічна панель' });
    const button = within(sidebar).getByRole('button', { name: 'Вийти' });
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut.mock.calls[0][0]?.signal).toBeInstanceOf(
      globalThis.AbortSignal,
    );
    expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Картка товару' })).toBeNull();
  },
);

test('prevents synchronous duplicate sign-out and shows pending feedback', async () => {
  const attempt = deferred();
  const signOut = vi.fn(() => attempt.promise);
  renderWithSignOut({ role: 'Owner', signOut });

  const sidebar = screen.getByRole('complementary', { name: 'Бічна панель' });
  const button = within(sidebar).getByRole('button', { name: 'Вийти' });
  fireEvent.click(button);
  fireEvent.click(button);

  expect(signOut).toHaveBeenCalledTimes(1);
  expect(button.disabled).toBe(true);
  expect(button.textContent).toContain('Виходимо…');

  attempt.resolve(undefined);
  expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeTruthy();
});

test('shows an accessible error and retries the same control', async () => {
  const signOut = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError('http', 'Сервіс тимчасово недоступний. Спробуйте пізніше.', {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      }),
    )
    .mockResolvedValueOnce(undefined);
  renderWithSignOut({ role: 'Employee', signOut });

  const sidebar = screen.getByRole('complementary', { name: 'Бічна панель' });
  const button = within(sidebar).getByRole('button', { name: 'Вийти' });
  fireEvent.click(button);

  const alert = await within(sidebar).findByRole('alert');
  expect(alert.textContent).toContain('Сервіс тимчасово недоступний');
  expect(button.disabled).toBe(false);
  expect(screen.getByRole('heading', { name: 'Картка товару' })).toBeTruthy();

  fireEvent.click(button);
  expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeTruthy();
  expect(signOut).toHaveBeenCalledTimes(2);
});
