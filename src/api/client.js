import { mapAuthError, parseAuthProblem } from './authErrors.js';

const csrfHeader = 'X-XSRF-TOKEN';

export class ApiError extends Error {
  constructor(
    kind,
    message,
    { status, fieldErrors, code, retryAfterSeconds, retryInconsistent } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.retryInconsistent = retryInconsistent;
  }
}

export function createApiClient({
  fetchImpl = (...args) => globalThis.fetch(...args),
  requiresCsrf,
  getCsrfToken,
  onUnauthorized,
} = {}) {
  return async function request(
    url,
    options = {},
    {
      decode = JSON.parse,
      decodeSuccess,
      mapFieldErrors,
      unauthorizedContext,
      recoveryRequest,
    } = {},
  ) {
    const headers = new globalThis.Headers(options.headers);
    headers.delete(csrfHeader);

    const requestOptions = { ...options, headers, credentials: 'include' };
    if (requiresCsrf?.(url, requestOptions)) {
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
        });
      } else if (hasBody && (response.ok || isJsonError)) {
        const body = await response.text();
        signal?.throwIfAborted();
        if (body !== '') {
          if (response.ok) {
            payload = await decode(body);
          } else {
            const errorBody = parseAuthProblem(body);
            metadata = mapProblem(errorBody);
            // Only validated field identifiers and codes cross the mapper boundary.
            if (metadata.fieldCodes) {
              fieldErrors = await mapFieldErrors?.({
                fieldErrors: metadata.fieldCodes,
              });
            }
          }
        }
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
        fieldErrors: fieldErrors ?? metadata.fieldErrors,
      });
    }
    return payload;
  };
}
