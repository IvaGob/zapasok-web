import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ApiError } from '../../src/api/client.js';
import { AuthContext } from '../../src/auth/useAuth.js';
import RecoveryEmailSent from '../../src/pages/auth/RecoveryEmailSent.jsx';
import {
  clearRecoveryRequestContext,
  getRecoveryRequestContext,
  setRecoveryRequestContext,
} from '../../src/pages/auth/recoveryRequestContext.js';

afterEach(() => {
  cleanup();
  clearRecoveryRequestContext();
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  vi.useRealTimers();
});

beforeEach(() => {
  clearRecoveryRequestContext();
});

function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="location" hidden>
      {`${location.pathname}:${String(location.state)}`}
    </output>
  );
}

function renderPage(requestPasswordRecovery) {
  const request = {
    createAuthEndpoints: () => ({ requestPasswordRecovery }),
  };
  const view = render(
    <MemoryRouter initialEntries={['/forgot-password/sent']}>
      <AuthContext value={{ request }}>
        <Routes>
          <Route path="/forgot-password/sent" element={<RecoveryEmailSent />} />
          <Route
            path="/forgot-password"
            element={<output data-testid="forgot">forgot</output>}
          />
          <Route
            path="/login"
            element={<output data-testid="login">login</output>}
          />
        </Routes>
        <LocationProbe />
      </AuthContext>
    </MemoryRouter>,
  );
  return {
    ...view,
    get form() {
      return screen
        .getByRole('button', { name: 'Надіслати ще раз' })
        .closest('form');
    },
  };
}

function seed(email = 'Iryna@Example.COM', seconds = 45) {
  setRecoveryRequestContext({
    email,
    deadline: globalThis.Date.now() + seconds * 1000,
  });
}

test('shows locally masked address, one-hour lifetime and spam guidance', () => {
  seed();
  renderPage(vi.fn());

  expect(screen.getByRole('heading', { name: 'Перевірте пошту' })).toBeTruthy();
  expect(screen.getByText('i•••@example.com')).toBeTruthy();
  expect(screen.getByText(/Посилання діє 1 годину/)).toBeTruthy();
  expect(screen.getByText(/папку «Спам»/)).toBeTruthy();
  expect(screen.getByText(/Повторно можна через 0:45/)).toBeTruthy();
});

test.each([
  ['a@example.com', '•••@example.com'],
  ['_a@example.com', '•••@example.com'],
  ['9a@example.com', '9•••@example.com'],
])('mask equivalence for %s', (email, masked) => {
  seed(email, 60);
  renderPage(vi.fn());
  expect(screen.getByText(masked)).toBeTruthy();
});

test('countdown derives from deadline and does not announce ticks', () => {
  vi.useFakeTimers();
  seed('iryna@example.com', 45);
  renderPage(vi.fn());
  const wait = screen.getByText(/Повторно можна через 0:45/);
  expect(wait.getAttribute('aria-live')).toBeNull();
  expect(wait.getAttribute('role')).toBeNull();
  expect(screen.getByRole('status').textContent).toBe('');

  act(() => {
    vi.advanceTimersByTime(15_000);
  });
  expect(screen.getByText(/Повторно можна через 0:30/)).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe('');

  act(() => {
    vi.advanceTimersByTime(31_000);
  });
  expect(screen.queryByText(/Повторно можна через/)).toBeNull();
  const resend = screen.getByRole('button', { name: 'Надіслати ще раз' });
  expect(resend.getAttribute('aria-disabled')).toBe('false');
});

test('blocks pointer, keyboard and submit duplicates while counting down', () => {
  vi.useFakeTimers();
  seed('iryna@example.com', 60);
  const requestPasswordRecovery = vi.fn();
  const { form } = renderPage(requestPasswordRecovery);
  const resend = screen.getByRole('button', { name: 'Надіслати ще раз' });

  fireEvent.click(resend);
  fireEvent.submit(form);
  resend.focus();
  fireEvent.keyDown(resend, { key: 'Enter' });
  fireEvent.keyDown(resend, { key: ' ' });

  expect(requestPasswordRecovery).not.toHaveBeenCalled();
  expect(resend.getAttribute('aria-disabled')).toBe('true');
});

test('valid acceptance restarts countdown from server interval without persisted state', async () => {
  seed('iryna@example.com', 0);
  const requestPasswordRecovery = vi
    .fn()
    .mockResolvedValue({ retryAfterSeconds: 120 });
  renderPage(requestPasswordRecovery);

  fireEvent.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
  expect(requestPasswordRecovery).toHaveBeenCalledTimes(1);
  expect(requestPasswordRecovery).toHaveBeenCalledWith(
    { email: 'iryna@example.com' },
    { signal: expect.any(globalThis.AbortSignal) },
  );
  await screen.findByText(/Повторно можна через 2:00/);

  const context = getRecoveryRequestContext();
  expect(context.email).toBe('iryna@example.com');
  expect(context.deadline).toBeGreaterThan(globalThis.Date.now() + 119_000);
  expect(screen.getByText('i•••@example.com')).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe(
    '/forgot-password/sent:null',
  );
  expect(globalThis.localStorage.length).toBe(0);
  expect(globalThis.sessionStorage.length).toBe(0);
});

test('duplicate resend attempts while pending produce one request', async () => {
  let resolveRequest;
  const requestPasswordRecovery = vi.fn(
    () =>
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
  );
  seed('iryna@example.com', 0);
  const { form } = renderPage(requestPasswordRecovery);
  const resend = screen.getByRole('button', { name: 'Надіслати ще раз' });

  fireEvent.click(resend);
  fireEvent.submit(form);
  fireEvent.click(resend);
  resend.focus();
  fireEvent.keyDown(resend, { key: 'Enter' });

  expect(requestPasswordRecovery).toHaveBeenCalledTimes(1);
  expect(resend.getAttribute('aria-disabled')).toBe('true');
  expect(await screen.findByText('Надсилаємо посилання…')).toBeTruthy();

  await act(async () => {
    resolveRequest({ retryAfterSeconds: 60 });
  });
  expect(screen.getByText(/Повторно можна через 1:00/)).toBeTruthy();
  expect(screen.queryByText('Надсилаємо посилання…')).toBeNull();
});

test('failure does not restart countdown and retry remains available', async () => {
  seed('iryna@example.com', 0);
  const originalDeadline = getRecoveryRequestContext().deadline;
  const requestPasswordRecovery = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError('http', 'Тимчасова помилка.', { status: 503 }),
    )
    .mockResolvedValueOnce({ retryAfterSeconds: 60 });
  renderPage(requestPasswordRecovery);

  fireEvent.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'Тимчасова помилка.',
  );
  expect(getRecoveryRequestContext().deadline).toBe(originalDeadline);
  const resend = screen.getByRole('button', { name: 'Надіслати ще раз' });
  expect(resend.getAttribute('aria-disabled')).toBe('false');

  fireEvent.click(resend);
  expect(await screen.findByText(/Повторно можна через 1:00/)).toBeTruthy();
  expect(requestPasswordRecovery).toHaveBeenCalledTimes(2);
});

test.each([
  [120, 'Забагато спроб. Спробуйте ще раз через 120 с.', '2:00'],
  [undefined, 'Забагато спроб. Спробуйте ще раз через 60 с.', '1:00'],
])('429 wait %s is honored with 60s fallback', async (wait, message, shown) => {
  seed('iryna@example.com', 0);
  const requestPasswordRecovery = vi.fn().mockRejectedValue(
    new ApiError('http', 'Too many.', {
      status: 429,
      retryAfterSeconds: wait,
    }),
  );
  renderPage(requestPasswordRecovery);

  fireEvent.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
  expect(await screen.findByText(message)).toBeTruthy();
  expect(
    screen.getByText(new RegExp(`Повторно можна через ${shown}`)),
  ).toBeTruthy();
  const seconds = wait ?? 60;
  expect(getRecoveryRequestContext().deadline).toBeGreaterThan(
    globalThis.Date.now() + (seconds - 1) * 1000,
  );
});

test('unmount aborts pending resend and late settlement publishes nothing', async () => {
  let resolveRequest;
  let signal;
  const requestPasswordRecovery = vi.fn((_, options) => {
    signal = options.signal;
    return new Promise((resolve) => {
      resolveRequest = resolve;
    });
  });
  seed('iryna@example.com', 0);
  const originalDeadline = getRecoveryRequestContext().deadline;
  const { unmount } = renderPage(requestPasswordRecovery);

  fireEvent.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
  unmount();
  expect(signal.aborted).toBe(true);

  await act(async () => {
    resolveRequest({ retryAfterSeconds: 60 });
  });
  expect(getRecoveryRequestContext().deadline).toBe(originalDeadline);
});

test('back and login actions navigate without router state', () => {
  seed();
  renderPage(vi.fn());

  fireEvent.click(screen.getByRole('link', { name: 'Назад' }));
  expect(screen.getByTestId('forgot')).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe(
    '/forgot-password:null',
  );
});

test('login action navigates without router state', () => {
  seed();
  renderPage(vi.fn());

  fireEvent.click(screen.getByRole('link', { name: 'Повернутися до входу' }));
  expect(screen.getByTestId('login')).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/login:null');
  expect(globalThis.localStorage.length).toBe(0);
  expect(globalThis.sessionStorage.length).toBe(0);
});

test('direct entry without context shows fallback without address or resend', () => {
  renderPage(vi.fn());

  expect(screen.getByRole('heading', { name: 'Перевірте пошту' })).toBeTruthy();
  expect(screen.queryByText(/@example\.com/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Надіслати ще раз' })).toBeNull();
  expect(screen.queryByText(/Повторно можна через/)).toBeNull();
  expect(
    screen.getByRole('link', { name: 'Заповнити форму відновлення' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Повернутися до входу' }),
  ).toBeTruthy();
});

test.each([
  ['bad-email', 60_000],
  ['iryna@example.com', Number.NaN],
  ['iryna@example.com', undefined],
])(
  'invalid context %s / %s falls back without address or resend',
  (email, deadline) => {
    setRecoveryRequestContext({ email, deadline });
    renderPage(vi.fn());
    expect(screen.queryByText(/@example\.com/)).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Надіслати ще раз' }),
    ).toBeNull();
  },
);

test('fallback actions navigate to request form and login', () => {
  const { unmount } = renderPage(vi.fn());
  fireEvent.click(
    screen.getByRole('link', { name: 'Заповнити форму відновлення' }),
  );
  expect(screen.getByTestId('forgot')).toBeTruthy();
  unmount();

  renderPage(vi.fn());
  fireEvent.click(screen.getByRole('link', { name: 'Повернутися до входу' }));
  expect(screen.getByTestId('login')).toBeTruthy();
});
