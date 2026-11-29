import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

function SmokeHeading() {
  return <h1>Тестовий заголовок</h1>;
}

afterEach(cleanup);

test('renders a heading with the expected accessible name', () => {
  render(<SmokeHeading />);

  const heading = screen.getByRole('heading', { name: 'Тестовий заголовок' });
  expect(heading.textContent).toBe('Тестовий заголовок');
});
