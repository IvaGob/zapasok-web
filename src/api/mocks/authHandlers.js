import { http, HttpResponse } from 'msw';
import {
  validateLegacyPassword,
  validateRecoveryEmail,
  validateUsername,
} from '../../auth/validation.js';

export const sessionCookieName = '__Host-zapasok-session';
const csrfCookieName = '__Host-zapasok-csrf';
const jsonHeaders = { 'Cache-Control': 'no-store' };
const loginBodyLimit = 64 * 1024;
const recoveryBodyLimit = 64 * 1024;

const problemTypes = {
  BAD_REQUEST: [400, 'Bad Request'],
  INVALID_CREDENTIALS: [401, 'Unauthorized'],
  SESSION_REQUIRED: [401, 'Unauthorized'],
  CSRF_REJECTED: [403, 'Forbidden'],
  FORBIDDEN: [403, 'Forbidden'],
  REQUEST_TOO_LARGE: [413, 'Content Too Large'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Unsupported Media Type'],
  RECOVERY_LINK_UNUSABLE: [410, 'Gone'],
  RATE_LIMITED: [429, 'Too Many Requests'],
  VALIDATION_FAILED: [422, 'Unprocessable Content'],
  SERVICE_UNAVAILABLE: [503, 'Service Unavailable'],
};

export function mockAuthProblem(code, extensions, { headers } = {}) {
  const [status, title] = problemTypes[code];
  return HttpResponse.json(
    { type: 'about:blank', status, title, code, ...extensions },
    {
      status,
      headers: {
        ...jsonHeaders,
        'Content-Type': 'application/problem+json',
        ...(status === 401 && {
          'WWW-Authenticate': 'Session realm="zapasOk"',
        }),
        ...headers,
      },
    },
  );
}

function cookie(name, value) {
  const expiry = value === '' ? '; Max-Age=0' : '';
  return `${name}=${encodeURIComponent(value)}; Path=/; Secure; HttpOnly; SameSite=Lax${expiry}`;
}

async function readLogin(request) {
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (mediaType?.toLowerCase() !== 'application/json') {
    return mockAuthProblem('UNSUPPORTED_MEDIA_TYPE');
  }

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > loginBodyLimit)
    return mockAuthProblem('REQUEST_TOO_LARGE');

  let body;
  try {
    body = JSON.parse(
      new globalThis.TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
  } catch {
    return mockAuthProblem('BAD_REQUEST');
  }
  if (
    typeof body?.username !== 'string' ||
    typeof body.password !== 'string' ||
    Object.keys(body).length !== 2
  ) {
    return mockAuthProblem('BAD_REQUEST');
  }

  const fieldErrors = {};
  if (!validateUsername(body.username)) {
    fieldErrors.username = [
      body.username.includes('@') ? 'INVALID_FORMAT' : 'REQUIRED',
    ];
  }
  if (!validateLegacyPassword(body.password))
    fieldErrors.password = ['REQUIRED'];
  if (Object.keys(fieldErrors).length) {
    return mockAuthProblem('VALIDATION_FAILED', { fieldErrors });
  }
  return body;
}

async function readRecovery(request) {
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (mediaType?.toLowerCase() !== 'application/json') {
    return mockAuthProblem('UNSUPPORTED_MEDIA_TYPE');
  }

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > recoveryBodyLimit)
    return mockAuthProblem('REQUEST_TOO_LARGE');

  let body;
  try {
    body = JSON.parse(
      new globalThis.TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
  } catch {
    return mockAuthProblem('BAD_REQUEST');
  }
  if (typeof body?.email !== 'string' || Object.keys(body).length !== 1) {
    return mockAuthProblem('BAD_REQUEST');
  }

  if (validateRecoveryEmail(body.email) === null) {
    return mockAuthProblem('VALIDATION_FAILED', {
      fieldErrors: {
        email: [body.email.trim() === '' ? 'REQUIRED' : 'INVALID_FORMAT'],
      },
    });
  }
  return body;
}

// Verification shares the request gates (media, size, exact shape), but any
// string token reaches the scenario, where unusable values map to 410 instead
// of a field-validation 422.
async function readRecoveryVerification(request) {
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (mediaType?.toLowerCase() !== 'application/json') {
    return mockAuthProblem('UNSUPPORTED_MEDIA_TYPE');
  }

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > recoveryBodyLimit)
    return mockAuthProblem('REQUEST_TOO_LARGE');

  let body;
  try {
    body = JSON.parse(
      new globalThis.TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
  } catch {
    return mockAuthProblem('BAD_REQUEST');
  }
  if (typeof body?.token !== 'string' || Object.keys(body).length !== 1) {
    return mockAuthProblem('BAD_REQUEST');
  }
  return body;
}

// Reset shares the verification request gates (media, size, exact shape) and
// adds the exact password and confirmation strings; the scenario applies the
// 410-before-422 precedence once these structural checks pass.
async function readPasswordReset(request) {
  const mediaType = request.headers.get('Content-Type')?.split(';')[0].trim();
  if (mediaType?.toLowerCase() !== 'application/json') {
    return mockAuthProblem('UNSUPPORTED_MEDIA_TYPE');
  }

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > recoveryBodyLimit)
    return mockAuthProblem('REQUEST_TOO_LARGE');

  let body;
  try {
    body = JSON.parse(
      new globalThis.TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
  } catch {
    return mockAuthProblem('BAD_REQUEST');
  }
  if (
    typeof body?.token !== 'string' ||
    typeof body.password !== 'string' ||
    typeof body.passwordConfirmation !== 'string' ||
    Object.keys(body).length !== 3
  ) {
    return mockAuthProblem('BAD_REQUEST');
  }
  return body;
}

// Override callbacks are scoped to one handler set. They may await a test-controlled
// gate, return an HTTP or network response, or return undefined for normal handling.
export function createAuthHandlers(
  scenario,
  { origin = '', overrides = {}, recovery = {}, business = [] } = {},
) {
  function route(method, path, operation, resolve) {
    return http[method](`${origin}${path}`, async (info) => {
      const override = await overrides[operation]?.(info);
      if (override !== undefined) return override;
      return resolve({
        ...info,
        sessionId: info.cookies[sessionCookieName],
        contextId: info.cookies[csrfCookieName],
      });
    });
  }

  function csrfValid({ request, sessionId, contextId }) {
    return scenario.allowsCsrf(
      sessionId,
      contextId,
      request.headers.get('X-XSRF-TOKEN'),
    );
  }

  function sessionRequired() {
    return mockAuthProblem('SESSION_REQUIRED');
  }

  // Controlled recovery responses share the auth CSRF boundary and leave idle activity untouched.
  // The requests operation is registered by default; a caller-supplied
  // recovery.requests callback replaces the deterministic admission handling.
  const recoveryHandlers = [
    route('post', '/api/auth/recovery/requests', 'requests', async (info) => {
      if (!csrfValid(info)) return mockAuthProblem('CSRF_REJECTED');
      if (recovery.requests) return recovery.requests(info);
      const body = await readRecovery(info.request);
      if (body instanceof globalThis.Response) return body;

      const result = await scenario.requestRecovery(body.email);
      if (result === null) {
        return mockAuthProblem('VALIDATION_FAILED', {
          fieldErrors: { email: ['INVALID_FORMAT'] },
        });
      }
      if (result.outcome === 'throttled') {
        return mockAuthProblem(
          'RATE_LIMITED',
          { retry: { retryAfterSeconds: result.retryAfterSeconds } },
          { headers: { 'Retry-After': String(result.retryAfterSeconds) } },
        );
      }
      return HttpResponse.json(
        { retryAfterSeconds: result.retryAfterSeconds },
        { status: 202, headers: jsonHeaders },
      );
    }),
    route('post', '/api/auth/recovery/verify', 'verify', async (info) => {
      if (!csrfValid(info)) return mockAuthProblem('CSRF_REJECTED');
      if (recovery.verify) return recovery.verify(info);
      const body = await readRecoveryVerification(info.request);
      if (body instanceof globalThis.Response) return body;

      const verification = scenario.verifyRecoveryToken(body.token);
      if (!verification) {
        return mockAuthProblem('RECOVERY_LINK_UNUSABLE', {
          detail: 'The token is invalid, expired, used or superseded.',
        });
      }
      return HttpResponse.json(
        { accountHint: verification.accountHint },
        { status: 200, headers: jsonHeaders },
      );
    }),
    route('post', '/api/auth/recovery/reset', 'reset', async (info) => {
      if (!csrfValid(info)) return mockAuthProblem('CSRF_REJECTED');
      if (recovery.reset) return recovery.reset(info);
      const body = await readPasswordReset(info.request);
      if (body instanceof globalThis.Response) return body;

      const result = scenario.resetPassword(
        body.token,
        body.password,
        body.passwordConfirmation,
        info.sessionId,
      );
      if (result.outcome === 'unusable') {
        return mockAuthProblem('RECOVERY_LINK_UNUSABLE', {
          detail: 'The token is invalid, expired, used or superseded.',
        });
      }
      if (result.outcome === 'validation_failed') {
        return mockAuthProblem('VALIDATION_FAILED', {
          detail: 'Input failed validation.',
          fieldErrors: result.fieldErrors,
        });
      }
      return new HttpResponse(null, {
        status: 204,
        headers: {
          ...jsonHeaders,
          ...(result.clearSessionCookie && {
            'Set-Cookie': cookie(sessionCookieName, ''),
          }),
        },
      });
    }),
  ];

  return [
    route('get', '/api/auth/csrf', 'csrf', ({ sessionId, contextId }) => {
      const acquired = scenario.acquireCsrf(sessionId, contextId);
      const headers = { ...jsonHeaders };
      if (acquired.contextId !== contextId) {
        headers['Set-Cookie'] = cookie(csrfCookieName, acquired.contextId);
      }
      return HttpResponse.json({ token: acquired.token }, { headers });
    }),
    route('post', '/api/auth/login', 'login', async (info) => {
      const body = await readLogin(info.request);
      if (!csrfValid(info)) return mockAuthProblem('CSRF_REJECTED');
      if (body instanceof globalThis.Response) return body;

      const id = scenario.login(
        body.username,
        body.password,
        info.sessionId,
        info.contextId,
      );
      if (!id) return mockAuthProblem('INVALID_CREDENTIALS');

      return HttpResponse.json(scenario.discover(id), {
        headers: {
          ...jsonHeaders,
          'Set-Cookie': cookie(sessionCookieName, id),
        },
      });
    }),
    route('get', '/api/auth/me', 'me', ({ sessionId }) => {
      const session = scenario.discover(sessionId);
      return session
        ? HttpResponse.json(session, { headers: jsonHeaders })
        : sessionRequired();
    }),
    route('post', '/api/auth/logout', 'logout', (info) => {
      const { sessionId, contextId } = info;
      if (!scenario.discover(sessionId)) return sessionRequired();
      if (!csrfValid(info)) return mockAuthProblem('CSRF_REJECTED');
      scenario.logout(sessionId, contextId);
      return new HttpResponse(null, {
        status: 204,
        headers: {
          ...jsonHeaders,
          'Set-Cookie': cookie(sessionCookieName, ''),
        },
      });
    }),
    ...recoveryHandlers,
    // Test-owned business operations model activity without adding application API paths.
    ...business.map(({ method = 'get', path, ownerOnly = false, respond }) =>
      http[method](`${origin}${path}`, async ({ request, cookies }) => {
        const sessionId = cookies[sessionCookieName];
        const session = scenario.discover(sessionId);
        if (!session) return sessionRequired();
        if (ownerOnly && session.account.role !== 'Owner')
          return mockAuthProblem('FORBIDDEN');

        const response = await respond(request, session.account);
        if (response.ok) scenario.refreshActivity(sessionId);
        return response;
      }),
    ),
  ];
}
