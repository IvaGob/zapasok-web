import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { StrictMode, useLayoutEffect } from 'react';
import { Link, MemoryRouter, useNavigate } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import { useAuth } from '../../src/auth/useAuth.js';
import AppRouter from '../../src/routing/AppRouter.jsx';
import {
  discoveryPath,
  discoveryResponse,
  sessionResponse,
  todayPath,
  todayResponse,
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
  await screen.findByRole('heading', { name: 'Відновлення пароля' });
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
      .mockImplementation(async (path) =>
        path === todayPath
          ? todayResponse()
          : Promise.reject(new Error(`Unexpected fetch: ${path}`)),
      )
      .mockImplementationOnce(fail)
      .mockReturnValueOnce(retry.promise);
    renderProtected(fetchImpl);
    await screen.findByText(feedback);
    expectClosed();
    expect(screen.queryByRole('heading', { name: 'Вхід' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Public page' }));
    await screen.findByRole('heading', { name: 'Відновлення пароля' });
    fireEvent.click(screen.getByRole('link', { name: 'Protected page' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Спробувати ще раз' }),
    );
    expect(screen.getByText('Перевіряємо сеанс…')).toBeTruthy();
    expectClosed();
    await act(async () => retry.resolve(sessionResponse('Employee')));
    await screen.findByRole('heading', { name: 'Сьогодні' });
    expect(screen.queryByRole('link', { name: 'Закупівля' })).toBeNull();
    expect(
      fetchImpl.mock.calls.filter(([url]) => url === discoveryPath),
    ).toHaveLength(2);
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

const credentials = { username: 'ira.fixture', password: ' synthetic Pass ' };
const loginPath = '/api/auth/login';
const logoutPath = '/api/auth/logout';
const resetPath = '/api/auth/recovery/reset';
const resetPayload = {
  token: 'A'.repeat(43),
  password: 'synthetic new password',
  passwordConfirmation: 'synthetic new password',
};

function renderSession(responses) {
  let auth;
  let proof = 0;
  const fetchImpl = vi.fn(async (path, options) => {
    if (path === '/api/auth/csrf' && !responses[path]) {
      return globalThis.Response.json({ token: 'fixture-proof-' + ++proof });
    }
    return responses[path](options);
  });
  vi.stubGlobal('fetch', fetchImpl);

  function Probe() {
    const session = useAuth();
    useLayoutEffect(() => {
      auth = session;
    }, [session]);
    return (
      <output aria-label="Identity">{session.role ?? session.phase}</output>
    );
  }

  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  return {
    auth: () => auth,
    requests: (path) =>
      fetchImpl.mock.calls
        .filter(([url]) => url === path)
        .map(([, options]) => options),
  };
}

function noContent() {
  return new globalThis.Response(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function unusableResetResponse() {
  return new globalThis.Response(
    JSON.stringify({
      type: 'about:blank',
      title: 'The recovery link is no longer usable.',
      status: 410,
      code: 'RECOVERY_LINK_UNUSABLE',
    }),
    {
      status: 410,
      headers: { 'Content-Type': 'application/problem+json; charset=utf-8' },
    },
  );
}

let routedAuth;

function RoutedAuthCapture() {
  const session = useAuth();
  useLayoutEffect(() => {
    routedAuth = session;
  }, [session]);
  return null;
}

test('serializes session changes, adopts the validated role and renews the CSRF proof', async () => {
  const login = Promise.withResolvers();
  const { auth, requests } = renderSession({
    [discoveryPath]: () => sessionResponse(),
    [loginPath]: () => login.promise,
    [logoutPath]: noContent,
  });
  await screen.findByText('anonymous');

  const signIn = auth().signIn(credentials);
  await expect(auth().signIn(credentials)).rejects.toHaveProperty(
    'name',
    'AbortError',
  );
  await expect(auth().signOut()).rejects.toHaveProperty('name', 'AbortError');
  expect(requests(logoutPath)).toHaveLength(0);
  expect(requests(loginPath)).toHaveLength(1);
  expect(JSON.parse(requests(loginPath)[0].body)).toEqual(credentials);
  expect(requests(loginPath)[0].headers.get('X-XSRF-TOKEN')).toBe(
    'fixture-proof-1',
  );

  await act(async () => {
    login.resolve(sessionResponse('Owner'));
    await signIn;
  });
  expect(screen.getByLabelText('Identity').textContent).toBe('Owner');

  await act(async () => auth().signOut());
  expect(requests(logoutPath)[0].headers.get('X-XSRF-TOKEN')).toBe(
    'fixture-proof-2',
  );
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
});

test('definitive session absence completes sign-out', async () => {
  const { auth } = renderSession({
    [discoveryPath]: () => sessionResponse('Employee'),
    [logoutPath]: () => sessionResponse(),
  });
  await screen.findByText('Employee');
  await act(async () => auth().signOut());
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
});

test.each([null, 'private'])(
  'sign-in cache policy %s preserves identity and allows retry',
  async (cachePolicy) => {
    const login = vi
      .fn()
      .mockImplementationOnce(() => {
        const response = sessionResponse('Owner');
        response.headers.delete('Cache-Control');
        if (cachePolicy) response.headers.set('Cache-Control', cachePolicy);
        return response;
      })
      .mockImplementation(() => sessionResponse('Owner'));
    const { auth } = renderSession({
      [discoveryPath]: () => sessionResponse('Employee'),
      [loginPath]: login,
    });
    await screen.findByText('Employee');

    await act(async () => {
      await expect(auth().signIn(credentials)).rejects.toMatchObject({
        kind: 'decode',
      });
    });
    expect(screen.getByLabelText('Identity').textContent).toBe('Employee');
    expect(login).toHaveBeenCalledTimes(1);

    await act(async () => auth().signIn(credentials));
    expect(screen.getByLabelText('Identity').textContent).toBe('Owner');
    expect(login).toHaveBeenCalledTimes(2);
  },
);

test.each([
  [
    'transport',
    () => {
      throw new TypeError('Offline');
    },
  ],
  ['server', () => new globalThis.Response(null, { status: 503 })],
  ['unexpected success status', () => globalThis.Response.json({})],
  [
    'malformed no-content response',
    () =>
      new globalThis.Response(null, {
        status: 204,
        headers: { 'Content-Length': '1', 'Cache-Control': 'no-store' },
      }),
  ],
  [
    '204 missing cache policy',
    () => new globalThis.Response(null, { status: 204 }),
  ],
  [
    '204 with incorrect cache policy',
    () =>
      new globalThis.Response(null, {
        status: 204,
        headers: { 'Cache-Control': 'private' },
      }),
  ],
  ['unrecognized 401', () => new globalThis.Response(null, { status: 401 })],
  ...[
    ['wrong media type', 'Content-Type', 'application/json'],
    ['missing cache policy', 'Cache-Control', null],
    ['missing session challenge', 'WWW-Authenticate', null],
  ].map(([name, header, value]) => [
    name,
    () => {
      const response = sessionResponse();
      if (value === null) response.headers.delete(header);
      else response.headers.set(header, value);
      return response;
    },
  ]),
  ['forbidden', () => new globalThis.Response(null, { status: 403 })],
])(
  '%s sign-out failure preserves access and allows retry',
  async (_name, fail) => {
    const logout = vi
      .fn()
      .mockImplementationOnce(fail)
      .mockImplementation(noContent);
    const { auth } = renderSession({
      [discoveryPath]: () => sessionResponse('Employee'),
      [logoutPath]: logout,
    });
    await screen.findByText('Employee');
    await act(async () => {
      await expect(auth().signOut()).rejects.toMatchObject({
        name: 'ApiError',
      });
    });
    expect(screen.getByLabelText('Identity').textContent).toBe('Employee');
    expect(logout).toHaveBeenCalledTimes(1);
    await act(async () => auth().signOut());
    expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
    expect(logout).toHaveBeenCalledTimes(2);
  },
);

test('missing-session problem during CSRF acquisition preserves access and allows logout retry', async () => {
  const csrf = vi
    .fn()
    .mockImplementationOnce(() => sessionResponse())
    .mockImplementation(() =>
      globalThis.Response.json({ token: 'fixture-retry-proof' }),
    );
  const { auth, requests } = renderSession({
    [discoveryPath]: () => sessionResponse('Employee'),
    '/api/auth/csrf': csrf,
    [logoutPath]: noContent,
  });
  await screen.findByText('Employee');
  await act(async () => {
    await expect(auth().signOut()).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    });
  });
  expect(requests(logoutPath)).toHaveLength(0);
  expect(screen.getByLabelText('Identity').textContent).toBe('Employee');

  await act(async () => auth().signOut());
  expect(csrf).toHaveBeenCalledTimes(2);
  expect(requests(logoutPath)).toHaveLength(1);
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
});

test('a failed sign-out leaves an independently confirmed session loss in effect', async () => {
  const logout = Promise.withResolvers();
  const { auth, requests } = renderSession({
    [discoveryPath]: vi
      .fn()
      .mockImplementationOnce(() => sessionResponse('Employee'))
      .mockImplementation(() => sessionResponse()),
    [logoutPath]: () => logout.promise,
  });
  await screen.findByText('Employee');
  const result = auth()
    .signOut()
    .catch((error) => error);
  await act(async () => {});
  expect(requests(logoutPath)).toHaveLength(1);
  await act(async () => auth().discoverSession());
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
  await act(async () => {
    logout.resolve(new globalThis.Response(null, { status: 503 }));
    expect(await result).toHaveProperty('status', 503);
  });
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
});

test('sign-in supersedes an older discovery and protected 401 suspended in decoding', async () => {
  const discoveryBody = Promise.withResolvers();
  const unauthorizedBody = Promise.withResolvers();
  const oldDiscovery = sessionResponse('Employee');
  const oldUnauthorized = sessionResponse();
  const decodeDiscovery = vi
    .spyOn(oldDiscovery, 'arrayBuffer')
    .mockReturnValue(discoveryBody.promise);
  const decodeUnauthorized = vi
    .spyOn(oldUnauthorized, 'text')
    .mockReturnValue(unauthorizedBody.promise);

  const { auth, requests } = renderSession({
    [discoveryPath]: () => oldDiscovery,
    [loginPath]: () => sessionResponse('Owner'),
    '/api/stock': () => oldUnauthorized,
  });
  await act(async () => {});
  let protectedResult;
  await act(async () => {
    protectedResult = auth()
      .protectedRequest('/api/stock')
      .catch((error) => error);
  });
  expect(decodeDiscovery).toHaveBeenCalledOnce();
  expect(decodeUnauthorized).toHaveBeenCalledOnce();

  await act(async () => auth().signIn(credentials));
  expect(screen.getByLabelText('Identity').textContent).toBe('Owner');
  expect(requests(discoveryPath)[0].signal.aborted).toBe(true);
  expect(requests('/api/stock')[0].signal.aborted).toBe(true);

  await act(async () => {
    discoveryBody.resolve(await sessionResponse('Employee').arrayBuffer());
    unauthorizedBody.resolve(await sessionResponse().text());
    expect(await protectedResult).toHaveProperty('name', 'AbortError');
  });
  expect(screen.getByLabelText('Identity').textContent).toBe('Owner');
});

test.each([
  ['signIn', loginPath, 'anonymous', 'Owner', () => sessionResponse('Owner')],
  ['signOut', logoutPath, 'Employee', 'anonymous', noContent],
])(
  'a detached %s view cannot publish success while the provider reconciles',
  async (action, path, initial, final, confirm) => {
    const mutation = Promise.withResolvers();
    const { auth, requests } = renderSession({
      [discoveryPath]: () =>
        sessionResponse(initial === 'Employee' ? initial : undefined),
      [path]: () => mutation.promise,
    });
    await screen.findByText(initial);
    const view = new globalThis.AbortController();
    const options = { signal: view.signal };
    const publish = vi.fn();
    const result = (
      action === 'signIn'
        ? auth().signIn(credentials, options)
        : auth().signOut(options)
    ).then(publish, (error) => error);
    await act(async () => {});
    expect(requests(path)).toHaveLength(1);
    view.abort();
    expect(requests(path)[0].signal.aborted).toBe(false);
    await act(async () => {
      mutation.resolve(confirm());
      expect(await result).toHaveProperty('name', 'AbortError');
    });
    expect(publish).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Identity').textContent).toBe(final);
  },
);

test('a superseded confirmed mutation rechecks the cookie instead of adopting its response', async () => {
  const login = Promise.withResolvers();
  const { auth, requests } = renderSession({
    [discoveryPath]: vi
      .fn()
      .mockImplementationOnce(() => sessionResponse())
      .mockImplementationOnce(() => sessionResponse('Employee'))
      .mockImplementationOnce(() => sessionResponse()),
    [loginPath]: () => login.promise,
  });
  await screen.findByText('anonymous');
  const result = auth()
    .signIn(credentials)
    .catch((error) => error);
  await act(async () => {});
  expect(requests(loginPath)).toHaveLength(1);

  await act(async () => auth().discoverSession());
  expect(screen.getByLabelText('Identity').textContent).toBe('Employee');

  await act(async () => {
    login.resolve(sessionResponse('Owner'));
    expect(await result).toHaveProperty('name', 'AbortError');
  });
  expect(requests(discoveryPath)).toHaveLength(3);
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
});

test('a detached view cannot receive late failure feedback', async () => {
  const logout = Promise.withResolvers();
  const { auth, requests } = renderSession({
    [discoveryPath]: () => sessionResponse('Owner'),
    [logoutPath]: () => logout.promise,
  });
  await screen.findByText('Owner');
  const view = new globalThis.AbortController();
  const result = auth()
    .signOut({ signal: view.signal })
    .catch((error) => error);
  await act(async () => {});
  expect(requests(logoutPath)).toHaveLength(1);
  view.abort();

  await act(async () => {
    logout.resolve(new globalThis.Response(null, { status: 503 }));
    expect(await result).toHaveProperty('name', 'AbortError');
  });
  expect(screen.getByLabelText('Identity').textContent).toBe('Owner');
});
test('reset uses the shared mutation lock and retires the pre-reset CSRF proof', async () => {
  const reset = Promise.withResolvers();
  const { auth, requests } = renderSession({
    [discoveryPath]: () => sessionResponse('Employee'),
    [resetPath]: () => reset.promise,
    [logoutPath]: noContent,
  });
  await screen.findByText('Employee');

  const confirmed = auth().resetPassword(resetPayload);
  await act(async () => {});
  expect(requests(resetPath)).toHaveLength(1);
  expect(JSON.parse(requests(resetPath)[0].body)).toEqual(resetPayload);
  expect(requests(resetPath)[0].headers.get('X-XSRF-TOKEN')).toBe(
    'fixture-proof-1',
  );
  await expect(auth().signIn(credentials)).rejects.toHaveProperty(
    'name',
    'AbortError',
  );
  await expect(auth().signOut()).rejects.toHaveProperty('name', 'AbortError');
  await expect(auth().resetPassword(resetPayload)).rejects.toHaveProperty(
    'name',
    'AbortError',
  );
  expect(requests(resetPath)).toHaveLength(1);
  expect(requests(loginPath)).toHaveLength(0);
  expect(requests(logoutPath)).toHaveLength(0);

  await act(async () => {
    reset.resolve(noContent());
    await confirmed;
  });
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');

  await act(async () => auth().signOut());
  expect(requests(logoutPath)).toHaveLength(1);
  expect(requests(logoutPath)[0].headers.get('X-XSRF-TOKEN')).toBe(
    'fixture-proof-2',
  );
  expect(requests('/api/auth/csrf')).toHaveLength(2);
});

test('reset supersedes an older discovery and protected 401 suspended in decoding', async () => {
  const discoveryBody = Promise.withResolvers();
  const unauthorizedBody = Promise.withResolvers();
  const oldDiscovery = sessionResponse('Employee');
  const oldUnauthorized = sessionResponse();
  const decodeDiscovery = vi
    .spyOn(oldDiscovery, 'arrayBuffer')
    .mockReturnValue(discoveryBody.promise);
  const decodeUnauthorized = vi
    .spyOn(oldUnauthorized, 'text')
    .mockReturnValue(unauthorizedBody.promise);

  const { auth, requests } = renderSession({
    [discoveryPath]: () => oldDiscovery,
    [resetPath]: noContent,
    '/api/stock': () => oldUnauthorized,
  });
  await act(async () => {});
  let protectedResult;
  await act(async () => {
    protectedResult = auth()
      .protectedRequest('/api/stock')
      .catch((error) => error);
  });
  expect(decodeDiscovery).toHaveBeenCalledOnce();
  expect(decodeUnauthorized).toHaveBeenCalledOnce();

  await act(async () => auth().resetPassword(resetPayload));
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
  expect(requests(discoveryPath)[0].signal.aborted).toBe(true);
  expect(requests('/api/stock')[0].signal.aborted).toBe(true);

  await act(async () => {
    discoveryBody.resolve(await sessionResponse('Employee').arrayBuffer());
    unauthorizedBody.resolve(await sessionResponse().text());
    expect(await protectedResult).toHaveProperty('name', 'AbortError');
  });
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
});

test('a detached reset view cannot publish success while the provider reconciles', async () => {
  const reset = Promise.withResolvers();
  const { auth, requests } = renderSession({
    [discoveryPath]: () => sessionResponse('Employee'),
    [resetPath]: () => reset.promise,
  });
  await screen.findByText('Employee');
  const view = new globalThis.AbortController();
  const publish = vi.fn();
  const result = auth()
    .resetPassword(resetPayload, { signal: view.signal })
    .then(publish, (error) => error);
  await act(async () => {});
  expect(requests(resetPath)).toHaveLength(1);
  view.abort();
  expect(requests(resetPath)[0].signal.aborted).toBe(false);

  await act(async () => {
    reset.resolve(noContent());
    expect(await result).toHaveProperty('name', 'AbortError');
  });
  expect(publish).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');
});

test('a superseded confirmed reset rechecks the cookie instead of clearing it', async () => {
  const reset = Promise.withResolvers();
  const { auth, requests } = renderSession({
    [discoveryPath]: vi
      .fn()
      .mockImplementationOnce(() => sessionResponse())
      .mockImplementationOnce(() => sessionResponse('Employee'))
      .mockImplementationOnce(() => sessionResponse('Owner')),
    [resetPath]: () => reset.promise,
  });
  await screen.findByText('anonymous');
  const result = auth()
    .resetPassword(resetPayload)
    .catch((error) => error);
  await act(async () => {});
  expect(requests(resetPath)).toHaveLength(1);

  await act(async () => auth().discoverSession());
  expect(screen.getByLabelText('Identity').textContent).toBe('Employee');

  await act(async () => {
    reset.resolve(noContent());
    expect(await result).toHaveProperty('name', 'AbortError');
  });
  expect(requests(discoveryPath)).toHaveLength(3);
  expect(screen.getByLabelText('Identity').textContent).toBe('Owner');
});

test('an ambiguous reset response is not replayed and does not publish success', async () => {
  const reset = vi
    .fn()
    .mockImplementationOnce(() => {
      throw new TypeError('Offline');
    })
    .mockImplementationOnce(unusableResetResponse);
  const { auth, requests } = renderSession({
    [discoveryPath]: () => sessionResponse('Employee'),
    [resetPath]: reset,
  });
  await screen.findByText('Employee');

  await act(async () => {
    await expect(auth().resetPassword(resetPayload)).rejects.toMatchObject({
      name: 'ApiError',
      kind: 'transport',
    });
  });
  expect(screen.getByLabelText('Identity').textContent).toBe('Employee');
  await act(async () => {});
  expect(requests(resetPath)).toHaveLength(1);

  await act(async () => {
    await expect(auth().resetPassword(resetPayload)).rejects.toMatchObject({
      status: 410,
      code: 'RECOVERY_LINK_UNUSABLE',
    });
  });
  expect(screen.getByLabelText('Identity').textContent).toBe('Employee');
  expect(requests(resetPath)).toHaveLength(2);
});

test('authoritative discovery after a confirmed reset adopts an unrelated account', async () => {
  const { auth } = renderSession({
    [discoveryPath]: vi
      .fn()
      .mockImplementationOnce(() => sessionResponse('Employee'))
      .mockImplementation(() => sessionResponse('Owner')),
    [resetPath]: noContent,
  });
  await screen.findByText('Employee');

  await act(async () => auth().resetPassword(resetPayload));
  expect(screen.getByLabelText('Identity').textContent).toBe('anonymous');

  await act(async () => auth().discoverSession());
  expect(screen.getByLabelText('Identity').textContent).toBe('Owner');
});

test('Back and bfcache restoration stay closed after a confirmed reset', async () => {
  const reset = Promise.withResolvers();
  let resetSeen = false;
  let proof = 0;
  const fetchImpl = vi.fn((path) => {
    if (path === discoveryPath) {
      return Promise.resolve(
        resetSeen ? sessionResponse() : sessionResponse('Owner'),
      );
    }
    if (path === '/api/auth/csrf') {
      return Promise.resolve(
        globalThis.Response.json({ token: 'fixture-proof-' + ++proof }),
      );
    }
    if (path === resetPath) {
      resetSeen = true;
      return reset.promise;
    }
    return Promise.reject(new Error('unexpected request: ' + path));
  });
  vi.stubGlobal('fetch', fetchImpl);
  render(
    <StrictMode>
      <AuthProvider>
        <MemoryRouter initialEntries={['/forgot-password', '/purchase']}>
          <AppRouter />
          <SessionProbe />
          <RoutedAuthCapture />
        </MemoryRouter>
      </AuthProvider>
    </StrictMode>,
  );

  await screen.findByRole('heading', { name: 'Закупівля' });
  expect(screen.getByLabelText('Account').textContent).toBe('ira.fixture');

  const confirmed = routedAuth.resetPassword(resetPayload);
  await act(async () => {});
  await act(async () => {
    reset.resolve(noContent());
    await confirmed;
  });
  await screen.findByRole('heading', { name: 'Вхід' });
  expectClosed();

  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await screen.findByRole('heading', { name: 'Відновлення пароля' });
  expectClosed();

  const event = new globalThis.Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: true });
  await act(async () => {
    fireEvent(globalThis, event);
  });
  await act(async () => {});
  expect(
    screen.getByRole('heading', { name: 'Відновлення пароля' }),
  ).toBeTruthy();
  expectClosed();
  expect(
    fetchImpl.mock.calls.filter(([url]) => url === discoveryPath),
  ).toHaveLength(2);
});

function jsonNoStore(payload) {
  return new globalThis.Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

test.each([
  ['purchaseBanner at top level', { purchaseBanner: { itemsCount: 2 } }],
  [
    'recommendedOrderQuantity nested in arrays',
    { items: [{ recommendedOrderQuantity: 2 }] },
  ],
  [
    'purchaseBanner deeply nested',
    { summary: { alerts: [{ purchaseBanner: {} }] } },
  ],
  [
    'recommendedOrderQuantity beside an unknown role payload',
    { meta: { recommendedOrderQuantity: 2 }, value: 1 },
  ],
])(
  'protectedRequest rejects Employee payload with %s before use',
  async (_label, payload) => {
    const { auth } = renderSession({
      [discoveryPath]: () => sessionResponse('Employee'),
      '/api/stock': () => jsonNoStore(globalThis.structuredClone(payload)),
    });
    await screen.findByText('Employee');
    const result = auth()
      .protectedRequest('/api/stock')
      .then(
        () => 'resolved',
        (error) => error,
      );
    expect(await result).toMatchObject({ kind: 'decode' });
  },
);

test('protectedRequest accepts Employee payload without restricted fields', async () => {
  const payload = { items: [{ id: 42, name: 'Milk' }], totalCount: 1 };
  const { auth } = renderSession({
    [discoveryPath]: () => sessionResponse('Employee'),
    '/api/stock': () => jsonNoStore(globalThis.structuredClone(payload)),
  });
  await screen.findByText('Employee');
  await expect(auth().protectedRequest('/api/stock')).resolves.toEqual(payload);
});

test('protectedRequest preserves Owner payload with restricted fields', async () => {
  const payload = {
    purchaseBanner: { itemsCount: 2 },
    lowStock: [{ productId: 14, recommendedOrderQuantity: 20 }],
  };
  const { auth } = renderSession({
    [discoveryPath]: () => sessionResponse('Owner'),
    '/api/stock': () => jsonNoStore(globalThis.structuredClone(payload)),
  });
  await screen.findByText('Owner');
  await expect(auth().protectedRequest('/api/stock')).resolves.toEqual(payload);
});

test('protectedRequest rejects restricted payload while role is pending', async () => {
  const payload = { purchaseBanner: { itemsCount: 2 } };
  const discovery = Promise.withResolvers();
  const protectedBody = Promise.withResolvers();
  const { auth } = renderSession({
    [discoveryPath]: () => discovery.promise,
    '/api/stock': () => protectedBody.promise,
  });
  await act(async () => {});
  let result;
  await act(async () => {
    result = auth()
      .protectedRequest('/api/stock')
      .then(
        () => 'resolved',
        (error) => error,
      );
  });
  await act(async () => {
    protectedBody.resolve(jsonNoStore(globalThis.structuredClone(payload)));
    expect(await result).toMatchObject({ kind: 'decode' });
  });
  await act(async () => {
    discovery.resolve(sessionResponse('Employee'));
  });
});
