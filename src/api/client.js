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

function isAuthTarget(url) {
  const target = url instanceof globalThis.Request ? url.url : url;
  const path = globalThis.URL.parse(
    target,
    globalThis.location?.href ?? 'http://localhost/',
  )?.pathname;
  return path?.startsWith('/api/auth/');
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
      unauthorizedContext,
      recoveryRequest,
    } = {},
    authProof,
  ) {
    const headers = new globalThis.Headers(options.headers);
    headers.delete(csrfHeader);

    const requestOptions = { ...options, headers, credentials: 'include' };
    if (isAuthTarget(url)) {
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

    // Fetch inherits a Request's signal unless init supplies a signal or null.
    const signal =
      requestOptions.signal === undefined && url instanceof globalThis.Request
        ? url.signal
        : requestOptions.signal;
    signal?.throwIfAborted();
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
    const mapProblem = (body) =>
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
