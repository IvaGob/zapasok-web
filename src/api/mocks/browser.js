import { bypass, http, HttpResponse } from 'msw';
import { setupWorker } from 'msw/browser';

const fixturePath = '/__fixtures__/auth-session';

function fixtureHeaders(requestHeaders) {
  const headers = new globalThis.Headers(requestHeaders);
  headers.set('X-Zapasok-Mock', '1');
  const partition = globalThis.sessionStorage.getItem('zapasok-mock-partition');
  if (partition) headers.set('X-Zapasok-Mock-Partition', partition);
  return headers;
}

async function initializeBrowserSession() {
  // Serialize cookie initialization across same-origin tabs before dispatch.
  await globalThis.navigator.locks.request('zapasok-mock-session', async () => {
    const response = await globalThis.fetch(
      bypass(`${fixturePath}/initialize`, {
        method: 'POST',
        headers: fixtureHeaders(),
        credentials: 'include',
      }),
    );
    if (response.status !== 204) {
      throw new Error('Could not initialize the development session fixture');
    }
  });
}

const sessionRoutes = [
  ['get', '/api/auth/csrf'],
  ['post', '/api/auth/login'],
  ['get', '/api/auth/me'],
  ['post', '/api/auth/logout'],
  ['get', '/api/today'],
  ['get', '/api/products'],
  ['post', '/api/products'],
  ['get', '/api/suppliers'],
  ['post', '/api/suppliers'],
  ['put', '/api/suppliers/:id'],
  ['delete', '/api/suppliers/:id'],
  ['get', '/api/products/:id'],
  ['put', '/api/products/:id'],
  ['delete', '/api/products/:id'],
  ['post', '/api/receipts'],
  ['post', '/api/shift-close'],
  ['get', '/api/purchase'],
  ['get', '/api/purchase/csv'],
];

async function dispatchSession({ request }) {
  const url = new globalThis.URL(request.url);
  const headers = fixtureHeaders(request.headers);
  const elapsed = globalThis.sessionStorage.getItem('zapasok-mock-elapsed');
  if (elapsed !== null) headers.set('X-Zapasok-Mock-Elapsed', elapsed);
  const seed = globalThis.sessionStorage.getItem('zapasok-mock-seed');
  if (seed !== null) headers.set('X-Zapasok-Mock-Seed', seed);

  const response = await globalThis.fetch(
    bypass(`${fixturePath}${url.pathname}${url.search}`, {
      method: request.method,
      body: request.body ? await request.arrayBuffer() : undefined,
      headers,
      credentials: 'include',
    }),
  );
  // Relay a bodyless logout explicitly so MSW can reconstruct the 204.
  if (response.status === 204) {
    return new HttpResponse(null, { status: 204, headers: response.headers });
  }
  return response;
}

export function createBrowserSessionHandlers() {
  let initialization;
  const handlers = sessionRoutes.map(([method, path]) =>
    http[method](path, async (info) => {
      // Wait for initialization only when an auth request actually needs it.
      initialization ??= initializeBrowserSession().catch((error) => {
        initialization = undefined;
        throw error;
      });
      await initialization;
      return dispatchSession(info);
    }),
  );
  handlers.push(
    http.all(
      '/api/*',
      () =>
        new HttpResponse(
          JSON.stringify({
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            code: 'NOT_FOUND',
          }),
          {
            status: 404,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        ),
    ),
  );
  return handlers;
}

export async function startBrowserMocks(...handlers) {
  const worker = setupWorker(...handlers);
  await worker.start({ onUnhandledRequest: 'bypass', quiet: true });
}
