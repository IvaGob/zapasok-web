import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../../api/client.js';
import { useAuth } from '../../auth/useAuth.js';
import {
  validateLegacyPassword,
  validateUsername,
} from '../../auth/validation.js';
import styles from './Login.module.css';

const desktop = '(min-width: 768px)';

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const active = useRef(null);
  const [pending, setPending] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState('');
  const [retry, setRetry] = useState(null);

  useLayoutEffect(() => () => active.current?.abort(), []);

  useEffect(() => {
    if (!globalThis.matchMedia) return;
    const screen = globalThis.matchMedia(desktop);
    function hideOnMobile(event) {
      if (!event.matches) setRevealed(false);
    }
    screen.addEventListener('change', hideOnMobile);
    return () => screen.removeEventListener('change', hideOnMobile);
  }, []);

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
    const rawUsername = values.get('username');
    const username = validateUsername(rawUsername);
    const password = validateLegacyPassword(values.get('password'));
    const invalid = {};
    if (username === null) {
      invalid.username = rawUsername.includes('@')
        ? 'Введіть логін. Електронна адреса використовується для відновлення пароля.'
        : 'Введіть логін.';
    }
    if (password === null) invalid.password = 'Введіть пароль.';
    setErrors(invalid);
    setFeedback('');
    const firstInvalid = Object.keys(invalid)[0];
    if (firstInvalid) {
      form.elements.namedItem(firstInvalid).focus();
      return;
    }

    const attempt = new globalThis.AbortController();
    active.current = attempt;
    setPending(true);
    try {
      await signIn({ username, password }, { signal: attempt.signal });
      if (!attempt.signal.aborted) navigate('/', { replace: true });
    } catch (error) {
      if (attempt.signal.aborted || error?.name === 'AbortError') return;
      if (error instanceof ApiError) {
        setErrors({
          username: error.fieldErrors?.username?.join(' '),
          password: error.fieldErrors?.password?.join(' '),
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
        setFeedback('Не вдалося увійти. Спробуйте ще раз.');
      }
    } finally {
      active.current = null;
      if (!attempt.signal.aborted) setPending(false);
    }
  }

  return (
    <section aria-labelledby="login-heading">
      <header className={styles.heading}>
        <h1 id="login-heading">Вхід</h1>
        <p>Увійдіть, щоб побачити залишки і попередження</p>
      </header>
      <form className={styles.form} noValidate onSubmit={submit}>
        <div className={styles.field}>
          <label htmlFor="login-username">Логін</label>
          <input
            id="login-username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            readOnly={pending}
            aria-invalid={Boolean(errors.username)}
            aria-describedby={
              errors.username ? 'login-username-error' : undefined
            }
          />
          {errors.username && (
            <p id="login-username-error" className={styles.error} role="alert">
              {errors.username}
            </p>
          )}
        </div>
        <div className={styles.field}>
          <label htmlFor="login-password">Пароль</label>
          <div className={styles.password}>
            <input
              id="login-password"
              name="password"
              type={revealed ? 'text' : 'password'}
              autoComplete="current-password"
              required
              readOnly={pending}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password ? 'login-password-error' : undefined
              }
            />
            <button
              className={styles.visibility}
              type="button"
              aria-controls="login-password"
              aria-label={revealed ? 'Приховати пароль' : 'Показати пароль'}
              onClick={() => setRevealed(!revealed)}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
                {revealed && <path d="m3 3 18 18" />}
              </svg>
            </button>
          </div>
          {errors.password && (
            <p id="login-password-error" className={styles.error} role="alert">
              {errors.password}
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
          Увійти
        </button>
        <p className={styles.status} role="status">
          {pending ? 'Виконуємо вхід…' : ''}
        </p>
        <Link className={styles.recovery} to="/forgot-password">
          Забули пароль?
        </Link>
      </form>
    </section>
  );
}
