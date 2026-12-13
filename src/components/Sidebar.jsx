import { NavLink } from 'react-router';
import styles from '../layouts/AppLayout.module.css';

const logoutIcon = (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    focusable="false"
  >
    <path d="M7 3H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h3 M13 6l4 4-4 4 M17 10H7" />
  </svg>
);

export function NavigationLinks({ items, onNavigate }) {
  return (
    <ul className={styles.links}>
      {items.map(({ to, label, icon }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={to === '/receive' ? styles.receiveLink : undefined}
          >
            {icon && <span aria-hidden="true">{icon}</span>}
            {label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

export function SignOutControl({ pending, error, onClick }) {
  return (
    <div className={styles.signOut}>
      <button
        type="button"
        className={styles.signOutButton}
        disabled={pending}
        aria-disabled={pending || undefined}
        onClick={onClick}
      >
        <span aria-hidden="true">{logoutIcon}</span>
        {pending ? 'Виходимо…' : 'Вийти'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export default function Sidebar({
  items,
  administration,
  signOut,
  signOutPending,
  signOutError,
}) {
  return (
    <aside className={styles.sidebar} aria-label="Бічна панель">
      <div className={styles.brand}>
        <span aria-hidden="true">✓</span>
        ЗапасОк
      </div>
      <nav aria-label="Основна навігація">
        <NavigationLinks items={items} />
        {administration?.length > 0 && (
          <section aria-label="Адмінка" className={styles.administration}>
            <h2>Адмінка</h2>
            <NavigationLinks items={administration} />
          </section>
        )}
      </nav>
      {signOut && (
        <SignOutControl
          pending={signOutPending}
          error={signOutError}
          onClick={signOut}
        />
      )}
    </aside>
  );
}
