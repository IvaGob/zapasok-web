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
import ForgotPassword from '../../src/pages/auth/ForgotPassword.jsx';
import {
  clearRecoveryRequestContext,
  getRecoveryRequestContext,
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
    <MemoryRouter initialEntries={['/forgot-password']}>
      <AuthContext value={{ request }}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route
            path="/forgot-password/sent"
            element={<output data-testid="sent">sent</output>}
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
  return { ...view, email: screen.getByLabelText('Електронна пошта') };
}

async function submitEmail(email, value) {
  fireEvent.change(email, { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати посилання' }));
}

test('missing input shows recognized feedback without a request and focuses the field', async () => {
  const requestPasswordRecovery = vi.fn();
  const { email } = renderPage(requestPasswordRecovery);
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати посилання' }));

  const error = await screen.findByText('Заповніть це поле.');
  expect(requestPasswordRecovery).not.toHaveBeenCalled();
  expect(email.getAttribute('aria-invalid')).toBe('true');
  expect(email.getAttribute('aria-describedby')).toBe(error.id);
  expect(document.activeElement).toBe(email);
});

test('whitespace-only input is treated as missing without a request', async () => {
  const requestPasswordRecovery = vi.fn();
  const { email } = renderPage(requestPasswordRecovery);
  await submitEmail(email, '   ');

  await screen.findByText('Заповніть це поле.');
  expect(requestPasswordRecovery).not.toHaveBeenCalled();
  expect(email.getAttribute('aria-invalid')).toBe('true');
});

test.each(['not-an-email', 'a@b', 'a@@b.com', 'user@xn--mnchen-3ya.de'])(
  'malformed input %s shows format feedback without a request',
  async (value) => {
    const requestPasswordRecovery = vi.fn();
    const { email } = renderPage(requestPasswordRecovery);
    await submitEmail(email, value);

    const error = await screen.findByText('Перевірте формат введених даних.');
    expect(requestPasswordRecovery).not.toHaveBeenCalled();
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe(error.id);
    expect(document.activeElement).toBe(email);
  },
);

test('accepted request stores only in-memory context and navigates without router state or persisted storage', async () => {
  const requestPasswordRecovery = vi
    .fn()
    .mockResolvedValue({ retryAfterSeconds: 60 });
  const { email } = renderPage(requestPasswordRecovery);
  const before = globalThis.Date.now();
  await submitEmail(email, '  iryna@gmail.com  ');

  await screen.findByTestId('sent');
  expect(requestPasswordRecovery).toHaveBeenCalledExactlyOnceWith(
    { email: 'iryna@gmail.com' },
    { signal: expect.any(globalThis.AbortSignal) },
  );
  const context = getRecoveryRequestContext();
  expect(context.email).toBe('iryna@gmail.com');
  expect(context.deadline).toBeGreaterThanOrEqual(before + 60_000);
  expect(context.deadline).toBeLessThanOrEqual(globalThis.Date.now() + 60_000);
  expect(screen.getByTestId('location').textContent).toBe(
    '/forgot-password/sent:null',
  );
  expect(globalThis.localStorage.length).toBe(0);
  expect(globalThis.sessionStorage.length).toBe(0);
});

test('known and unknown accepted addresses share the same observable outcome', async () => {
  for (const value of ['known@example.com', 'unknown@example.org']) {
    const requestPasswordRecovery = vi
      .fn()
      .mockResolvedValue({ retryAfterSeconds: 60 });
    const { email, unmount } = renderPage(requestPasswordRecovery);
    await submitEmail(email, value);
    await screen.findByTestId('sent');
    expect(getRecoveryRequestContext().email).toBe(value);
    expect(screen.getByTestId('location').textContent).toBe(
      '/forgot-password/sent:null',
    );
    unmount();
    clearRecoveryRequestContext();
  }
});

test('recognized field feedback maps to the email field and stays on the form', async () => {
  const requestPasswordRecovery = vi.fn().mockRejectedValue(
    new ApiError('http', 'Перевірте введені дані.', {
      status: 422,
      fieldErrors: { email: ['Перевірте формат введених даних.'] },
    }),
  );
  const { email } = renderPage(requestPasswordRecovery);
  await submitEmail(email, 'iryna@gmail.com');

  const error = await screen.findByText('Перевірте формат введених даних.');
  expect(email.getAttribute('aria-invalid')).toBe('true');
  expect(email.getAttribute('aria-describedby')).toBe(error.id);
  expect(email.value).toBe('iryna@gmail.com');
  expect(screen.getByTestId('location').textContent).toBe(
    '/forgot-password:null',
  );
});

test('rate-limited response imposes a neutral cooldown, blocks duplicates, then allows retry', async () => {
  // Fake only the timer functions: the cooldown effect measures elapsed
  // time with performance.now(), so advancing fake timers alone never
  // expires it. Stub performance.now() with a manually advanced clock.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  let virtualNow = globalThis.performance.now();
  const performanceSpy = vi
    .spyOn(globalThis.performance, 'now')
    .mockImplementation(() => virtualNow);
  const requestPasswordRecovery = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError('http', 'Забагато спроб. Зачекайте та спробуйте ще раз.', {
        status: 429,
        retryAfterSeconds: 60,
      }),
    )
    .mockResolvedValueOnce({ retryAfterSeconds: 60 });
  const { email } = renderPage(requestPasswordRecovery);
  await submitEmail(email, 'iryna@gmail.com');
  // Flush the rejected promise inside act() so React commits the retry
  // state and the cooldown effect queues its timeout. advanceTimersByTimeAsync
  // alone runs before the effect schedules anything (0 pending timers).
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
  expect(
    screen.getByText('Забагато спроб. Спробуйте ще раз через 60 с.'),
  ).toBeTruthy();
  const button = screen.getByRole('button', { name: 'Надіслати посилання' });
  expect(button.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(button);
  expect(requestPasswordRecovery).toHaveBeenCalledTimes(1);

  virtualNow += 60_000;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
  performanceSpy.mockRestore();
  expect(screen.getByText('Тепер можна спробувати ще раз.')).toBeTruthy();
  expect(button.getAttribute('aria-disabled')).toBe('false');

  fireEvent.click(button);
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.getByTestId('sent')).toBeTruthy();
  expect(requestPasswordRecovery).toHaveBeenCalledTimes(2);
});

test('service failure keeps the address and allows an immediate retry', async () => {
  const requestPasswordRecovery = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError('http', 'Сервіс тимчасово недоступний. Спробуйте пізніше.', {
        status: 503,
      }),
    )
    .mockResolvedValueOnce({ retryAfterSeconds: 60 });
  const { email } = renderPage(requestPasswordRecovery);
  await submitEmail(email, 'iryna@gmail.com');

  await screen.findByText('Сервіс тимчасово недоступний. Спробуйте пізніше.');
  expect(email.value).toBe('iryna@gmail.com');

  fireEvent.click(screen.getByRole('button', { name: 'Надіслати посилання' }));
  await screen.findByTestId('sent');
  expect(requestPasswordRecovery).toHaveBeenCalledTimes(2);
});

test('duplicate submissions while pending issue exactly one request', async () => {
  const requestPasswordRecovery = vi.fn(() => new globalThis.Promise(() => {}));
  const { email } = renderPage(requestPasswordRecovery);
  await submitEmail(email, 'iryna@gmail.com');

  const button = screen.getByRole('button', { name: 'Надіслати посилання' });
  fireEvent.click(button);
  const form = button.closest('form');
  fireEvent.submit(form);
  expect(requestPasswordRecovery).toHaveBeenCalledExactlyOnceWith(
    { email: 'iryna@gmail.com' },
    { signal: expect.any(globalThis.AbortSignal) },
  );
  expect(button.getAttribute('aria-disabled')).toBe('true');
  expect(screen.getByRole('status').textContent).toBe('Надсилаємо посилання…');
});

test('a detached view aborts the attempt and does not navigate or publish feedback', async () => {
  let capturedSignal;
  const requestPasswordRecovery = vi.fn(
    (_body, { signal }) =>
      new globalThis.Promise((resolve, reject) => {
        capturedSignal = signal;
        signal.addEventListener('abort', () =>
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
        );
        globalThis.setTimeout(() => resolve({ retryAfterSeconds: 60 }), 10);
      }),
  );
  const { email, unmount } = renderPage(requestPasswordRecovery);
  await submitEmail(email, 'iryna@gmail.com');
  expect(requestPasswordRecovery).toHaveBeenCalledTimes(1);

  unmount();
  expect(capturedSignal.aborted).toBe(true);
  expect(getRecoveryRequestContext()).toBeNull();
});

test('top back and bottom return links navigate to login', async () => {
  const requestPasswordRecovery = vi.fn();
  renderPage(requestPasswordRecovery);

  fireEvent.click(screen.getByRole('link', { name: 'Вхід' }));
  expect(screen.getByTestId('location').textContent).toBe('/login:null');
  expect(screen.getByTestId('login')).toBeTruthy();
});

test('bottom return link navigates to login', () => {
  const requestPasswordRecovery = vi.fn();
  renderPage(requestPasswordRecovery);

  fireEvent.click(screen.getByRole('link', { name: 'Повернутися до входу' }));
  expect(screen.getByTestId('location').textContent).toBe('/login:null');
  expect(screen.getByTestId('login')).toBeTruthy();
});
