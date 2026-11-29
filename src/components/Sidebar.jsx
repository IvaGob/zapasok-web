import { NavLink } from 'react-router';
import styles from '../layouts/AppLayout.module.css';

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

export default function Sidebar({ items, administration }) {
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
    </aside>
  );
}
