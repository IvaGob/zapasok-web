import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { createAuthEndpoints } from '../../api/authEndpoints.js';
import { ApiError } from '../../api/client.js';
import { useAuth } from '../../auth/useAuth.js';
import InvalidRecoveryLink from './InvalidRecoveryLink.jsx';
import styles from './ResetPasswordRoute.module.css';

const canonicalRecoveryToken = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

function readToken(search) {
  const tokens = new globalThis.URLSearchParams(search).getAll('token');
  if (tokens.length !== 1) return null;
  const [token] = tokens;
  return canonicalRecoveryToken.test(token) ? token : null;
}

// See specs/002-authentication/data-model.md, Recovery verification.masked account hint.
function isUnusableLink(error) {
  return (
    error instanceof ApiError &&
    (error.code === 'RECOVERY_LINK_UNUSABLE' || error.status === 410)
  );
}

export default function ResetPasswordRoute() {
  const { request } = useAuth();
  const endpoints = useMemo(() => createAuthEndpoints(request), [request]);
  const { search } = useLocation();
  const token = readToken(search);
  const active = useRef(null);
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (token === null) return undefined;
    const attempt = new globalThis.AbortController();
    active.current?.abort();
    active.current = attempt;
    let cancelled = false;
    (async () => {
      try {
        const { accountHint } = await endpoints.verifyRecoveryLink(
          { token },
          { signal: attempt.signal },
        );
        if (cancelled || attempt.signal.aborted) return;
        setResult({ token, status: 'verified', accountHint });
      } catch (error) {
        if (cancelled || attempt.signal.aborted) return;
        if (error?.name === 'AbortError') return;
        if (isUnusableLink(error)) {
          setResult({ token, status: 'invalid' });
        } else {
          setResult({
            token,
            status: 'failed',
            message:
              error instanceof ApiError
                ? error.message
                : 'Не вдалося надіслати запит. Спробуйте ще раз.',
          });
        }
      } finally {
        if (active.current === attempt) active.current = null;
      }
    })();
    return () => {
      cancelled = true;
      attempt.abort();
      if (active.current === attempt) active.current = null;
    };
  }, [endpoints, token, nonce]);

  if (token === null) {
    return <InvalidRecoveryLink />;
  }

  const current = result && result.token === token ? result : null;

  if (current?.status === 'invalid') {
    return <InvalidRecoveryLink />;
  }

  if (current?.status === 'verified') {
    return (
      <section aria-labelledby="reset-password-heading">
        <header className={styles.heading}>
          <h1 id="reset-password-heading">Новий пароль</h1>
        </header>
        <p className={styles.address}>{current.accountHint}</p>
      </section>
    );
  }

  if (current?.status === 'failed') {
    return (
      <section aria-labelledby="reset-password-failed-heading">
        <header className={styles.heading}>
          <h1 id="reset-password-failed-heading">
            Не вдалося перевірити посилання
          </h1>
        </header>
        <p className={styles.feedback} role="alert">
          {current.message}
        </p>
        <button
          className={styles.retry}
          type="button"
          onClick={() => {
            setResult(null);
            setNonce((value) => value + 1);
          }}
        >
          Спробувати ще раз
        </button>
      </section>
    );
  }

  return (
    <section>
      <p className={styles.status} role="status">
        Перевіряємо посилання…
      </p>
    </section>
  );
}
