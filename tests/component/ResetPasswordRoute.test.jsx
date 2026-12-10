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
import PasswordChanged from '../../src/pages/auth/PasswordChanged.jsx';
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

function BackProbe() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      Back probe
    </button>
  );
}

function renderRoute(verifyRecoveryLink, path, options = {}) {
  const resetPassword =
    options.resetPassword ?? vi.fn().mockResolvedValue(undefined);
  const request = {
    createAuthEndpoints: () => ({ verifyRecoveryLink }),
  };
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext value={{ request, resetPassword }}>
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
            <Route path="/reset-password/done" element={<PasswordChanged />} />
          </Routes>
        </main>
        <LocationProbe />
        <SwitchProbe />
        <BackProbe />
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
  expect(screen.getByText(/Для акаунта e•••@example\.test/)).toBeTruthy();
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
  expect(screen.getByText(/Для акаунта e•••@example\.test/)).toBeTruthy();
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
  expect(screen.queryByText(/Для акаунта e•••@example\.test/)).toBeNull();
  expect(screen.getByText('Перевіряємо посилання…')).toBeTruthy();
  await act(async () => {
    second.resolve({ accountHint: 'o•••@example.test' });
  });
  await screen.findByRole('heading', { name: 'Новий пароль' });
  expect(screen.getByText(/Для акаунта o•••@example\.test/)).toBeTruthy();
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

const goodPassword = 'a👍b c!dé';

async function renderVerifiedForm(options = {}) {
  const verifyRecoveryLink = vi.fn().mockResolvedValue({ accountHint: hint });
  const rendered = renderRoute(
    verifyRecoveryLink,
    `/reset-password?token=${validToken}`,
    options,
  );
  await screen.findByRole('heading', { name: 'Новий пароль' });
  const newPassword = document.getElementById('new-password');
  const confirmation = document.getElementById('new-password-confirmation');
  expect(newPassword).toBeTruthy();
  expect(confirmation).toBeTruthy();
  return {
    ...rendered,
    newPassword,
    confirmation,
    submit: screen.getByRole('button', { name: 'Зберегти пароль' }),
  };
}

function expectRuleMet(label) {
  const item = screen.getByText(label).closest('li');
  expect(item.textContent).toContain(`${label} — виконано`);
  expect(item.textContent).not.toContain('не виконано');
}

function expectRuleUnmet(label) {
  const item = screen.getByText(label).closest('li');
  expect(item.textContent).toContain(`${label} — не виконано`);
}

test('verified token accepts a hint without a local prefix', async () => {
  const verifyRecoveryLink = vi
    .fn()
    .mockResolvedValue({ accountHint: '•••@example.com' });
  renderRoute(verifyRecoveryLink, `/reset-password?token=${validToken}`);
  await screen.findByRole('heading', { name: 'Новий пароль' });
  expect(screen.getByText(/Для акаунта •••@example\.com/)).toBeTruthy();
});

test.each([
  ['full address', 'irina.bondar@gmail.com'],
  ['uppercase masked hint', 'E•••@example.test'],
])(
  '%s hint is rejected without rendering the address or form',
  async (_label, accountHint) => {
    const resetPassword = vi.fn();
    const verifyRecoveryLink = vi.fn().mockResolvedValue({ accountHint });
    renderRoute(verifyRecoveryLink, `/reset-password?token=${validToken}`, {
      resetPassword,
    });
    await screen.findByRole('heading', {
      name: 'Не вдалося перевірити посилання',
    });
    expect(screen.queryByRole('heading', { name: 'Новий пароль' })).toBeNull();
    expect(
      screen.queryByText(
        new RegExp(accountHint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
      ),
    ).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(resetPassword).not.toHaveBeenCalled();
  },
);

test('visibility toggles are independent and fields start masked', async () => {
  const { newPassword, confirmation } = await renderVerifiedForm();
  expect(newPassword.getAttribute('type')).toBe('password');
  expect(confirmation.getAttribute('type')).toBe('password');
  fireEvent.click(
    screen.getByRole('button', { name: 'Показати новий пароль' }),
  );
  expect(newPassword.getAttribute('type')).toBe('text');
  expect(confirmation.getAttribute('type')).toBe('password');
  fireEvent.click(
    screen.getByRole('button', { name: 'Показати підтвердження пароля' }),
  );
  expect(confirmation.getAttribute('type')).toBe('text');
  fireEvent.click(
    screen.getByRole('button', { name: 'Приховати новий пароль' }),
  );
  expect(newPassword.getAttribute('type')).toBe('password');
  expect(confirmation.getAttribute('type')).toBe('text');
  fireEvent.click(
    screen.getByRole('button', { name: 'Приховати підтвердження пароля' }),
  );
  expect(confirmation.getAttribute('type')).toBe('password');
});

test('live rules start unmet and update only when truly satisfied', async () => {
  const { newPassword, confirmation } = await renderVerifiedForm();
  for (const label of [
    'Щонайменше 8 символів',
    'Не складається лише з цифр',
    'Не складається лише з пробільних символів',
    'Паролі збігаються',
  ]) {
    expectRuleUnmet(label);
  }
  fireEvent.change(newPassword, { target: { value: goodPassword } });
  expectRuleMet('Щонайменше 8 символів');
  expectRuleMet('Не складається лише з цифр');
  expectRuleMet('Не складається лише з пробільних символів');
  expectRuleUnmet('Паролі збігаються');
  fireEvent.change(confirmation, { target: { value: goodPassword } });
  expectRuleMet('Паролі збігаються');
  fireEvent.change(confirmation, { target: { value: `${goodPassword}x` } });
  expectRuleUnmet('Паролі збігаються');
});

test.each([
  {
    label: 'emoji below the code point minimum',
    password: '😀'.repeat(7),
    confirmation: '😀'.repeat(7),
    field: 'password',
    message: 'Значення закоротке.',
  },
  {
    label: 'non-ASCII decimal digits only',
    password: '١٢٣٤٥٦٧٨',
    confirmation: '١٢٣٤٥٦٧٨',
    field: 'password',
    message: 'Пароль не може складатися лише з цифр.',
  },
  {
    label: 'whitespace only',
    password: '        ',
    confirmation: '        ',
    field: 'password',
    message: 'Пароль не може складатися лише з пробільних символів.',
  },
  {
    label: 'NFC password versus NFD confirmation',
    password: 'é'.repeat(8),
    confirmation: 'e\u0301'.repeat(8),
    field: 'passwordConfirmation',
    message: 'Паролі не збігаються.',
  },
])(
  'client validation rejects $label without calling the endpoint',
  async ({ password, confirmation, field, message }) => {
    const resetPassword = vi.fn();
    const { newPassword, submit } = await renderVerifiedForm({ resetPassword });
    const confirmationInput = document.getElementById(
      'new-password-confirmation',
    );
    fireEvent.change(newPassword, { target: { value: password } });
    fireEvent.change(confirmationInput, {
      target: { value: confirmation },
    });
    fireEvent.click(submit);
    const input = field === 'password' ? newPassword : confirmationInput;
    expect(resetPassword).not.toHaveBeenCalled();
    expect(await screen.findByText(message)).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(input);
  },
);

test.each([
  { label: 'eight code points including astral symbols', value: goodPassword },
  { label: 'trailing space as an exact character', value: '12345678 ' },
])('exact $label value is sent unchanged on success', async ({ value }) => {
  const resetPassword = vi.fn().mockResolvedValue(undefined);
  const { newPassword, confirmation, submit } = await renderVerifiedForm({
    resetPassword,
  });
  fireEvent.change(newPassword, { target: { value } });
  fireEvent.change(confirmation, { target: { value } });
  fireEvent.click(submit);
  await screen.findByRole('heading', { name: 'Пароль змінено' });
  expect(resetPassword).toHaveBeenCalledTimes(1);
  expect(resetPassword).toHaveBeenCalledWith(
    { token: validToken, password: value, passwordConfirmation: value },
    { signal: expect.any(globalThis.AbortSignal) },
  );
  expect(screen.getByTestId('location').textContent).toBe(
    '/reset-password/done',
  );
});

test('server 422 errors map to their fields and values are retained', async () => {
  const resetPassword = vi.fn().mockRejectedValue(
    new ApiError('http', 'Перевірте введені дані.', {
      status: 422,
      code: 'VALIDATION_FAILED',
      fieldErrors: {
        password: ['Значення закоротке.'],
        passwordConfirmation: ['Паролі не збігаються.'],
      },
    }),
  );
  const { newPassword, confirmation, submit } = await renderVerifiedForm({
    resetPassword,
  });
  fireEvent.change(newPassword, { target: { value: goodPassword } });
  fireEvent.change(confirmation, { target: { value: goodPassword } });
  fireEvent.click(submit);
  expect(await screen.findByText('Значення закоротке.')).toBeTruthy();
  expect(screen.getByText('Паролі не збігаються.')).toBeTruthy();
  expect(newPassword.getAttribute('aria-invalid')).toBe('true');
  expect(confirmation.getAttribute('aria-invalid')).toBe('true');
  expect(newPassword.value).toBe(goodPassword);
  expect(confirmation.value).toBe(goodPassword);
  expect(resetPassword).toHaveBeenCalledTimes(1);
});

test('duplicate submit during a pending save calls the endpoint once', async () => {
  const pending = deferred();
  const resetPassword = vi.fn().mockReturnValue(pending.promise);
  const { newPassword, confirmation, submit } = await renderVerifiedForm({
    resetPassword,
  });
  fireEvent.change(newPassword, { target: { value: goodPassword } });
  fireEvent.change(confirmation, { target: { value: goodPassword } });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(resetPassword).toHaveBeenCalledTimes(1);
  await act(async () => {
    pending.resolve(undefined);
  });
  await screen.findByRole('heading', { name: 'Пароль змінено' });
});

test('ambiguous save failure retains values for manual retry and success replaces history', async () => {
  const resetPassword = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(undefined);
  const { newPassword, confirmation, submit } = await renderVerifiedForm({
    resetPassword,
  });
  fireEvent.change(newPassword, { target: { value: goodPassword } });
  fireEvent.change(confirmation, { target: { value: goodPassword } });
  fireEvent.click(submit);
  expect(
    await screen.findByText('Не вдалося надіслати запит. Спробуйте ще раз.'),
  ).toBeTruthy();
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Пароль змінено' })).toBeNull();
  expect(newPassword.value).toBe(goodPassword);
  expect(confirmation.value).toBe(goodPassword);
  expect(resetPassword).toHaveBeenCalledTimes(1);
  fireEvent.click(submit);
  await screen.findByRole('heading', { name: 'Пароль змінено' });
  expect(screen.getByTestId('location').textContent).toBe(
    '/reset-password/done',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Back probe' }));
  expect(screen.getByTestId('location').textContent).toBe(
    '/reset-password/done',
  );
  expect(screen.queryByRole('heading', { name: 'Новий пароль' })).toBeNull();
});

test('token becoming unusable during save clears passwords and shows the invalid link on the same route', async () => {
  const resetPassword = vi.fn().mockRejectedValue(
    new ApiError('http', 'Посилання недійсне. Запитайте нове посилання.', {
      status: 410,
      code: 'RECOVERY_LINK_UNUSABLE',
    }),
  );
  const { newPassword, confirmation, submit } = await renderVerifiedForm({
    resetPassword,
  });
  fireEvent.change(newPassword, { target: { value: goodPassword } });
  fireEvent.change(confirmation, { target: { value: goodPassword } });
  fireEvent.click(submit);
  await screen.findByRole('heading', { name: 'Посилання недійсне' });
  expectInvalidView();
  expect(screen.getByTestId('location').textContent).toBe(
    `/reset-password?token=${validToken}`,
  );
  expectTokenHidden(validToken);
});

test('detaching during save aborts the request without navigating', async () => {
  const pending = deferred();
  const resetPassword = vi.fn().mockReturnValue(pending.promise);
  const { unmount, newPassword, confirmation, submit } =
    await renderVerifiedForm({
      resetPassword,
    });
  fireEvent.change(newPassword, { target: { value: goodPassword } });
  fireEvent.change(confirmation, { target: { value: goodPassword } });
  fireEvent.click(submit);
  expect(resetPassword).toHaveBeenCalledTimes(1);
  const signal = resetPassword.mock.calls[0][1].signal;
  unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => {
    pending.resolve(undefined);
  });
});
