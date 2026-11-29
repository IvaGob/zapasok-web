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

const publicRoutes = [
  ['/login', 'Вхід'],
  ['/forgot-password', 'Забули пароль'],
  ['/forgot-password/sent', 'Лист надіслано'],
  ['/reset-password?token=fixture', 'Новий пароль'],
  ['/reset-password/done', 'Пароль змінено'],
];
const employeeRoutes = [
  ['/', 'Сьогодні'],
  ['/stock', 'Склад'],
  ['/stock/42', 'Продукт'],
  ['/receive', 'Надходження'],
  ['/shift', 'Закриття зміни'],
];
const ownerRoutes = [
  ['/purchase', 'Закупівля'],
  ['/products', 'Продукти'],
  ['/suppliers', 'Постачальники'],
];
const employeeLinks = ['/', '/stock', '/receive', '/shift'];
const administrationLinks = ['/products', '/suppliers'];
const ownerLinks = [...employeeLinks, '/purchase', ...administrationLinks];

function destinations(view) {
  return Array.from(view.querySelectorAll('a'), (link) =>
    link.getAttribute('href'),
  );
}

test.each([
  ...[undefined, 'Employee', 'Owner'].flatMap((role) => [
    ['/unknown-page', role, '/unknown-page', '404 — Сторінку не знайдено', []],
    ...publicRoutes.map(([path, label]) => [path, role, path, label, []]),
    ...employeeRoutes.map(([path, label]) => [
      path,
      role,
      ...(role
        ? [path, label, role === 'Owner' ? ownerLinks : employeeLinks]
        : ['/login', 'Вхід', []]),
    ]),
    ...ownerRoutes.map(([path, label]) => [
      path,
      role,
      ...(role === 'Owner'
        ? [path, label, ownerLinks]
        : role === 'Employee'
          ? ['/', 'Сьогодні', employeeLinks]
          : ['/login', 'Вхід', []]),
    ]),
  ]),
])(
  'opens %s as %s and lands at %s',
  (path, role, destination, label, links) => {
    const { container } = render(
      <AuthProvider initialRole={role}>
        <MemoryRouter initialEntries={[path]}>
          <AppRouter />
          <CurrentLocation />
        </MemoryRouter>
      </AuthProvider>,
    );

    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { name: label })).toBeTruthy();
    expect(screen.getByTestId('location').textContent).toBe(destination);
    if (path.startsWith('/reset-password?')) {
      expect(main.outerHTML).not.toContain('fixture');
    }

    const sidebar = container.querySelector(
      'nav[aria-label="Основна навігація"]',
    );
    const bottom = container.querySelector('nav[aria-label="Нижня навігація"]');
    const mobileAdmin = container.querySelector('nav[aria-label="Адмінка"]');
    if (!links.length) {
      expect(container.querySelectorAll('nav')).toHaveLength(0);
      return;
    }

    expect(destinations(sidebar)).toEqual(links);
    expect(destinations(bottom)).toEqual(
      links.filter((href) => !administrationLinks.includes(href)),
    );
    if (role === 'Owner') {
      expect(
        destinations(within(sidebar).getByRole('region', { name: 'Адмінка' })),
      ).toEqual(administrationLinks);
      expect(destinations(mobileAdmin)).toEqual(administrationLinks);
      expect(mobileAdmin.hidden).toBe(true);
    } else {
      expect(mobileAdmin).toBeNull();
      expect(screen.queryByRole('button', { name: 'Адмінка' })).toBeNull();
    }
  },
);
