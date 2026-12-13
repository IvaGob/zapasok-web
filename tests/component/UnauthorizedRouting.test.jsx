import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { useState } from 'react';
import { Link, MemoryRouter, useLocation, useNavigate } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import { useAuth } from '../../src/auth/useAuth.js';
import AppRouter from '../../src/routing/AppRouter.jsx';

import {
  discoveryPath,
  sessionResponse,
  todayPath,
  todayResponse,
} from '../fixtures/discovery.js';

vi.mock('../../src/pages/RoutePlaceholder.jsx', async (importOriginal) => {
  const { default: RoutePlaceholder } = await importOriginal();

  return {
    default: function FixturePlaceholder(props) {
      return (
        <>
          <RoutePlaceholder {...props} />
          <RequestProbe />
        </>
      );
    },
  };
});

vi.mock('../../src/pages/auth/PasswordChanged.jsx', async (importOriginal) => {
  const { default: PasswordChanged } = await importOriginal();

  return {
    default: function FixturePasswordChanged() {
      return (
        <>
          <PasswordChanged />
          <RequestProbe />
        </>
      );
    },
  };
});

// T003 (006-shift-closing) replaced the '/shift' placeholder with
// ShiftClosePage, which owns its own requests. Stub the page with the
// probe (and no fetch of its own) so this suite keeps exercising '/shift'.
vi.mock('../../src/pages/ShiftClosePage.jsx', () => ({
  default: function FixtureShiftClosePage() {
    return (
      <>
        <h1>Закриття зміни</h1>
        <RequestProbe />
      </>
    );
  },
}));

// T001 (009-suppliers-administration) replaced the '/suppliers'
// placeholder with SuppliersAdminPage, which owns its own requests.
// Stub the page with the probe (and no fetch of its own) so this suite
// keeps exercising '/suppliers'.
vi.mock('../../src/pages/SuppliersAdminPage.jsx', () => ({
  default: function FixtureSuppliersAdminPage() {
    return (
      <>
        <h1>Постачальники</h1>
        <RequestProbe />
      </>
    );
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function RequestProbe() {
  const { request } = useAuth();
  const [status, setStatus] = useState(0);
  const [controller] = useState(() => new globalThis.AbortController());

  async function send() {
    try {
      await request('https://fixture.invalid/example', {
        signal: controller.signal,
      });
    } catch (error) {
      if (error.name !== 'AbortError') setStatus(error.status);
    }
  }

  return (
    <>
      <button type="button" onClick={send}>
        Send fixture request
      </button>
      <button type="button" onClick={() => controller.abort()}>
        Cancel fixture request
      </button>
      <output aria-label="HTTP status">{status}</output>
    </>
  );
}

function BoundaryProbe() {
  const { role } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  return (
    <>
      <output aria-label="Session">{role ?? 'Anonymous'}</output>
      <output aria-label="Route">{pathname}</output>
      <Link to="/shift">Open protected route</Link>
      <Link to="/forgot-password">Open public route</Link>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
    </>
  );
}

async function renderRoute(path, status) {
  const fetchImpl = vi.fn(async (url) => {
    if (url === discoveryPath) return sessionResponse('Owner');
    if (url === todayPath) return todayResponse();
    return new globalThis.Response(null, { status });
  });
  vi.stubGlobal('fetch', fetchImpl);
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <BoundaryProbe />
        <AppRouter />
      </MemoryRouter>
    </AuthProvider>,
  );
  await screen.findByText('Owner');
  fetchImpl.mockClear();
  return fetchImpl;
}

function sendRequest() {
  fireEvent.click(screen.getByRole('button', { name: 'Send fixture request' }));
}

test('repeated 401s across the login redirect clear the session and leave login usable', async () => {
  const lateResponse = Promise.withResolvers();
  const fetchImpl = await renderRoute('/suppliers', 401);
  fetchImpl.mockImplementationOnce(() => lateResponse.promise);
  sendRequest();
  sendRequest();

  await screen.findByRole('heading', { name: 'Вхід' });
  expect(screen.getByLabelText('Route').textContent).toBe('/login');
  expect(screen.getByLabelText('Session').textContent).toBe('Anonymous');

  // A second protected request can still be in flight when login renders.
  await act(async () => {
    lateResponse.resolve(new globalThis.Response(null, { status: 401 }));
  });
  fetchImpl.mockImplementationOnce(
    async () =>
      new globalThis.Response(JSON.stringify({ token: 'fixture-proof' }), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }),
  );
  fetchImpl.mockImplementationOnce(
    async () =>
      new globalThis.Response(
        JSON.stringify({
          type: 'about:blank',
          title: 'Fixture',
          status: 401,
          code: 'INVALID_CREDENTIALS',
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
  );
  fireEvent.change(screen.getByLabelText('Логін'), {
    target: { value: 'fixture' },
  });
  fireEvent.change(screen.getByLabelText('Пароль', { exact: true }), {
    target: { value: 'fixture' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Увійти' }));
  await screen.findByText('Неправильне ім’я користувача або пароль.');
  expect(fetchImpl).toHaveBeenCalledTimes(4);
  expect(screen.getByLabelText('Route').textContent).toBe('/login');
  expect(screen.getByLabelText('Session').textContent).toBe('Anonymous');

  fireEvent.click(screen.getByRole('link', { name: 'Open protected route' }));
  await screen.findByRole('heading', { name: 'Вхід' });
  expect(screen.getByLabelText('Route').textContent).toBe('/login');
});

test('repeated public 401s keep the current route usable and preserve the session', async () => {
  // T016 replaced the '/forgot-password' placeholder with the real page,
  // whose own form drives requests through the bound auth endpoints rather
  // than the fixture probe. Exercise the same repeated-public-401 invariant
  // on '/reset-password/done', whose mocked page keeps the probe button
  // available. T019 replaced '/reset-password' with the real verification
  // boundary, which owns its own requests. T002 (004-stock-management)
  // replaced the '/stock' placeholder with StockPage, which owns its
  // own requests, so the probe exercised '/receive' instead. T003
  // (005-stock-receiving) replaced the '/receive' placeholder with
  // ReceivePage, which owns its own requests, so the probe now
  // exercises '/shift' instead. T001 (008-products-administration)
  // replaced the '/products' placeholder with ProductsAdminPage, which
  // owns its own requests, so the remaining probes now exercise
  // '/suppliers' instead.
  const fetchImpl = await renderRoute('/reset-password/done', 401);
  sendRequest();
  await screen.findByText('401');
  sendRequest();
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  // Flush the second response before checking route and session state.
  await act(async () => {});

  expect(screen.getByLabelText('Route').textContent).toBe(
    '/reset-password/done',
  );
  expect(screen.getByLabelText('Session').textContent).toBe('Owner');
  fireEvent.click(screen.getByRole('link', { name: 'Open protected route' }));
  await screen.findByRole('heading', { name: 'Закриття зміни' });
});

test('a protected 403 reaches the caller and preserves the session', async () => {
  await renderRoute('/shift', 403);
  sendRequest();

  await screen.findByText('403');
  expect(screen.getByLabelText('Route').textContent).toBe('/shift');
  expect(screen.getByLabelText('Session').textContent).toBe('Owner');
  expect(screen.getByRole('heading', { name: 'Закриття зміни' })).toBeTruthy();
});

function showPage(persisted) {
  const event = new globalThis.Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: persisted });
  fireEvent(globalThis, event);
}

test('normal Back and non-persisted pageshow keep the current session', async () => {
  const fetchImpl = await renderRoute('/suppliers', 401);
  fireEvent.click(screen.getByRole('link', { name: 'Open public route' }));
  await screen.findByRole('heading', { name: 'Відновлення пароля' });
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await screen.findByRole('heading', { name: 'Постачальники' });
  showPage(false);
  expect(screen.getByRole('heading', { name: 'Постачальники' })).toBeTruthy();
  expect(fetchImpl).not.toHaveBeenCalled();
});

test('a public page restored from bfcache revalidates before Back opens a protected route', async () => {
  const fetchImpl = await renderRoute('/suppliers', 401);
  const restored = Promise.withResolvers();
  fetchImpl.mockReturnValueOnce(restored.promise);
  fireEvent.click(screen.getByRole('link', { name: 'Open public route' }));
  await screen.findByRole('heading', { name: 'Відновлення пароля' });

  showPage(true);
  expect(
    screen.getByRole('heading', { name: 'Відновлення пароля' }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByLabelText('Route').textContent).toBe('/suppliers');
  expect(screen.queryByRole('heading', { name: 'Постачальники' })).toBeNull();
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(
    discoveryPath,
    expect.anything(),
  );

  await act(async () => restored.resolve(sessionResponse('Employee')));
  await screen.findByRole('heading', { name: 'Сьогодні' });
  expect(screen.getByLabelText('Session').textContent).toBe('Employee');
});

test('persisted pageshow withholds protected content until session absence is resolved', async () => {
  const fetchImpl = await renderRoute('/shift', 401);
  const restored = Promise.withResolvers();
  fetchImpl.mockReturnValueOnce(restored.promise);

  showPage(true);
  expect(screen.getByLabelText('Route').textContent).toBe('/shift');
  expect(within(screen.getByRole('main')).getByRole('status').textContent).toBe(
    'Перевіряємо сеанс…',
  );
  expect(screen.queryByRole('heading', { name: 'Закриття зміни' })).toBeNull();
  expect(screen.queryByRole('navigation')).toBeNull();
  await act(async () => restored.resolve(sessionResponse()));
  await screen.findByRole('heading', { name: 'Вхід' });
});

test.each(['headers', 'body'])(
  'a stale protected 401 delayed at %s preserves the restored session',
  async (boundary) => {
    const fetchImpl = await renderRoute('/shift', 401);
    const delayed = Promise.withResolvers();
    const response = new globalThis.Response('{}', {
      status: 401,
      headers: { 'Content-Type': 'application/problem+json' },
    });
    const decode = vi.spyOn(response, 'text').mockReturnValue(delayed.promise);
    fetchImpl.mockReturnValueOnce(
      boundary === 'headers' ? delayed.promise : Promise.resolve(response),
    );
    sendRequest();
    await act(async () => {});
    const { signal } = fetchImpl.mock.calls[0][1];
    expect(signal.aborted).toBe(false);
    if (boundary === 'body') {
      expect(decode).toHaveBeenCalledOnce();
      expect(screen.getByLabelText('Session').textContent).toBe('Owner');
    }

    fetchImpl.mockResolvedValueOnce(sessionResponse('Employee'));
    showPage(true);
    expect(signal.aborted).toBe(true);
    await screen.findByText('Employee');
    await act(async () => {
      if (boundary === 'headers') {
        decode.mockResolvedValue('{}');
        delayed.resolve(response);
      } else {
        delayed.resolve('{}');
      }
    });
    expect(screen.getByLabelText('Route').textContent).toBe('/shift');
    expect(screen.getByLabelText('Session').textContent).toBe('Employee');
  },
);

test('a protected 401 cancelled during body decoding preserves the session', async () => {
  const fetchImpl = await renderRoute('/shift', 401);
  const body = Promise.withResolvers();
  const response = new globalThis.Response('{}', {
    status: 401,
    headers: { 'Content-Type': 'application/problem+json' },
  });
  const decode = vi.spyOn(response, 'text').mockReturnValue(body.promise);
  fetchImpl.mockResolvedValueOnce(response);

  sendRequest();
  await act(async () => {});
  expect(decode).toHaveBeenCalledOnce();
  fireEvent.click(
    screen.getByRole('button', { name: 'Cancel fixture request' }),
  );
  expect(fetchImpl.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => body.resolve('{}'));

  expect(screen.getByLabelText('Session').textContent).toBe('Owner');
  expect(screen.getByLabelText('Route').textContent).toBe('/shift');
  expect(screen.getByLabelText('HTTP status').textContent).toBe('0');
});
