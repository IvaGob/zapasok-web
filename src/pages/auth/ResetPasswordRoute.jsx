import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { createAuthEndpoints } from '../../api/authEndpoints.js';
import { ApiError } from '../../api/client.js';
import { useAuth } from '../../auth/useAuth.js';
import InvalidRecoveryLink from './InvalidRecoveryLink.jsx';
import NewPassword from './NewPassword.jsx';
import styles from './ResetPasswordRoute.module.css';

const canonicalRecoveryToken = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

// See specs/002-authentication/data-model.md, Recovery verification.masked account hint.
const maskedAccountHint =
  /^(?:[a-z0-9])?•••@(?=.{1,252}$)(?!xn--)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.(?!xn--)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+(?![\s\S])/u;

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
        if (
          typeof accountHint !== 'string' ||
          !maskedAccountHint.test(accountHint)
        ) {
          setResult({
            token,
            status: 'failed',
            message: 'Не вдалося перевірити посилання. Спробуйте ще раз.',
          });
          return;
        }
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
      <NewPassword
        token={token}
        accountHint={current.accountHint}
        onLinkUnusable={() => {
          setResult((previous) =>
            previous?.token === token ? { token, status: 'invalid' } : previous,
          );
        }}
      />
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
