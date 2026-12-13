import { mapAuthError, parseAuthProblem } from './authErrors.js';
import { bindAuthEndpoints } from './authEndpoints.js';

const csrfHeader = 'X-XSRF-TOKEN';
const authCsrfPaths = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/recovery/requests',
  '/api/auth/recovery/verify',
  '/api/auth/recovery/reset',
]);

function targetPath(url) {
  const target = url instanceof globalThis.Request ? url.url : url;
  return globalThis.URL.parse(
    target,
    globalThis.location?.href ?? 'http://localhost/',
  )?.pathname;
}

function isAuthTarget(url) {
  return targetPath(url)?.startsWith('/api/auth/');
}

// Opt-in protected writes are limited to these exact method and endpoints.
const protectedWritePaths = new Set(['/api/receipts', '/api/shift-close']);

function isExactProductTarget(url) {
  const value = url instanceof globalThis.Request ? url.url : url;
  const base = globalThis.location?.href ?? 'http://localhost/';
  const target = globalThis.URL.parse(value, base);
  return target?.href === new globalThis.URL('/api/products', base).href;
}

function isExactSupplierTarget(url) {
  const value = url instanceof globalThis.Request ? url.url : url;
  const base = globalThis.location?.href ?? 'http://localhost/';
  const target = globalThis.URL.parse(value, base);
  return target?.href === new globalThis.URL('/api/suppliers', base).href;
}

function isExactProductUpdateTarget(url) {
  const value = url instanceof globalThis.Request ? url.url : url;
  const base = globalThis.location?.href ?? 'http://localhost/';
  const target = globalThis.URL.parse(value, base);
  if (!target) return false;
  const match = /^\/api\/products\/([1-9]\d*)$/.exec(target.pathname);
  if (!match) return false;
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id) || String(id) !== match[1]) return false;
  return target.href === new globalThis.URL(`/api/products/${id}`, base).href;
}

function isExactSupplierUpdateTarget(url) {
  const value = url instanceof globalThis.Request ? url.url : url;
  const base = globalThis.location?.href ?? 'http://localhost/';
  const target = globalThis.URL.parse(value, base);
  if (!target) return false;
  const match = /^\/api\/suppliers\/([1-9]\d*)$/.exec(target.pathname);
  if (!match) return false;
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id) || String(id) !== match[1]) return false;
  return target.href === new globalThis.URL(`/api/suppliers/${id}`, base).href;
}

export class ApiError extends Error {
  constructor(
    kind,
    message,
    {
      status,
      fieldErrors,
      code,
      retryAfterSeconds,
      retryInconsistent,
      csrfRejected,
      beforeDispatch = false,
    } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.retryInconsistent = retryInconsistent;
    this.csrfRejected = csrfRejected;
    this.beforeDispatch = beforeDispatch;
  }
}

export function createApiClient({
  fetchImpl = (...args) => globalThis.fetch(...args),
  requiresCsrf,
  getCsrfToken,
  onUnauthorized,
} = {}) {
  async function send(
    url,
    options = {},
    {
      decode = JSON.parse,
      decodeSuccess,
      decodeProblem,
      mapFieldErrors,
      mapProblem: mapProblemOption,
      protectedWrite,
      unauthorizedContext,
      recoveryRequest,
    } = {},
    authProof,
  ) {
    const headers = new globalThis.Headers(options.headers);
    headers.delete(csrfHeader);

    const requestOptions = { ...options, headers, credentials: 'include' };
    // Fetch inherits a Request's signal unless init supplies a signal or null.
    const signal =
      requestOptions.signal === undefined && url instanceof globalThis.Request
        ? url.signal
        : requestOptions.signal;
    signal?.throwIfAborted();

    let usedProofToken;
    const requestMethod = requestOptions.method?.toUpperCase();
    const isProtectedWrite =
      protectedWrite === true &&
      ((requestMethod === 'POST' &&
        (protectedWritePaths.has(targetPath(url)) ||
          isExactProductTarget(url) ||
          isExactSupplierTarget(url))) ||
        ((requestMethod === 'PUT' || requestMethod === 'DELETE') &&
          isExactProductUpdateTarget(url)) ||
        ((requestMethod === 'PUT' || requestMethod === 'DELETE') &&
          isExactSupplierUpdateTarget(url))) &&
      !isAuthTarget(url);
    if (isProtectedWrite) {
      // Acquire same-session proof before dispatch. A proof failure or abort
      // rejects here, so the POST is never sent; the mutation is never retried.
      authEndpoints ??= bindAuthEndpoints(send);
      try {
        usedProofToken = (await authEndpoints.acquireCsrfToken({ signal }))
          .token;
      } catch (error) {
        // Tag proof-acquisition failures (except aborts) as pre-dispatch so
        // callers can tell "nothing was sent" from an uncertain outcome,
        // while preserving the original kind/status for existing handlers.
        if (error instanceof ApiError) error.beforeDispatch = true;
        throw error;
      }
      signal?.throwIfAborted();
      headers.set(csrfHeader, usedProofToken);
    } else if (isAuthTarget(url)) {
      if (
        requestOptions.method === 'POST' &&
        authCsrfPaths.has(url) &&
        authProof
      ) {
        headers.set(csrfHeader, authProof);
      }
    } else if (requiresCsrf?.(url, requestOptions)) {
      const token = getCsrfToken?.();
      if (token) headers.set(csrfHeader, token);
    }
    let response;
    try {
      response = await fetchImpl(url, requestOptions);
    } catch (cause) {
      signal?.throwIfAborted();
      if (cause?.name === 'AbortError') throw cause;
      throw new ApiError(
        'transport',
        'Не вдалося з’єднатися із сервісом. Спробуйте ще раз.',
      );
    }

    const { status } = response;
    signal?.throwIfAborted();
    // Null opts out for requests that handle unauthorized responses locally.
    if (status === 401 && unauthorizedContext !== null) {
      if (unauthorizedContext === undefined) onUnauthorized?.();
      else onUnauthorized?.(unauthorizedContext);
      signal?.throwIfAborted();
    }

    const hasBody =
      status !== 204 &&
      status !== 205 &&
      requestOptions.method?.toUpperCase() !== 'HEAD';
    const mediaType = response.headers
      ?.get('Content-Type')
      ?.split(';')[0]
      .trim()
      .toLowerCase();
    const isJsonError =
      !response.ok &&
      (mediaType === 'application/problem+json' ||
        mediaType === 'application/json');

    let payload;
    const mapProblem = mapProblemOption
      ? (body) =>
          mapProblemOption(body, {
            status,
            retryAfter: response.headers?.get('Retry-After'),
            recoveryRequest,
          })
      : (body) =>
          mapAuthError(
            status,
            body,
            response.headers?.get('Retry-After'),
            recoveryRequest,
          );
    let metadata;
    let fieldErrors;
    try {
      if (response.ok && decodeSuccess) {
        // Strict adapters need the bytes before Fetch can replace invalid UTF-8.
        const body = await response.arrayBuffer();
        signal?.throwIfAborted();
        payload = await decodeSuccess(body, {
          status,
          mediaType,
          contentLength: response.headers?.get('Content-Length') ?? null,
          headers: response.headers,
        });
      } else if (!response.ok && isJsonError && decodeProblem) {
        const bytes = await response.arrayBuffer();
        signal?.throwIfAborted();
        metadata = mapProblem(
          decodeProblem(bytes, {
            status,
            mediaType,
            headers: response.headers,
          }),
        );
      } else if (hasBody && (response.ok || isJsonError)) {
        const body = await response.text();
        signal?.throwIfAborted();
        if (body !== '') {
          if (response.ok) {
            payload = await decode(body);
          } else {
            metadata = mapProblem(parseAuthProblem(body));
          }
        }
      }
      // Only validated field identifiers and codes cross the mapper boundary.
      if (metadata?.fieldCodes) {
        fieldErrors = await mapFieldErrors?.({
          fieldErrors: metadata.fieldCodes,
        });
      }
    } catch {
      signal?.throwIfAborted();
      if (response.ok) {
        throw new ApiError(
          'decode',
          'Отримано неочікувану відповідь. Спробуйте ще раз.',
          { status },
        );
      }
    }

    signal?.throwIfAborted();
    if (!response.ok) {
      metadata ??= mapProblem();
      if (metadata.code === 'CSRF_REJECTED' && usedProofToken !== undefined) {
        // Discard only the rejected proof for a future explicit action.
        authEndpoints?.discardCsrfToken(usedProofToken);
      }
      throw new ApiError('http', metadata.message, {
        ...metadata,
        status,
        csrfRejected:
          Boolean(decodeProblem) &&
          mediaType === 'application/problem+json' &&
          metadata.code === 'CSRF_REJECTED',
        fieldErrors: fieldErrors ?? metadata.fieldErrors,
      });
    }
    return payload;
  }

  // Only the bound endpoints can pass proof to the private transport.
  const request = (url, options, responseOptions) =>
    send(url, options, responseOptions);
  // All endpoint wrappers over this client share a single proof generation.
  let authEndpoints;
  request.createAuthEndpoints = () => {
    authEndpoints ??= bindAuthEndpoints(send);
    return { ...authEndpoints };
  };
  return request;
}
