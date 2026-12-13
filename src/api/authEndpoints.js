import { validateUsername } from '../auth/validation.js';
import { parseAuthProblem } from './authErrors.js';

const maskedHint =
  /^(?:[a-z0-9])?•••@(?=.{1,252}$)(?!xn--)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.(?!xn--)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+(?![\s\S])/u;
const utf8 = new globalThis.TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});

function requireContract(condition) {
  if (!condition) throw new Error('Invalid authentication response');
}

function requireUniqueJsonMembers(body) {
  // The caller has checked JSON syntax. Match whole strings so braces and
  // key-like text inside values cannot affect the current object's key set.
  const tokens = /[{}]|("(?:[^"\\]|\\[\s\S])*")([ \t\r\n]*:)?/g;
  const objects = [];
  for (const [token, quotedKey, colon] of body.matchAll(tokens)) {
    if (token === '{') {
      objects.push(new Set());
    } else if (token === '}') {
      objects.pop();
    } else if (colon) {
      const key = JSON.parse(quotedKey);
      const members = objects.at(-1);
      requireContract(!members.has(key));
      members.add(key);
    }
  }
}

function hasExactFields(value, ...fields) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}

function isUtcExpiry(value) {
  if (typeof value !== 'string') return false;

  const match =
    /^(\d{4}-\d{2}-\d{2}t\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:z|\+00:00)(?![\s\S])/iu.exec(
      value,
    );
  if (!match) return false;

  const second = match[1].toUpperCase();
  const parsed = new Date(second + 'Z');
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString() === second + '.000Z'
  );
}

// See specs/002-authentication/data-model.md, Session.account, Session.expiresAt,
// Authenticated account.username, Authenticated account.role and Account.role.
function validateSession(session) {
  requireContract(hasExactFields(session, 'account', 'expiresAt'));
  const { account, expiresAt } = session;
  requireContract(hasExactFields(account, 'username', 'role'));
  const { username, role } = account;
  requireContract(
    typeof username === 'string' &&
      username.isWellFormed() &&
      validateUsername(username) !== null &&
      (role === 'Employee' || role === 'Owner') &&
      isUtcExpiry(expiresAt),
  );
  return session;
}

function validateCsrfToken(payload) {
  requireContract(hasExactFields(payload, 'token'));
  const { token } = payload;
  // The proof must survive transfer into a Fetch header without normalization.
  requireContract(
    typeof token === 'string' &&
      token.length > 0 &&
      !/[^\t\x20-\x7e\x80-\xff]/u.test(token) &&
      !/^[ \t]|[ \t]$/u.test(token),
  );
  return payload;
}

// See specs/002-authentication/data-model.md, Recovery admission.backend receipt
// and Recovery admission.retry interval.
function validateRecoveryReceipt(_payload, body) {
  // Reuse exact-number checking so a fractional wire value cannot round to an integer.
  const receipt = parseAuthProblem(body);
  requireContract(
    hasExactFields(receipt, 'retryAfterSeconds') &&
      Number.isSafeInteger(receipt.retryAfterSeconds) &&
      receipt.retryAfterSeconds >= 60,
  );
  return receipt;
}

// See specs/002-authentication/data-model.md, Recovery verification.masked account hint.
function validateRecoveryLink(payload) {
  requireContract(
    hasExactFields(payload, 'accountHint') &&
      typeof payload.accountHint === 'string' &&
      maskedHint.test(payload.accountHint),
  );
  return payload;
}

function decodeJson(status, adapt) {
  return (bytes, response) => {
    requireContract(
      response.status === status && response.mediaType === 'application/json',
    );
    const body = utf8.decode(bytes);
    const payload = JSON.parse(body);
    requireUniqueJsonMembers(body);
    return adapt(payload, body);
  };
}

function decodeNoContent(bytes, { status, contentLength }) {
  // Fetch can discard the body of a 204 while exposing its advertised length.
  requireContract(
    status === 204 &&
      bytes.byteLength === 0 &&
      (contentLength === null || /^0+$/u.test(contentLength)),
  );
}

const csrf = decodeJson(200, validateCsrfToken);
const session = decodeJson(200, validateSession);
const receipt = decodeJson(202, validateRecoveryReceipt);
const verification = decodeJson(200, validateRecoveryLink);

function decodeSession(bytes, response) {
  requireContract(response.headers.get('Cache-Control') === 'no-store');
  return session(bytes, response);
}

function decodeLogout(bytes, response) {
  requireContract(response.headers.get('Cache-Control') === 'no-store');
  return decodeNoContent(bytes, response);
}

function decodeProblem(bytes) {
  const body = utf8.decode(bytes);
  const problem = parseAuthProblem(body);
  requireUniqueJsonMembers(body);
  return problem;
}

function decodeSessionProblem(bytes, { status, mediaType, headers }) {
  requireContract(
    mediaType === 'application/problem+json' &&
      headers.get('Cache-Control') === 'no-store',
  );
  if (status === 401) {
    requireContract(
      headers.get('WWW-Authenticate') === 'Session realm="zapasOk"',
    );
  }
  return decodeProblem(bytes);
}

async function waitForProof(proof, signal) {
  const aborted = Promise.withResolvers();
  const onAbort = () => aborted.reject(signal.reason);
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    const token = await Promise.race([proof, aborted.promise]);
    signal.throwIfAborted();
    return token;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

export function createAuthEndpoints(request) {
  return request.createAuthEndpoints();
}

export function bindAuthEndpoints(request) {
  // The client binds this once so every wrapper observes identity changes.
  // See specs/002-authentication/data-model.md, CSRF context.server-issued
  // anonymous or session-bound expectation, short-lived frontend memory value,
  // and generation. A retired generation cannot supply a proof or initiate retry.
  let generation = { controller: new globalThis.AbortController() };

  function invalidateCsrf() {
    const previous = generation;
    generation = { controller: new globalThis.AbortController() };
    previous.proof = undefined;
    previous.token = undefined;
    previous.controller.abort();
  }

  function discardCsrfToken(token) {
    if (token !== undefined && generation.token === token) {
      generation.proof = undefined;
      generation.token = undefined;
    }
  }

  function getProof(current) {
    const { signal } = current.controller;
    signal.throwIfAborted();
    current.proof ??= send('/api/auth/csrf', { method: 'GET', signal }, csrf)
      .then(({ token }) => {
        current.token = token;
        return token;
      })
      .catch((error) => {
        current.proof = undefined;
        current.token = undefined;
        throw error;
      });
    return current.proof;
  }

  function send(url, options, decodeSuccess, recoveryRequest, csrfToken) {
    // Auth workflows interpret their own 401s, including discovery and sign-out.
    return request(
      url,
      { ...options, redirect: 'error' },
      {
        decodeSuccess,
        decodeProblem:
          url === '/api/auth/me' || url === '/api/auth/logout'
            ? decodeSessionProblem
            : decodeProblem,
        unauthorizedContext: null,
        recoveryRequest,
      },
      csrfToken,
    );
  }

  function proofSignal(current, signal) {
    const generationSignal = current.controller.signal;
    return signal
      ? globalThis.AbortSignal.any([signal, generationSignal])
      : generationSignal;
  }

  async function call(
    path,
    method,
    decodeSuccess,
    { body, signal, cache, recoveryRequest = false, acceptMissingSession } = {},
  ) {
    const options = { method, signal, cache };
    if (body !== undefined) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }

    const current = generation;
    const url = '/api/auth' + path;
    const protectedByCsrf = method === 'POST';
    const rotatesIdentity =
      path === '/login' || path === '/logout' || path === '/recovery/reset';
    const waitingSignal = proofSignal(current, signal);

    for (let attempt = 0; ; attempt++) {
      let proof;
      let token;
      if (protectedByCsrf) {
        waitingSignal.throwIfAborted();
        proof = getProof(current);
        token = await waitForProof(proof, waitingSignal);
        waitingSignal.throwIfAborted();
      }
      try {
        const result = await send(
          url,
          options,
          decodeSuccess,
          recoveryRequest,
          token,
        );
        if (rotatesIdentity) invalidateCsrf();
        return result;
      } catch (error) {
        if (error.code === 'SESSION_REQUIRED') {
          if (
            current === generation &&
            (path === '/me' || path === '/logout')
          ) {
            invalidateCsrf();
          }
          // This catch covers the operation response, after proof acquisition.
          if (acceptMissingSession) return;
        }
        if (!proof || !error.csrfRejected) throw error;
        if (current.proof === proof) current.proof = undefined;
        if (attempt === 1 || current !== generation) throw error;
      }
    }
  }

  return {
    invalidateCsrf,
    discardCsrfToken,
    async acquireCsrfToken({ signal } = {}) {
      const current = generation;
      const waitingSignal = proofSignal(current, signal);
      waitingSignal.throwIfAborted();
      const token = await waitForProof(getProof(current), waitingSignal);
      waitingSignal.throwIfAborted();
      return { token };
    },
    signIn: ({ username, password }, { signal } = {}) =>
      call('/login', 'POST', decodeSession, {
        body: { username, password },
        signal,
      }),
    getCurrentSession: ({ signal } = {}) =>
      call('/me', 'GET', decodeSession, { signal, cache: 'no-store' }),
    signOut: ({ signal, acceptMissingSession } = {}) =>
      call('/logout', 'POST', decodeLogout, {
        signal,
        acceptMissingSession,
      }),
    requestPasswordRecovery: ({ email }, { signal } = {}) =>
      call('/recovery/requests', 'POST', receipt, {
        body: { email },
        signal,
        recoveryRequest: true,
      }),
    verifyRecoveryLink: ({ token }, { signal } = {}) =>
      call('/recovery/verify', 'POST', verification, {
        body: { token },
        signal,
      }),
    resetPassword: (
      { token, password, passwordConfirmation },
      { signal } = {},
    ) =>
      call('/recovery/reset', 'POST', decodeNoContent, {
        body: { token, password, passwordConfirmation },
        signal,
      }),
  };
}
