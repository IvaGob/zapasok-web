import { NavigationLinks } from './Sidebar.jsx';
import styles from '../layouts/AppLayout.module.css';

export default function BottomNav({ items }) {
  return (
    <nav className={styles.bottomNav} aria-label="Нижня навігація">
      <NavigationLinks items={items} />
    </nav>
  );
}
