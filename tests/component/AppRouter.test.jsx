import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import AppRouter from '../../src/routing/AppRouter.jsx';

import { sessionResponse } from '../fixtures/discovery.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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
  ['/forgot-password', 'Відновлення пароля'],
  ['/forgot-password/sent', 'Перевірте пошту'],
  // A malformed local token never reaches the network and renders the
  // invalid-link state instead of the pending reset form.
  ['/reset-password?token=fixture', 'Посилання недійсне'],
  // Direct entry has no confirmed reset outcome, so the done route
  // shows the neutral login fallback instead of the success claim.
  ['/reset-password/done', 'Вхід'],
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
  async (path, role, destination, label, links) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => sessionResponse(role)),
    );
    const { container } = render(
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRouter />
          <CurrentLocation />
        </MemoryRouter>
      </AuthProvider>,
    );

    await screen.findByRole('heading', { name: label });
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
