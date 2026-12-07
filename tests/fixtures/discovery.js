export const discoveryPath = '/api/auth/me';

export function discoveryResponse(role) {
  return role
    ? {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
        body: JSON.stringify({
          account: { username: 'ira.fixture', role },
          expiresAt: '2027-01-01T12:00:00Z',
        }),
      }
    : {
        status: 401,
        headers: {
          'Content-Type': 'application/problem+json',
          'Cache-Control': 'no-store',
          'WWW-Authenticate': 'Session realm="zapasOk"',
        },
        body: JSON.stringify({
          type: 'about:blank',
          title: 'Session required',
          status: 401,
          code: 'SESSION_REQUIRED',
        }),
      };
}

export function sessionResponse(role) {
  const { body, ...options } = discoveryResponse(role);
  return new globalThis.Response(body, options);
}

export const unavailableDiscovery = {
  status: 503,
  headers: {
    'Content-Type': 'application/problem+json',
    'Cache-Control': 'no-store',
  },
  body: JSON.stringify({
    type: 'about:blank',
    title: 'Service Unavailable',
    status: 503,
    code: 'SERVICE_UNAVAILABLE',
  }),
};
