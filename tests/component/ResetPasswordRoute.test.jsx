import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { ApiError } from '../../src/api/client.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import ResetPasswordRoute from '../../src/pages/auth/ResetPasswordRoute.jsx';

const validToken = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const unknownToken = 'A'.repeat(43);
const otherToken = `${'B'.repeat(42)}A`;
const hint = 'e•••@example.test';

afterEach(() => {
  cleanup();
});

function LocationProbe() {
  const { pathname, search } = useLocation();
  return (
    <output data-testid="location" hidden>
      {pathname + search}
    </output>
  );
}

function SwitchProbe() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(`/reset-password?token=${otherToken}`)}
    >
      Switch token
    </button>
  );
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function renderRoute(verifyRecoveryLink, path) {
  const request = {
    createAuthEndpoints: () => ({ verifyRecoveryLink }),
  };
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext value={{ request }}>
        <main>
          <Routes>
            <Route path="/reset-password" element={<ResetPasswordRoute />} />
            <Route
              path="/forgot-password"
              element={<output data-testid="forgot">forgot</output>}
            />
            <Route
              path="/login"
              element={<output data-testid="login">login</output>}
            />
          </Routes>
        </main>
        <LocationProbe />
        <SwitchProbe />
      </AuthContext>
    </MemoryRouter>,
  );
}

function expectTokenHidden(token) {
  const main = screen.getByRole('main');
  expect(main.textContent).not.toContain(token);
  expect(main.outerHTML).not.toContain(token);
}

function expectInvalidView() {
  expect(
    screen.getByRole('heading', { name: 'Посилання недійсне' }),
  ).toBeTruthy();
  expect(screen.queryByLabelText(/пароль/i)).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
}

test.each([
  ['missing token', '/reset-password'],
  ['empty token', '/reset-password?token='],
  ['malformed token', '/reset-password?token=fixture'],
  [
    'duplicate token',
    `/reset-password?token=${validToken}&token=${validToken}`,
  ],
])(
  '%s shows the invalid link without HTTP and preserves the query',
  async (_label, path) => {
    const verifyRecoveryLink = vi.fn();
    renderRoute(verifyRecoveryLink, path);
    await screen.findByRole('heading', { name: 'Посилання недійсне' });
    expectInvalidView();
    expect(verifyRecoveryLink).not.toHaveBeenCalled();
    expect(screen.getByTestId('location').textContent).toBe(path);
  },
);

test('unusable token string receives 410 and shows one invalid state with its actions', async () => {
  const verifyRecoveryLink = vi.fn().mockRejectedValue(
    new ApiError('http', 'Посилання недійсне. Запитайте нове посилання.', {
      status: 410,
      code: 'RECOVERY_LINK_UNUSABLE',
    }),
  );
  renderRoute(verifyRecoveryLink, `/reset-password?token=${unknownToken}`);
  await screen.findByRole('heading', { name: 'Посилання недійсне' });
  expectInvalidView();
  expect(verifyRecoveryLink).toHaveBeenCalledTimes(1);
  expect(verifyRecoveryLink).toHaveBeenCalledWith(
    { token: unknownToken },
    { signal: expect.any(globalThis.AbortSignal) },
  );
  expectTokenHidden(unknownToken);
  expect(screen.getByTestId('location').textContent).toBe(
    `/reset-password?token=${unknownToken}`,
  );
  const newLink = screen.getByRole('link', {
    name: 'Надіслати нове посилання',
  });
  expect(newLink.getAttribute('href')).toBe('/forgot-password');
  expect(
    screen
      .getByRole('link', { name: 'Повернутися до входу' })
      .getAttribute('href'),
  ).toBe('/login');
  fireEvent.click(newLink);
  await screen.findByTestId('forgot');
});

test('generic 400 failure is distinguished from an invalid link and retry verifies', async () => {
  const verifyRecoveryLink = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError('http', 'Не вдалося надіслати запит. Спробуйте ще раз.', {
        status: 400,
        code: 'BAD_REQUEST',
      }),
    )
    .mockResolvedValue({ accountHint: hint });
  renderRoute(verifyRecoveryLink, `/reset-password?token=${validToken}`);
  await screen.findByRole('heading', {
    name: 'Не вдалося перевірити посилання',
  });
  expect(
    screen.queryByRole('heading', { name: 'Посилання недійсне' }),
  ).toBeNull();
  expect(
    screen.getByText('Не вдалося надіслати запит. Спробуйте ще раз.'),
  ).toBeTruthy();
  expectTokenHidden(validToken);
  fireEvent.click(screen.getByRole('button', { name: 'Спробувати ще раз' }));
  await screen.findByRole('heading', { name: 'Новий пароль' });
  expect(screen.getByText(hint)).toBeTruthy();
  expect(verifyRecoveryLink).toHaveBeenCalledTimes(2);
});

test('retryable outage shows failure without claiming the link is invalid', async () => {
  const verifyRecoveryLink = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError('http', 'Сервіс тимчасово недоступний. Спробуйте пізніше.', {
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
      }),
    )
    .mockResolvedValue({ accountHint: hint });
  renderRoute(verifyRecoveryLink, `/reset-password?token=${validToken}`);
  await screen.findByRole('heading', {
    name: 'Не вдалося перевірити посилання',
  });
  expect(
    screen.queryByRole('heading', { name: 'Посилання недійсне' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Спробувати ще раз' }));
  await screen.findByRole('heading', { name: 'Новий пароль' });
  expectTokenHidden(validToken);
});

test('transport failure is retryable and does not claim the link is invalid', async () => {
  const verifyRecoveryLink = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValue({ accountHint: hint });
  renderRoute(verifyRecoveryLink, `/reset-password?token=${validToken}`);
  await screen.findByRole('heading', {
    name: 'Не вдалося перевірити посилання',
  });
  expect(
    screen.getByText('Не вдалося надіслати запит. Спробуйте ще раз.'),
  ).toBeTruthy();
  expect(
    screen.queryByRole('heading', { name: 'Посилання недійсне' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Спробувати ще раз' }));
  await screen.findByRole('heading', { name: 'Новий пароль' });
});

test('password form and headings are withheld during verification', async () => {
  const pending = deferred();
  const verifyRecoveryLink = vi.fn().mockReturnValue(pending.promise);
  renderRoute(verifyRecoveryLink, `/reset-password?token=${validToken}`);
  await screen.findByText('Перевіряємо посилання…');
  expect(screen.queryByRole('heading')).toBeNull();
  expect(screen.queryByLabelText(/пароль/i)).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  expectTokenHidden(validToken);
  await act(async () => {
    pending.resolve({ accountHint: hint });
  });
  await screen.findByRole('heading', { name: 'Новий пароль' });
  expect(screen.getByText(hint)).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe(
    `/reset-password?token=${validToken}`,
  );
  expectTokenHidden(validToken);
});

test('superseded verification result is ignored after the token changes', async () => {
  const first = deferred();
  const second = deferred();
  const verifyRecoveryLink = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  renderRoute(verifyRecoveryLink, `/reset-password?token=${validToken}`);
  await screen.findByText('Перевіряємо посилання…');
  fireEvent.click(screen.getByRole('button', { name: 'Switch token' }));
  expect(verifyRecoveryLink).toHaveBeenCalledTimes(2);
  const firstSignal = verifyRecoveryLink.mock.calls[0][1].signal;
  expect(firstSignal.aborted).toBe(true);
  await act(async () => {
    first.resolve({ accountHint: hint });
  });
  expect(screen.queryByRole('heading', { name: 'Новий пароль' })).toBeNull();
  expect(screen.queryByText(hint)).toBeNull();
  expect(screen.getByText('Перевіряємо посилання…')).toBeTruthy();
  await act(async () => {
    second.resolve({ accountHint: 'o•••@example.test' });
  });
  await screen.findByRole('heading', { name: 'Новий пароль' });
  expect(screen.getByText('o•••@example.test')).toBeTruthy();
});

test('unmount aborts the pending verification', async () => {
  const pending = deferred();
  const verifyRecoveryLink = vi.fn().mockReturnValue(pending.promise);
  const { unmount } = renderRoute(
    verifyRecoveryLink,
    `/reset-password?token=${validToken}`,
  );
  await screen.findByText('Перевіряємо посилання…');
  const signal = verifyRecoveryLink.mock.calls[0][1].signal;
  unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => {
    pending.resolve({ accountHint: hint });
  });
});
