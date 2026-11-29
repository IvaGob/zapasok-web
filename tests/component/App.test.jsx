import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import App from '../../src/App.jsx';
import PublicLayout from '../../src/layouts/PublicLayout.jsx';
import RoutePlaceholder from '../../src/pages/RoutePlaceholder.jsx';

afterEach(cleanup);

test('renders the Ukrainian inventory shell in the main landmark', () => {
  render(<App />);

  const main = within(screen.getByRole('main'));
  expect(main.getByRole('heading', { level: 1, name: 'ЗапасОк' })).toBeTruthy();
  expect(main.getByText('Система обліку запасів')).toBeTruthy();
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
