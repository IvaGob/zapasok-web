import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { StrictMode } from 'react';
import { Link, MemoryRouter, useNavigate } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import { useAuth } from '../../src/auth/useAuth.js';
import AppRouter from '../../src/routing/AppRouter.jsx';
import {
  discoveryPath,
  discoveryResponse,
  sessionResponse,
  unavailableDiscovery,
} from '../fixtures/discovery.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function SessionProbe() {
  const { account, discoverSession, invalidateSession } = useAuth();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="Account">{account?.username}</output>
      <Link to="/forgot-password">Public page</Link>
      <Link to="/purchase">Protected page</Link>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
      <button
        type="button"
        onClick={() => {
          discoverSession();
          discoverSession();
        }}
      >
        Check twice
      </button>
      <button type="button" onClick={invalidateSession}>
        Invalidate
      </button>
    </>
  );
}

function renderProtected(fetchImpl) {
  vi.stubGlobal('fetch', fetchImpl);
  render(
    <StrictMode>
      <AuthProvider>
        <MemoryRouter initialEntries={['/forgot-password', '/purchase']}>
          <AppRouter />
          <SessionProbe />
        </MemoryRouter>
      </AuthProvider>
    </StrictMode>,
  );
}

function expectClosed() {
  expect(screen.queryByRole('heading', { name: 'Закупівля' })).toBeNull();
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(screen.getByLabelText('Account').textContent).toBe('');
}

test('deduplicates pending discovery and publishes only the validated owner', async () => {
  const { promise, resolve } = Promise.withResolvers();
  const fetchImpl = vi.fn(() => promise);
  const writeStorage = vi.spyOn(
    document.defaultView.Storage.prototype,
    'setItem',
  );
  renderProtected(fetchImpl);

  expect(screen.getByText('Перевіряємо сеанс…')).toBeTruthy();
  expectClosed();
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: 'Check twice' }));
  expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(
    discoveryPath,
    expect.objectContaining({
      method: 'GET',
      credentials: 'include',
    }),
  );
  await act(async () => resolve(sessionResponse('Owner')));
  expect(screen.getByRole('heading', { name: 'Закупівля' })).toBeTruthy();
  expect(screen.getByLabelText('Account').textContent).toBe('ira.fixture');
  expect(writeStorage).not.toHaveBeenCalled();
});

test('authoritative absence replaces the protected history entry', async () => {
  renderProtected(vi.fn(async () => sessionResponse()));
  await screen.findByRole('heading', { name: 'Вхід' });
  expectClosed();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await screen.findByRole('heading', { name: 'Забули пароль' });
});

test.each([
  [
    'transport',
    'Не вдалося з’єднатися із сервісом.',
    async () => {
      throw new TypeError('Offline');
    },
  ],
  [
    'service unavailable',
    'Сервіс тимчасово недоступний.',
    async () =>
      new globalThis.Response(unavailableDiscovery.body, unavailableDiscovery),
  ],
  [
    'malformed outage',
    'Отримано неочікувану відповідь.',
    async () => new globalThis.Response(null, { status: 503 }),
  ],
  [
    'outage with a wrong media type',
    'Отримано неочікувану відповідь.',
    async () =>
      new globalThis.Response(unavailableDiscovery.body, {
        status: 503,
        headers: {
          ...unavailableDiscovery.headers,
          'Content-Type': 'application/json',
        },
      }),
  ],
  [
    'outage without a cache policy',
    'Отримано неочікувану відповідь.',
    async () =>
      new globalThis.Response(unavailableDiscovery.body, {
        status: 503,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
  ],
  [
    'invalid role',
    'Отримано неочікувану відповідь.',
    async () => sessionResponse('Admin'),
  ],
  [
    'unrecognized 401',
    'Отримано неочікувану відповідь.',
    async () => new globalThis.Response(null, { status: 401 }),
  ],
  [
    'malformed session absence',
    'Отримано неочікувану відповідь.',
    async () =>
      new globalThis.Response(discoveryResponse().body, {
        status: 401,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }),
  ],
])(
  '%s failure closes the shell and allows protected retry',
  async (_name, feedback, fail) => {
    const retry = Promise.withResolvers();
    const fetchImpl = vi
      .fn()
      .mockImplementationOnce(fail)
      .mockReturnValueOnce(retry.promise);
    renderProtected(fetchImpl);
    await screen.findByText(feedback);
    expectClosed();
    expect(screen.queryByRole('heading', { name: 'Вхід' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Public page' }));
    await screen.findByRole('heading', { name: 'Забули пароль' });
    fireEvent.click(screen.getByRole('link', { name: 'Protected page' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Спробувати ще раз' }),
    );
    expect(screen.getByText('Перевіряємо сеанс…')).toBeTruthy();
    expectClosed();
    await act(async () => retry.resolve(sessionResponse('Employee')));
    await screen.findByRole('heading', { name: 'Сьогодні' });
    expect(screen.queryByRole('link', { name: 'Закупівля' })).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  },
);

test('invalidation aborts discovery and rejects a late successful response', async () => {
  const pending = Promise.withResolvers();
  const fetchImpl = vi.fn(() => pending.promise);
  renderProtected(fetchImpl);
  await act(async () => {});
  const [, { signal }] = fetchImpl.mock.calls[0];
  fireEvent.click(screen.getByRole('button', { name: 'Invalidate' }));
  await screen.findByRole('heading', { name: 'Вхід' });
  expect(signal.aborted).toBe(true);
  await act(async () => pending.resolve(sessionResponse('Owner')));
  expectClosed();
});

test('restoration aborts discovery during decoding and uses a fresh result', async () => {
  const body = Promise.withResolvers();
  const stale = sessionResponse('Owner');
  const decode = vi.spyOn(stale, 'arrayBuffer').mockReturnValue(body.promise);
  const fresh = Promise.withResolvers();
  const fetchImpl = vi
    .fn()
    .mockResolvedValueOnce(stale)
    .mockReturnValueOnce(fresh.promise);
  renderProtected(fetchImpl);
  await act(async () => {});
  expect(decode).toHaveBeenCalledOnce();

  const event = new globalThis.Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: true });
  fireEvent(globalThis, event);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  expect(fetchImpl.mock.calls[0][1].signal.aborted).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Check twice' }));
  expect(fetchImpl).toHaveBeenCalledTimes(2);

  await act(async () => {
    body.resolve(await sessionResponse('Owner').arrayBuffer());
  });
  expectClosed();
  expect(screen.getByText('Перевіряємо сеанс…')).toBeTruthy();
  await act(async () => fresh.resolve(sessionResponse('Employee')));
  await screen.findByRole('heading', { name: 'Сьогодні' });
  expect(screen.queryByRole('link', { name: 'Закупівля' })).toBeNull();
});
