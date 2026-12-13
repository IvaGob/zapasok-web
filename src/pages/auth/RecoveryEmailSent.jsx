import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { createAuthEndpoints } from '../../api/authEndpoints.js';
import { ApiError } from '../../api/client.js';
import { useAuth } from '../../auth/useAuth.js';
import { maskRecoveryEmail } from '../../auth/validation.js';
import styles from './RecoveryEmailSent.module.css';
import {
  getRecoveryRequestContext,
  setRecoveryRequestContext,
} from './recoveryRequestContext.js';

function remainingSeconds(deadline, currentTime) {
  return Math.max(0, Math.ceil((deadline - currentTime) / 1000));
}

function formatWait(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export default function RecoveryEmailSent() {
  const { request } = useAuth();
  const endpoints = useMemo(() => createAuthEndpoints(request), [request]);
  const active = useRef(null);
  const [context, setContextState] = useState(() =>
    getRecoveryRequestContext(),
  );
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [now, setNow] = useState(() => globalThis.Date.now());

  useLayoutEffect(() => () => active.current?.abort(), []);

  const masked =
    context && typeof context.email === 'string'
      ? maskRecoveryEmail(context.email)
      : null;
  const hasContext =
    masked !== null && context !== null && Number.isFinite(context.deadline);
  const remaining = hasContext ? remainingSeconds(context.deadline, now) : 0;

  useEffect(() => {
    if (!hasContext || remaining <= 0) return undefined;
    const timer = globalThis.setInterval(
      () => setNow(globalThis.Date.now()),
      250,
    );
    return () => globalThis.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasContext, context?.deadline]);

  async function resend(event) {
    event.preventDefault();
    if (!hasContext || active.current) return;
    if (remainingSeconds(context.deadline, globalThis.Date.now()) > 0) return;

    const attempt = new globalThis.AbortController();
    active.current = attempt;
    setPending(true);
    setFeedback('');
    try {
      const { retryAfterSeconds } = await endpoints.requestPasswordRecovery(
        { email: context.email },
        { signal: attempt.signal },
      );
      if (attempt.signal.aborted) return;
      const next = {
        email: context.email,
        deadline: globalThis.Date.now() + retryAfterSeconds * 1000,
      };
      setRecoveryRequestContext(next);
      setContextState(next);
      setNow(globalThis.Date.now());
      setFeedback('');
    } catch (error) {
      if (attempt.signal.aborted || error?.name === 'AbortError') return;
      if (error instanceof ApiError && error.status === 429) {
        const wait = error.retryAfterSeconds ?? 60;
        const next = {
          email: context.email,
          deadline: globalThis.Date.now() + wait * 1000,
        };
        setRecoveryRequestContext(next);
        setContextState(next);
        setNow(globalThis.Date.now());
        setFeedback(`Забагато спроб. Спробуйте ще раз через ${wait} с.`);
      } else if (error instanceof ApiError) {
        setFeedback(error.message);
      } else {
        setFeedback('Не вдалося надіслати запит. Спробуйте ще раз.');
      }
    } finally {
      active.current = null;
      if (!attempt.signal.aborted) setPending(false);
    }
  }

  return (
    <section aria-labelledby="recovery-email-sent-heading">
      <Link className={styles.back} to="/forgot-password">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m14 6-6 6 6 6" />
        </svg>
        Назад
      </Link>
      <header className={styles.heading}>
        <span className={styles.icon} aria-hidden="true">
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect width="20" height="16" x="2" y="4" rx="2" />
            <path d="m22 7-10 6L2 7" />
          </svg>
        </span>
        <h1 id="recovery-email-sent-heading">Перевірте пошту</h1>
      </header>
      {hasContext ? (
        <>
          <p className={styles.intro}>
            Ми надіслали посилання для зміни пароля на адресу
          </p>
          <p className={styles.address}>{masked}</p>
          <p className={styles.guidance}>
            Посилання діє 1 годину. Якщо листа немає, перевірте папку «Спам».
          </p>
          {feedback && (
            <p className={styles.feedback} role="alert">
              {feedback}
            </p>
          )}
          <form className={styles.form} onSubmit={resend} noValidate>
            <button
              className={styles.resend}
              type="submit"
              aria-disabled={pending || remaining > 0}
            >
              Надіслати ще раз
            </button>
            {remaining > 0 && (
              <p className={styles.wait}>
                Повторно можна через {formatWait(remaining)}
              </p>
            )}
            <p className={styles.status} role="status">
              {pending ? 'Надсилаємо посилання…' : ''}
            </p>
          </form>
          <Link className={styles.login} to="/login">
            Повернутися до входу
          </Link>
        </>
      ) : (
        <>
          <p className={styles.intro}>
            Запитайте посилання для зміни пароля ще раз або поверніться до
            входу.
          </p>
          <div className={styles.fallback}>
            <Link className={styles.login} to="/forgot-password">
              Заповнити форму відновлення
            </Link>
            <Link className={styles.login} to="/login">
              Повернутися до входу
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
