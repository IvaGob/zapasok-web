import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import AppRouter from '../../src/routing/AppRouter.jsx';

afterEach(cleanup);

function CurrentLocation() {
  const { pathname, search } = useLocation();
  return (
    <output data-testid="location" hidden>
      {pathname + search}
    </output>
  );
}

function openRoute(path, role) {
  const { container } = render(
    <AuthProvider initialRole={role}>
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
        <CurrentLocation />
      </MemoryRouter>
    </AuthProvider>,
  );
  return { main: within(screen.getByRole('main')), container };
}

test.each([undefined, 'Employee', 'Owner'])(
  'shows the reset page in the public layout with role %s',
  (role) => {
    const path = '/reset-password?token=fixture';
    const { main, container } = openRoute(path, role);

    expect(main.getByRole('heading', { name: 'Новий пароль' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(container.querySelector('main').outerHTML).not.toContain('fixture');
    expect(screen.getByTestId('location').textContent).toBe(path);
  },
);

test.each([
  ['/stock', undefined, '/login', 'Вхід'],
  ['/purchase', undefined, '/login', 'Вхід'],
  ['/purchase', 'Employee', '/', 'Сьогодні'],
  ['/stock/42', 'Employee', '/stock/42', 'Продукт'],
  ['/receive', 'Owner', '/receive', 'Надходження'],
  ['/suppliers', 'Owner', '/suppliers', 'Постачальники'],
])('opens %s as %s and lands at %s', (path, role, destination, label) => {
  const { main } = openRoute(path, role);

  expect(main.getByRole('heading', { name: label })).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe(destination);
  if (destination === '/login') {
    expect(screen.queryByRole('navigation')).toBeNull();
  } else {
    expect(
      screen.getByRole('navigation', { name: 'Основна навігація' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('link', { name: /Закупівля|Продукти|Постачальники/ }),
    ).toBeNull();
  }
});
