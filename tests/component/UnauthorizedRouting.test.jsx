import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { useState } from 'react';
import { Link, MemoryRouter, useLocation } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import { useAuth } from '../../src/auth/useAuth.js';
import AppRouter from '../../src/routing/AppRouter.jsx';

import { discoveryPath, sessionResponse } from '../fixtures/discovery.js';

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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function RequestProbe() {
  const { request } = useAuth();
  const [status, setStatus] = useState(0);

  async function send() {
    try {
      await request('https://fixture.invalid/example');
    } catch (error) {
      setStatus(error.status);
    }
  }

  return (
    <>
      <button type="button" onClick={send}>
        Send fixture request
      </button>
      <output aria-label="HTTP status">{status}</output>
    </>
  );
}

function BoundaryProbe() {
  const { role } = useAuth();
  const { pathname } = useLocation();

  return (
    <>
      <output aria-label="Session">{role ?? 'Anonymous'}</output>
      <output aria-label="Route">{pathname}</output>
      <Link to="/stock">Open protected route</Link>
    </>
  );
}

async function renderRoute(path, status) {
  const fetchImpl = vi.fn(async (url) =>
    url === discoveryPath
      ? sessionResponse('Owner')
      : new globalThis.Response(null, { status }),
  );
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
  const fetchImpl = await renderRoute('/products', 401);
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
  sendRequest();
  await screen.findByText('401');
  expect(fetchImpl).toHaveBeenCalledTimes(3);
  expect(screen.getByLabelText('Route').textContent).toBe('/login');
  expect(screen.getByLabelText('Session').textContent).toBe('Anonymous');

  fireEvent.click(screen.getByRole('link', { name: 'Open protected route' }));
  await screen.findByRole('heading', { name: 'Вхід' });
  expect(screen.getByLabelText('Route').textContent).toBe('/login');
});

test('repeated public 401s keep the current route usable and preserve the session', async () => {
  const fetchImpl = await renderRoute('/forgot-password', 401);
  sendRequest();
  await screen.findByText('401');
  sendRequest();
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  // Flush the second response before checking route and session state.
  await act(async () => {});

  expect(screen.getByLabelText('Route').textContent).toBe('/forgot-password');
  expect(screen.getByLabelText('Session').textContent).toBe('Owner');
  fireEvent.click(screen.getByRole('link', { name: 'Open protected route' }));
  await screen.findByRole('heading', { name: 'Склад' });
});

test('a protected 403 reaches the caller and preserves the session', async () => {
  await renderRoute('/stock', 403);
  sendRequest();

  await screen.findByText('403');
  expect(screen.getByLabelText('Route').textContent).toBe('/stock');
  expect(screen.getByLabelText('Session').textContent).toBe('Owner');
  expect(screen.getByRole('heading', { name: 'Склад' })).toBeTruthy();
});
