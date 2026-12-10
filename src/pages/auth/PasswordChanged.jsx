import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import styles from './PasswordChanged.module.css';

// The confirmed outcome is carried only by this ephemeral success flag:
// never a password, token, or account data. See
// specs/002-authentication/data-model.md, Password change.ephemeral success flag.
function readConfirmed(state) {
  return (
    state !== null &&
    typeof state === 'object' &&
    state.passwordChanged === true
  );
}

export default function PasswordChanged() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [confirmed] = useState(() => readConfirmed(state));

  useEffect(() => {
    if (confirmed) {
      navigate('.', { replace: true, state: null });
    }
  }, [confirmed, navigate]);

  return (
    <section aria-labelledby="password-changed-heading">
      <header className={styles.heading}>
        {confirmed && (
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
            >
              <path d="m8.5 12.5 2.5 2.5 4.5-5" />
            </svg>
          </span>
        )}
        <h1 id="password-changed-heading">
          {confirmed ? 'Пароль змінено' : 'Вхід'}
        </h1>
      </header>
      <p className={styles.intro}>
        {confirmed
          ? 'Тепер увійдіть із новим паролем. На інших пристроях вхід доведеться повторити.'
          : 'Увійдіть, щоб продовжити роботу.'}
      </p>
      <Link className={styles.login} to="/login">
        Увійти
      </Link>
    </section>
  );
}
