import { useEffect, useState } from 'react';
import { createAuthEndpoints } from '../api/authEndpoints.js';
import { createApiClient } from '../api/client.js';
import { AuthContext } from './useAuth.js';

const pending = { phase: 'pending', account: null };
const anonymous = { phase: 'anonymous', account: null };

function createSession(setIdentity) {
  const request = createApiClient();
  const { getCurrentSession, invalidateCsrf } = createAuthEndpoints(request);
  let flight;

  function cancelDiscovery() {
    const previous = flight;
    flight = undefined;
    previous?.controller.abort();
  }

  function invalidateSession() {
    cancelDiscovery();
    invalidateCsrf();
    setIdentity(anonymous);
  }

  const protectedRequest = createApiClient({
    onUnauthorized: invalidateSession,
  });

  function discoverSession() {
    if (flight) return flight.result;

    const controller = new globalThis.AbortController();
    const current = { controller };
    flight = current;
    setIdentity(pending);
    current.result = getCurrentSession({ signal: controller.signal })
      .then(
        ({ account }) => {
          if (flight !== current) return;
          invalidateCsrf();
          setIdentity({ phase: 'authenticated', account });
        },
        (error) => {
          if (flight !== current) return;
          setIdentity(
            error.code === 'SESSION_REQUIRED'
              ? anonymous
              : {
                  phase: 'retryableFailure',
                  account: null,
                  discoveryFailure:
                    error.code === 'SERVICE_UNAVAILABLE'
                      ? 'unavailable'
                      : error.kind,
                },
          );
        },
      )
      .finally(() => {
        if (flight === current) flight = undefined;
      });
    return current.result;
  }

  return {
    actions: { request, protectedRequest, invalidateSession, discoverSession },
    cancelDiscovery,
  };
}

export default function AuthProvider({ children }) {
  // See specs/002-authentication/data-model.md, Frontend identity.phase
  // and Frontend identity.validated account.
  const [identity, setIdentity] = useState(pending);
  const [session] = useState(() => createSession(setIdentity));

  useEffect(() => {
    let active = true;
    // Wait until the mount survives effect replay before sending the request.
    globalThis.queueMicrotask(() => {
      if (active) session.actions.discoverSession();
    });
    return () => {
      active = false;
      session.cancelDiscovery();
    };
  }, [session]);

  return (
    <AuthContext value={{ ...identity, ...session.actions }}>
      {children}
    </AuthContext>
  );
}
