const csrfHeader = 'X-XSRF-TOKEN';

export class ApiError extends Error {
  constructor(kind, message, { status, fieldErrors, cause } = {}) {
    super(message, { cause });
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.fieldErrors = fieldErrors;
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
    { decode = JSON.parse, mapFieldErrors } = {},
  ) {
    const headers = new globalThis.Headers(options.headers);
    headers.delete(csrfHeader);

    const requestOptions = { ...options, headers, credentials: 'include' };
    if (requiresCsrf?.(url, requestOptions)) {
      const token = getCsrfToken?.();
      if (token) headers.set(csrfHeader, token);
    }

    const { signal } = requestOptions;
    let response;
    try {
      response = await fetchImpl(url, requestOptions);
    } catch (cause) {
      signal?.throwIfAborted();
      if (cause?.name === 'AbortError') throw cause;
      throw new ApiError('transport', 'Request failed', { cause });
    }

    const { status } = response;
    signal?.throwIfAborted();
    if (status === 401) onUnauthorized?.();

    let payload;
    let fieldErrors;
    try {
      if (
        (response.ok || mapFieldErrors) &&
        status !== 204 &&
        status !== 205 &&
        requestOptions.method?.toUpperCase() !== 'HEAD'
      ) {
        const body = await response.text();
        if (body !== '') {
          if (response.ok) {
            payload = await decode(body);
          } else if (mapFieldErrors) {
            fieldErrors = await mapFieldErrors(JSON.parse(body));
          }
        }
      }
    } catch (cause) {
      signal?.throwIfAborted();
      if (cause?.name === 'AbortError') throw cause;
      if (response.ok) {
        throw new ApiError('decode', 'Response decoding failed', {
          status,
          cause,
        });
      }
      throw new ApiError('http', `HTTP ${status}`, { status, cause });
    }

    if (!response.ok) {
      throw new ApiError('http', `HTTP ${status}`, { status, fieldErrors });
    }
    return payload;
  };
}
