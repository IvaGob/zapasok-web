import { http, HttpResponse } from 'msw';

export function controlledResponse({
  method,
  url,
  status,
  body,
  transportFailure,
  onTransportFailure,
}) {
  return http[method.toLowerCase()](url, () => {
    if (transportFailure) {
      onTransportFailure?.();
      return HttpResponse.error();
    }
    if (body === undefined) return new HttpResponse(null, { status });
    return HttpResponse.json(body, { status });
  });
}
