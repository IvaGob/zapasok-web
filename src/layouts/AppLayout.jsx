import { useId, useRef, useState } from 'react';
import { Outlet } from 'react-router';
import BottomNav from '../components/BottomNav.jsx';
import Sidebar, { NavigationLinks } from '../components/Sidebar.jsx';
import styles from './AppLayout.module.css';

function MobileAdministration({ items }) {
  const [expanded, setExpanded] = useState(false);
  const button = useRef(null);
  const panelId = useId();

  function close() {
    setExpanded(false);
    button.current.focus();
  }

  return (
    <header
      className={styles.mobileHeader}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) close();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded(!expanded)}
      >
        Адмінка
      </button>
      <nav id={panelId} aria-label="Адмінка" hidden={!expanded}>
        <NavigationLinks items={items} onNavigate={close} />
      </nav>
    </header>
  );
}

export default function AppLayout({ items = [], alerts }) {
  const links = items.map(({ drawing, ...item }) => ({
    ...item,
    icon: drawing ? (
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
        <path d={drawing} />
      </svg>
    ) : (
      item.icon
    ),
  }));
  const primary = links.filter(({ administration }) => !administration);
  const administration = links.filter((link) => link.administration);

  return (
    <div className={styles.layout}>
      <Sidebar items={primary} administration={administration} />
      <main className={styles.main}>
        {alerts && <div className={styles.alerts}>{alerts}</div>}
        {administration.length > 0 && (
          <MobileAdministration items={administration} />
        )}
        <Outlet />
      </main>
      <BottomNav
        items={primary.map(({ mobileLabel, ...link }) => ({
          ...link,
          label: mobileLabel ?? link.label,
        }))}
      />
    </div>
  );
}
