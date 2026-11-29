import { Outlet } from 'react-router';
import BottomNav from '../components/BottomNav.jsx';
import Sidebar from '../components/Sidebar.jsx';
import styles from './AppLayout.module.css';

export default function AppLayout({ items = [], alerts }) {
  return (
    <div className={styles.layout}>
      <Sidebar items={items} />
      <main className={styles.main}>
        {alerts && <div className={styles.alerts}>{alerts}</div>}
        <Outlet />
      </main>
      <BottomNav items={items} />
    </div>
  );
}
