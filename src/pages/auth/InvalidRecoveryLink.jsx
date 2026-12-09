import { Link } from 'react-router';
import styles from './InvalidRecoveryLink.module.css';

export default function InvalidRecoveryLink() {
  return (
    <section aria-labelledby="invalid-recovery-link-heading">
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
            width="36"
            height="36"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
        </span>
        <h1 id="invalid-recovery-link-heading">Посилання недійсне</h1>
      </header>
      <p className={styles.intro}>
        Посилання діє 1 годину і спрацьовує лише один раз. Запросіть нове, це
        займе хвилину.
      </p>
      <Link className={styles.newLink} to="/forgot-password">
        Надіслати нове посилання
      </Link>
      <Link className={styles.login} to="/login">
        Повернутися до входу
      </Link>
    </section>
  );
}
