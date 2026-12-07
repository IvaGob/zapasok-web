import { useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { createAuthEndpoints } from '../api/authEndpoints.js';
import { ApiError, createApiClient } from '../api/client.js';
import { AuthContext } from './useAuth.js';

const pending = { phase: 'pending', account: null };
const anonymous = { phase: 'anonymous', account: null };

function createSession(setIdentity) {
  const request = createApiClient();
  const { getCurrentSession, invalidateCsrf } = createAuthEndpoints(request);
  // See specs/002-authentication/data-model.md, Frontend identity's
  // monotonically advancing generation.
  let generation = 0;
  let controller = new globalThis.AbortController();
  let flight;

  function advanceGeneration() {
    generation += 1;
    const previous = controller;
    controller = new globalThis.AbortController();
    flight = undefined;
    previous.abort();
  }

  function invalidateSession() {
    advanceGeneration();
    invalidateCsrf();
    setIdentity(anonymous);
  }

  function protectedRequest(url, options, responseOptions) {
    const dispatched = generation;
    const callerSignal =
      options?.signal === undefined && url instanceof globalThis.Request
        ? url.signal
        : options?.signal;
    const signal = callerSignal
      ? globalThis.AbortSignal.any([controller.signal, callerSignal])
      : controller.signal;

    function checkRequest() {
      if (dispatched !== generation) {
        throw new globalThis.DOMException('Session changed', 'AbortError');
      }
      signal.throwIfAborted();
    }

    // Check again at settlement, after the shared client's decoding.
    return request(url, { ...options, signal }, responseOptions).then(
      (result) => {
        checkRequest();
        return result;
      },
      (error) => {
        checkRequest();
        if (
          error instanceof ApiError &&
          error.kind === 'http' &&
          error.status === 401 &&
          responseOptions?.unauthorizedContext !== null
        ) {
          invalidateSession();
        }
        throw error;
      },
    );
  }

  function discoverSession() {
    return flight?.result ?? restoreSession();
  }

  function restoreSession() {
    advanceGeneration();
    const current = { generation };
    flight = current;
    setIdentity(pending);
    current.result = getCurrentSession({ signal: controller.signal })
      .then(
        ({ account }) => {
          if (current.generation !== generation) return;
          invalidateCsrf();
          setIdentity({ phase: 'authenticated', account });
        },
        (error) => {
          if (current.generation !== generation) return;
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
    actions: {
      request,
      protectedRequest,
      invalidateSession,
      discoverSession,
    },
    advanceGeneration,
    restoreSession,
  };
}

export default function AuthProvider({ children }) {
  // See specs/002-authentication/data-model.md, Frontend identity.phase
  // and Frontend identity.validated account.
  const [identity, setIdentity] = useState(pending);
  const [session] = useState(() => createSession(setIdentity));

  useLayoutEffect(() => {
    function onPageShow(event) {
      if (event.persisted) {
        // Close the guard before paint, including after restoration on a public route.
        flushSync(() => {
          session.restoreSession();
        });
      }
    }

    globalThis.addEventListener('pageshow', onPageShow);
    return () => globalThis.removeEventListener('pageshow', onPageShow);
  }, [session]);

  useEffect(() => {
    let active = true;
    // Wait until the mount survives effect replay before sending the request.
    globalThis.queueMicrotask(() => {
      if (active) session.actions.discoverSession();
    });
    return () => {
      active = false;
      session.advanceGeneration();
    };
  }, [session]);

  return (
    <AuthContext value={{ ...identity, ...session.actions }}>
      {children}
    </AuthContext>
  );
}
