import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { createAuthEndpoints } from '../../api/authEndpoints.js';
import { ApiError } from '../../api/client.js';
import { useAuth } from '../../auth/useAuth.js';
import { validateRecoveryEmail } from '../../auth/validation.js';
import styles from './ForgotPassword.module.css';
import { setRecoveryRequestContext } from './recoveryRequestContext.js';

export default function ForgotPassword() {
  const { request } = useAuth();
  const endpoints = useMemo(() => createAuthEndpoints(request), [request]);
  const navigate = useNavigate();
  const active = useRef(null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState('');
  const [retry, setRetry] = useState(null);

  useLayoutEffect(() => () => active.current?.abort(), []);

  useEffect(() => {
    if (!retry) return;
    const duration = retry.seconds * 1000;
    let timer;
    function allowRetryWhenDue() {
      const remaining =
        duration - (globalThis.performance.now() - retry.started);
      if (remaining <= 0) {
        setRetry(null);
        setFeedback('Тепер можна спробувати ще раз.');
      } else {
        timer = globalThis.setTimeout(
          allowRetryWhenDue,
          Math.min(remaining, 2_147_483_647),
        );
      }
    }
    allowRetryWhenDue();
    return () => globalThis.clearTimeout(timer);
  }, [retry]);

  async function submit(event) {
    event.preventDefault();
    if (active.current || retry) return;
    const form = event.currentTarget;
    const values = new globalThis.FormData(form);
    const rawEmail = values.get('email');
    const trimmed = typeof rawEmail === 'string' ? rawEmail.trim() : '';
    const email = validateRecoveryEmail(
      typeof rawEmail === 'string' ? rawEmail : '',
    );
    const invalid = {};
    if (trimmed === '') {
      invalid.email = 'Заповніть це поле.';
    } else if (email === null) {
      invalid.email = 'Перевірте формат введених даних.';
    }
    setErrors(invalid);
    setFeedback('');
    if (invalid.email) {
      form.elements.namedItem('email').focus();
      return;
    }

    const attempt = new globalThis.AbortController();
    active.current = attempt;
    setPending(true);
    try {
      const { retryAfterSeconds } = await endpoints.requestPasswordRecovery(
        { email },
        { signal: attempt.signal },
      );
      if (!attempt.signal.aborted) {
        setRecoveryRequestContext({
          email,
          deadline: globalThis.Date.now() + retryAfterSeconds * 1000,
        });
        navigate('/forgot-password/sent', { replace: true });
      }
    } catch (error) {
      if (attempt.signal.aborted || error?.name === 'AbortError') return;
      if (error instanceof ApiError) {
        setErrors({
          email: error.fieldErrors?.email?.join(' '),
        });
        if (error.status === 429 && error.retryAfterSeconds) {
          setRetry({
            seconds: error.retryAfterSeconds,
            started: globalThis.performance.now(),
          });
          setFeedback(
            `Забагато спроб. Спробуйте ще раз через ${error.retryAfterSeconds} с.`,
          );
        } else {
          setFeedback(error.message);
        }
      } else {
        setFeedback('Не вдалося надіслати запит. Спробуйте ще раз.');
      }
    } finally {
      active.current = null;
      if (!attempt.signal.aborted) setPending(false);
    }
  }

  return (
    <section aria-labelledby="forgot-password-heading">
      <Link className={styles.back} to="/login">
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
        Вхід
      </Link>
      <header className={styles.heading}>
        <span className={styles.icon} aria-hidden="true">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect width="18" height="11" x="3" y="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </span>
        <h1 id="forgot-password-heading">Відновлення пароля</h1>
        <p>
          Вкажіть пошту, на яку зареєстровано акаунт. Ми надішлемо посилання,
          щоб задати новий пароль.
        </p>
      </header>
      <form className={styles.form} noValidate onSubmit={submit}>
        <div className={styles.field}>
          <label htmlFor="forgot-password-email">Електронна пошта</label>
          <div className={styles.email}>
            <input
              id="forgot-password-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              readOnly={pending}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={
                errors.email ? 'forgot-password-email-error' : undefined
              }
            />
            <span className={styles.mail} aria-hidden="true">
              <svg
                width="20"
                height="20"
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
          </div>
          {errors.email && (
            <p
              id="forgot-password-email-error"
              className={styles.error}
              role="alert"
            >
              {errors.email}
            </p>
          )}
        </div>
        {feedback && (
          <p className={styles.feedback} role="alert">
            {feedback}
          </p>
        )}
        <button
          className={styles.submit}
          type="submit"
          aria-disabled={pending || Boolean(retry)}
        >
          Надіслати посилання
        </button>
        <p className={styles.status} role="status">
          {pending ? 'Надсилаємо посилання…' : ''}
        </p>
        <Link className={styles.recovery} to="/login">
          Повернутися до входу
        </Link>
      </form>
    </section>
  );
}
