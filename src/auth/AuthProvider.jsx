import { useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { createAuthEndpoints } from '../api/authEndpoints.js';
import { ApiError, createApiClient } from '../api/client.js';
import { AuthContext } from './useAuth.js';

const pending = { phase: 'pending', account: null };
const anonymous = { phase: 'anonymous', account: null };

function createSession(setIdentity) {
  const request = createApiClient();
  const endpoints = createAuthEndpoints(request);
  const { getCurrentSession, invalidateCsrf } = endpoints;
  // Guard the protected response boundary with the role published for the
  // current generation. Employee payloads must omit Owner-only fields at
  // every depth; an unsafe payload is rejected before any caller can use it.
  let currentRole = null;
  const restrictedFields = new Set([
    'purchaseBanner',
    'recommendedOrderQuantity',
  ]);

  function publishIdentity(identity) {
    currentRole = identity?.account?.role ?? null;
    setIdentity(identity);
  }

  function hasRestrictedField(value) {
    const stack = [value];
    while (stack.length > 0) {
      const current = stack.pop();
      if (Array.isArray(current)) {
        stack.push(...current);
      } else if (current !== null && typeof current === 'object') {
        for (const field of restrictedFields) {
          if (Object.hasOwn(current, field)) return true;
        }
        stack.push(...Object.values(current));
      }
    }
    return false;
  }

  // See specs/002-authentication/data-model.md, Frontend identity's
  // monotonically advancing generation.
  let generation = 0;
  let controller = new globalThis.AbortController();
  let flight;
  // See specs/002-authentication/data-model.md, Frontend identity's
  // one active session-changing operation.
  let mutation;

  function advanceGeneration() {
    generation += 1;
    currentRole = null;
    const previous = controller;
    controller = new globalThis.AbortController();
    flight = undefined;
    previous.abort();
  }

  function invalidateSession() {
    advanceGeneration();
    invalidateCsrf();
    publishIdentity(anonymous);
  }

  async function changeSession(send, reconcile, viewSignal) {
    viewSignal?.throwIfAborted();
    if (mutation) {
      throw new globalThis.DOMException(
        'Session change in progress',
        'AbortError',
      );
    }

    const operation = new globalThis.AbortController();
    const dispatched = generation;
    mutation = operation;
    try {
      let result;
      try {
        result = await send(operation.signal);
      } catch (error) {
        viewSignal?.throwIfAborted();
        throw error;
      }
      operation.signal.throwIfAborted();
      if (dispatched !== generation) {
        // An independent check may have read the cookie before the mutation
        // completed. Read it again instead of adopting an older payload.
        restoreSession();
        throw new globalThis.DOMException('Session changed', 'AbortError');
      }
      advanceGeneration();
      // The endpoint has already retired the proof for the previous cookie.
      publishIdentity(reconcile(result));
      viewSignal?.throwIfAborted();
      return result;
    } finally {
      mutation = undefined;
    }
  }

  function signIn(credentials, { signal } = {}) {
    return changeSession(
      (operationSignal) =>
        endpoints.signIn(credentials, { signal: operationSignal }),
      ({ account }) => ({ phase: 'authenticated', account }),
      signal,
    );
  }

  function signOut({ signal } = {}) {
    return changeSession(
      (operationSignal) =>
        endpoints.signOut({
          signal: operationSignal,
          acceptMissingSession: true,
        }),
      () => anonymous,
      signal,
    );
  }

  function resetPassword(payload, { signal } = {}) {
    // See specs/002-authentication/data-model.md, Frontend identity:
    // monotonically advancing generation and one active
    // session-changing operation. A confirmed reset advances the
    // generation and retires CSRF before any route transition; the
    // reconcile below runs inside changeSession, before the caller
    // can navigate and even if the calling view has detached.
    return changeSession(
      (operationSignal) =>
        endpoints.resetPassword(payload, { signal: operationSignal }),
      () => {
        invalidateCsrf();
        return anonymous;
      },
      signal,
    );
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
        if (currentRole !== 'Owner' && hasRestrictedField(result)) {
          throw new ApiError(
            'decode',
            'Отримано неочікувану відповідь. Спробуйте ще раз.',
          );
        }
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
    publishIdentity(pending);
    current.result = getCurrentSession({ signal: controller.signal })
      .then(
        ({ account }) => {
          if (current.generation !== generation) return;
          invalidateCsrf();
          publishIdentity({ phase: 'authenticated', account });
        },
        (error) => {
          if (current.generation !== generation) return;
          publishIdentity(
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
      signIn,
      signOut,
      resetPassword,
    },
    dispose() {
      advanceGeneration();
      mutation?.abort();
    },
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
      session.dispose();
    };
  }, [session]);

  return (
    <AuthContext value={{ ...identity, ...session.actions }}>
      {children}
    </AuthContext>
  );
}
