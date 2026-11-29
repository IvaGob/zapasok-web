// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';
import AppLayout from '../../src/layouts/AppLayout.jsx';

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
