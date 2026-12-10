import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import PasswordChanged from '../../src/pages/auth/PasswordChanged.jsx';
import AppRouter from '../../src/routing/AppRouter.jsx';
import { sessionResponse } from '../fixtures/discovery.js';

const confirmedBody =
  'Тепер увійдіть із новим паролем. На інших пристроях вхід доведеться повторити.';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
});

function LocationProbe() {
  const { pathname, state } = useLocation();
  return (
    <output data-testid="location" hidden>
      {`${pathname}:${String(state)}`}
    </output>
  );
}

function renderFixture(initialEntry) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/reset-password/done"
          element={
            <main>
              <PasswordChanged />
            </main>
          }
        />
        <Route path="/login" element={<p>Форма входу</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  );
}

test('confirmed ephemeral outcome shows the success presentation and login action', () => {
  const secrets = {
    password: 'fixture-password-secret',
    token: 'fixture-token-secret',
    email: 'fixture-secret@example.test',
    username: 'fixture-secret-user',
  };
  const { container } = renderFixture({
    pathname: '/reset-password/done',
    state: { passwordChanged: true, ...secrets },
  });

  const main = screen.getByRole('main');
  expect(screen.getByRole('heading', { name: 'Пароль змінено' })).toBeTruthy();
  expect(main).toContain(screen.getByText(confirmedBody));
  const login = screen.getByRole('link', { name: 'Увійти' });
  expect(login.getAttribute('href')).toBe('/login');
  expect(login.closest('main')).toBe(main);
  expect(container.querySelector('svg')).toBeTruthy();

  const rendered = main.outerHTML;
  for (const secret of Object.values(secrets)) {
    expect(rendered).not.toContain(secret);
  }
  expect(globalThis.localStorage.length).toBe(0);
  expect(globalThis.sessionStorage.length).toBe(0);

  login.focus();
  expect(document.activeElement).toBe(login);
  fireEvent.click(login);
  expect(screen.getByTestId('location').textContent).toBe('/login:null');
  expect(screen.getByText('Форма входу')).toBeTruthy();
});

test('direct entry without a confirmed outcome is neutral and still offers login', () => {
  renderFixture('/reset-password/done');

  expect(screen.getByRole('heading', { name: 'Вхід' })).toBeTruthy();
  expect(screen.queryByText(confirmedBody)).toBeNull();
  expect(screen.queryByText(/пароль змінено/i)).toBeNull();
  const login = screen.getByRole('link', { name: 'Увійти' });
  expect(login.getAttribute('href')).toBe('/login');
  expect(globalThis.localStorage.length).toBe(0);
  expect(globalThis.sessionStorage.length).toBe(0);

  fireEvent.click(login);
  expect(screen.getByTestId('location').textContent).toBe('/login:null');
});

test.each([
  null,
  'done',
  1,
  {},
  { passwordChanged: false },
  { passwordChanged: 'yes' },
])('non-flag state %j does not confirm the outcome', (state) => {
  renderFixture({ pathname: '/reset-password/done', state });
  expect(screen.getByRole('heading', { name: 'Вхід' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Увійти' })).toBeTruthy();
});

test('confirmed outcome is not replayed after a reload entry', () => {
  const first = renderFixture({
    pathname: '/reset-password/done',
    state: { passwordChanged: true },
  });
  expect(screen.getByRole('heading', { name: 'Пароль змінено' })).toBeTruthy();
  first.unmount();

  renderFixture('/reset-password/done');
  expect(screen.getByRole('heading', { name: 'Вхід' })).toBeTruthy();
  expect(screen.queryByText(confirmedBody)).toBeNull();
});

function renderRealRoute(initialEntry) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => sessionResponse(undefined)),
  );
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AppRouter />
        <LocationProbe />
      </MemoryRouter>
    </AuthProvider>,
  );
}

test('real route shows the confirmed presentation for an ephemeral outcome', async () => {
  renderRealRoute({
    pathname: '/reset-password/done',
    state: { passwordChanged: true },
  });

  const heading = await screen.findByRole('heading', {
    name: 'Пароль змінено',
  });
  const main = screen.getByRole('main');
  expect(main).toContain(heading);
  expect(main).toContain(screen.getByText(confirmedBody));
  const login = screen.getByRole('link', { name: 'Увійти' });
  fireEvent.click(login);
  expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/login:null');
});

test('real route direct entry is neutral and survives a reload entry', async () => {
  const first = renderRealRoute('/reset-password/done');
  const heading = await screen.findByRole('heading', { name: 'Вхід' });
  const main = screen.getByRole('main');
  expect(main).toContain(heading);
  expect(screen.queryByText(confirmedBody)).toBeNull();
  first.unmount();

  renderRealRoute('/reset-password/done');
  expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeTruthy();
  expect(screen.queryByText(confirmedBody)).toBeNull();

  const login = screen.getByRole('link', { name: 'Увійти' });
  login.focus();
  expect(document.activeElement).toBe(login);
  fireEvent.click(login);
  expect(screen.getByTestId('location').textContent).toBe('/login:null');
});
