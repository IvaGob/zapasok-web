import { createServer } from 'node:http';
import { Buffer } from 'node:buffer';
import { pathToFileURL } from 'node:url';
import { URL } from 'node:url';
import process from 'node:process';
import { discoveryResponse } from './discovery.js';

export const backendTargetNames = ['A', 'B'];
export const backendTargetPorts = { A: 18081, B: 18082 };
export const backendTargetOrigins = Object.fromEntries(
  backendTargetNames.map((name) => [
    name,
    `http://127.0.0.1:${backendTargetPorts[name]}`,
  ]),
);

const problem = (status, code, title) =>
  JSON.stringify({ type: 'about:blank', title, status, code });

function send(response, status, body, headers = {}) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  response.writeHead(status, {
    'Content-Length': payload.length,
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(payload);
}

function apiResponse(mode, request, response) {
  if (mode === 'down') {
    request.socket.destroy();
    return;
  }
  if (mode === 'html') {
    send(
      response,
      200,
      '<!doctype html><html><body>HTML backend</body></html>',
      {
        'Content-Type': 'text/html',
      },
    );
    return;
  }
  if (mode === 'malformed') {
    send(response, 200, '{not-json', { 'Content-Type': 'application/json' });
    return;
  }

  const url = new URL(request.url, 'http://127.0.0.1');
  if (request.method === 'GET' && url.pathname === '/api/auth/me') {
    const result = discoveryResponse(null);
    send(response, result.status, result.body, result.headers);
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/auth/csrf') {
    send(response, 200, JSON.stringify({ token: 'csrf-token' }), {
      'Content-Type': 'application/json',
    });
    return;
  }
  if (request.method === 'POST' && url.pathname === '/api/auth/login') {
    send(
      response,
      401,
      problem(401, 'INVALID_CREDENTIALS', 'Invalid credentials'),
      { 'Content-Type': 'application/problem+json' },
    );
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/purchase/csv') {
    send(response, 200, 'id,name\n1,Fixture\n', {
      'Content-Type': 'text/csv',
      'Content-Disposition': 'attachment; filename="purchase.csv"',
    });
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/purchase') {
    send(response, 200, '[]', { 'Content-Type': 'application/json' });
    return;
  }
  if (request.method === 'GET') {
    send(response, 200, '{}', { 'Content-Type': 'application/json' });
    return;
  }
  if (request.method === 'DELETE') {
    send(response, 204, '');
    return;
  }
  if (request.method === 'PUT') {
    send(response, 200, '{"id":1}', { 'Content-Type': 'application/json' });
    return;
  }
  send(response, 201, '{"id":1}', { 'Content-Type': 'application/json' });
}

export function createBackendTarget(name) {
  let requests = [];
  let mode = 'ok';
  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/__health__') {
      send(response, 200, JSON.stringify({ name, mode }), {
        'Content-Type': 'application/json',
      });
      return;
    }
    if (request.method === 'GET' && url.pathname === '/__counts__') {
      send(response, 200, JSON.stringify({ name, mode, requests }), {
        'Content-Type': 'application/json',
      });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/__reset__') {
      requests = [];
      mode = 'ok';
      send(response, 204, '');
      return;
    }
    if (request.method === 'POST' && url.pathname === '/__mode__') {
      const chunks = [];
      request.on('data', (chunk) => chunks.push(chunk));
      request.on('end', () => {
        try {
          const { mode: nextMode } = JSON.parse(
            Buffer.concat(chunks).toString(),
          );
          if (['ok', 'down', 'html', 'malformed'].includes(nextMode)) {
            mode = nextMode;
            send(response, 204, '');
            return;
          }
        } catch {
          // Fall through to the validation response below.
        }
        send(response, 400, problem(400, 'INVALID_MODE', 'Invalid mode'), {
          'Content-Type': 'application/problem+json',
        });
      });
      return;
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      requests.push({ method: request.method, path: url.pathname });
      apiResponse(mode, request, response);
      return;
    }
    send(response, 404, problem(404, 'NOT_FOUND', 'Not Found'), {
      'Content-Type': 'application/problem+json',
    });
  });
  return { server, name, origin: backendTargetOrigins[name] };
}

export function backendTargetServers() {
  return backendTargetNames.map((name) => ({
    command: `node tests/fixtures/backendTargets.js`,
    env: {
      BACKEND_TARGET_NAME: name,
      BACKEND_TARGET_PORT: String(backendTargetPorts[name]),
    },
    url: `${backendTargetOrigins[name]}/__health__`,
    timeout: 15_000,
    reuseExistingServer: false,
  }));
}

async function management(origin, path, options = {}) {
  const response = await globalThis.fetch(`${origin}${path}`, options);
  if (!response.ok && response.status !== 204) {
    throw new Error(`Backend target request failed with ${response.status}`);
  }
  return response;
}

export async function getBackendTargetState(origin) {
  const response = await management(origin, '/__counts__');
  return response.json();
}

export async function resetBackendTarget(origin) {
  await management(origin, '/__reset__', { method: 'POST' });
}

export async function setBackendTargetMode(origin, mode) {
  await management(origin, '/__mode__', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const name = process.env.BACKEND_TARGET_NAME || 'A';
  const port = Number(
    process.env.BACKEND_TARGET_PORT || backendTargetPorts[name],
  );
  const { server } = createBackendTarget(name);
  server.listen(port, '127.0.0.1');
}
