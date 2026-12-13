import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { ApiError } from '../../src/api/client.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import Login from '../../src/pages/auth/Login.jsx';

afterEach(cleanup);

test('maps approved sign-in errors to their fields and accepts a whitespace-only legacy password', async () => {
  const signIn = vi.fn().mockRejectedValue(
    new ApiError('http', 'Перевірте введені дані.', {
      status: 422,
      fieldErrors: { username: ['Перевірте формат введених даних.'] },
    }),
  );
  render(
    <MemoryRouter>
      <AuthContext value={{ signIn }}>
        <Login />
      </AuthContext>
    </MemoryRouter>,
  );
  const username = screen.getByRole('textbox', { name: 'Логін' });
  const password = screen.getByLabelText('Пароль', { exact: true });
  fireEvent.change(username, { target: { value: ' Ірина ' } });
  fireEvent.change(password, { target: { value: ' ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Увійти' }));

  const fieldError = await screen.findByText(
    'Перевірте формат введених даних.',
  );
  expect(signIn).toHaveBeenCalledExactlyOnceWith(
    { username: 'Ірина', password: ' ' },
    { signal: expect.any(globalThis.AbortSignal) },
  );
  expect(username.getAttribute('aria-invalid')).toBe('true');
  expect(username.getAttribute('aria-describedby')).toBe(fieldError.id);
  expect(password.getAttribute('aria-invalid')).toBe('false');
});
