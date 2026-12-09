import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import App from '../../src/App.jsx';
import PublicLayout from '../../src/layouts/PublicLayout.jsx';
import RoutePlaceholder from '../../src/pages/RoutePlaceholder.jsx';

import { sessionResponse } from '../fixtures/discovery.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('renders the Ukrainian sign-in form in the main landmark', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => sessionResponse()),
  );
  render(<App />);
  await screen.findByRole('heading', { name: 'Вхід' });

  const main = within(screen.getByRole('main'));
  expect(main.getByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
  expect(main.getByLabelText('Логін')).toBeTruthy();
  expect(main.getByLabelText('Пароль').type).toBe('password');
});

test('places a route-specific placeholder in the public main landmark', () => {
  render(
    <PublicLayout>
      <RoutePlaceholder title="Відновлення пароля" />
    </PublicLayout>,
  );

  const main = within(screen.getByRole('main'));
  expect(
    main.getByRole('heading', { level: 1, name: 'Відновлення пароля' }),
  ).toBeTruthy();
});
