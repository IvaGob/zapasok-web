import { useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../../api/client.js';
import { useAuth } from '../../auth/useAuth.js';
import { validateResetPassword } from '../../auth/validation.js';
import styles from './NewPassword.module.css';

const clientMessages = {
  invalid_unicode: 'Введіть коректні символи.',
  invalid_format: 'Перевірте формат введених даних.',
  too_short: 'Значення закоротке.',
  too_long: 'Значення задовге.',
  all_decimal_digits: 'Пароль не може складатися лише з цифр.',
  all_whitespace: 'Пароль не може складатися лише з пробільних символів.',
  confirmation_mismatch: 'Паролі не збігаються.',
};

// Live rule hints only; the submit gate always runs the full validation.
// See specs/002-authentication/data-model.md, Password change.exact new
// password and Password change.exact confirmation.
function lengthRuleMet(password) {
  return [...password].length >= 8;
}

function allDecimalDigits(password) {
  if (password === '') return false;
  const points = [...password];
  const candidate =
    points.length > 128
      ? points.slice(0, 8).join('')
      : password + '0'.repeat(Math.max(0, 8 - points.length));
  return (
    validateResetPassword(candidate, candidate).outcome === 'all_decimal_digits'
  );
}

function allWhitespace(password) {
  if (password === '') return false;
  const stripped = password.replace(/[\r\n]/gu, '');
  const candidate =
    stripped + ' '.repeat(Math.max(0, 8 - [...stripped].length));
  return (
    validateResetPassword(candidate, candidate).outcome === 'all_whitespace'
  );
}

function confirmationRuleMet(password, confirmation) {
  return confirmation !== '' && password === confirmation;
}

// See specs/002-authentication/data-model.md, Recovery
// verification.masked account hint: only the validated mask is shown.
function isUnusableLink(error) {
  return (
    error instanceof ApiError &&
    (error.code === 'RECOVERY_LINK_UNUSABLE' || error.status === 410)
  );
}

function Rule({ met, children }) {
  return (
    <li className={met ? styles.ruleMet : styles.ruleUnmet}>
      <span className={styles.ruleIcon} aria-hidden="true">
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
          <circle cx="12" cy="12" r="9" />
          {met ? <path d="m8.5 12.5 2.5 2.5 4.5-5" /> : <path d="M8 12h8" />}
        </svg>
      </span>
      <span>
        {children}
        <span className={styles.visuallyHidden}>
          {met ? ' — виконано' : ' — не виконано'}
        </span>
      </span>
    </li>
  );
}

export default function NewPassword({ token, accountHint, onLinkUnusable }) {
  const { resetPassword } = useAuth();
  const navigate = useNavigate();
  const active = useRef(null);
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [revealPassword, setRevealPassword] = useState(false);
  const [revealConfirmation, setRevealConfirmation] = useState(false);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState('');

  useLayoutEffect(() => () => active.current?.abort(), []);

  const rules = [
    { met: lengthRuleMet(password), label: 'Щонайменше 8 символів' },
    {
      met: password !== '' && !allDecimalDigits(password),
      label: 'Не складається лише з цифр',
    },
    {
      met: password !== '' && !allWhitespace(password),
      label: 'Не складається лише з пробільних символів',
    },
    {
      met: confirmationRuleMet(password, confirmation),
      label: 'Паролі збігаються',
    },
  ];

  async function submit(event) {
    event.preventDefault();
    if (active.current) return;
    const form = event.currentTarget;
    // Exact entered strings: no trimming or normalization. See
    // specs/002-authentication/data-model.md, Password change.token,
    // Password change.exact new password and
    // Password change.exact confirmation.
    const outcome = validateResetPassword(password, confirmation);
    if (outcome.outcome !== 'accept') {
      const message = clientMessages[outcome.outcome];
      if (outcome.outcome === 'confirmation_mismatch') {
        setErrors({ passwordConfirmation: message });
        form.elements.namedItem('passwordConfirmation')?.focus();
      } else {
        setErrors({ password: message });
        form.elements.namedItem('password')?.focus();
      }
      setFeedback('');
      return;
    }

    const attempt = new globalThis.AbortController();
    active.current = attempt;
    setPending(true);
    setErrors({});
    setFeedback('');
    try {
      await resetPassword(
        { token, password, passwordConfirmation: confirmation },
        { signal: attempt.signal },
      );
      if (attempt.signal.aborted) return;
      // Ephemeral success flag only: no token or password in navigation
      // state. See specs/002-authentication/data-model.md, Password
      // change.ephemeral success flag.
      navigate('/reset-password/done', {
        replace: true,
        state: { passwordChanged: true },
      });
    } catch (error) {
      if (attempt.signal.aborted || error?.name === 'AbortError') return;
      if (isUnusableLink(error)) {
        setPassword('');
        setConfirmation('');
        setRevealPassword(false);
        setRevealConfirmation(false);
        onLinkUnusable();
        return;
      }
      if (error instanceof ApiError) {
        const passwordError = error.fieldErrors?.password?.join(' ');
        const confirmationError =
          error.fieldErrors?.passwordConfirmation?.join(' ');
        if (passwordError || confirmationError) {
          setErrors({
            password: passwordError,
            passwordConfirmation: confirmationError,
          });
          form.elements
            .namedItem(passwordError ? 'password' : 'passwordConfirmation')
            ?.focus();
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
    <section aria-labelledby="new-password-heading">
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
        <h1 id="new-password-heading">Новий пароль</h1>
        <p>Для акаунта {accountHint}</p>
      </header>
      <form className={styles.form} noValidate onSubmit={submit}>
        <div className={styles.field}>
          <label htmlFor="new-password">Новий пароль</label>
          <div className={styles.password}>
            <input
              id="new-password"
              name="password"
              type={revealPassword ? 'text' : 'password'}
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              required
              readOnly={pending}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password ? 'new-password-error' : undefined
              }
            />
            <button
              className={styles.visibility}
              type="button"
              aria-controls="new-password"
              aria-label={
                revealPassword
                  ? 'Приховати новий пароль'
                  : 'Показати новий пароль'
              }
              onClick={() => {
                if (!pending) setRevealPassword(!revealPassword);
              }}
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
                {revealPassword && <path d="m3 3 18 18" />}
              </svg>
            </button>
          </div>
          {errors.password && (
            <p id="new-password-error" className={styles.error} role="alert">
              {errors.password}
            </p>
          )}
        </div>
        <div className={styles.field}>
          <label htmlFor="new-password-confirmation">Повторіть пароль</label>
          <div className={styles.password}>
            <input
              id="new-password-confirmation"
              name="passwordConfirmation"
              type={revealConfirmation ? 'text' : 'password'}
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              required
              readOnly={pending}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              aria-invalid={Boolean(errors.passwordConfirmation)}
              aria-describedby={
                errors.passwordConfirmation
                  ? 'new-password-confirmation-error'
                  : undefined
              }
            />
            <button
              className={styles.visibility}
              type="button"
              aria-controls="new-password-confirmation"
              aria-label={
                revealConfirmation
                  ? 'Приховати підтвердження пароля'
                  : 'Показати підтвердження пароля'
              }
              onClick={() => {
                if (!pending) setRevealConfirmation(!revealConfirmation);
              }}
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
                {revealConfirmation && <path d="m3 3 18 18" />}
              </svg>
            </button>
          </div>
          {errors.passwordConfirmation && (
            <p
              id="new-password-confirmation-error"
              className={styles.error}
              role="alert"
            >
              {errors.passwordConfirmation}
            </p>
          )}
        </div>
        <div className={styles.rules}>
          <ul>
            {rules.map((rule) => (
              <Rule key={rule.label} met={rule.met}>
                {rule.label}
              </Rule>
            ))}
          </ul>
        </div>
        {feedback && (
          <p className={styles.feedback} role="alert">
            {feedback}
          </p>
        )}
        <button className={styles.submit} type="submit" aria-disabled={pending}>
          Зберегти пароль
        </button>
        <p className={styles.status} role="status">
          {pending ? 'Зберігаємо пароль…' : ''}
        </p>
      </form>
    </section>
  );
}
