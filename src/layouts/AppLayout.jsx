import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useNavigate } from 'react-router';
import { ApiError } from '../api/client.js';
import BottomNav from '../components/BottomNav.jsx';
import Sidebar, {
  NavigationLinks,
  SignOutControl,
} from '../components/Sidebar.jsx';
import { AuthContext } from '../auth/useAuth.js';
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

function useSignOut() {
  const auth = useContext(AuthContext);
  const navigate = useNavigate();
  const active = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useLayoutEffect(() => () => active.current?.abort(), []);

  function signOut() {
    if (active.current) return;
    const attempt = new globalThis.AbortController();
    active.current = attempt;
    setPending(true);
    setError('');
    (async () => {
      try {
        await auth.signOut({ signal: attempt.signal });
        if (!attempt.signal.aborted) navigate('/login', { replace: true });
      } catch (caught) {
        if (attempt.signal.aborted || caught?.name === 'AbortError') return;
        setError(
          caught instanceof ApiError
            ? caught.message
            : 'Не вдалося вийти. Спробуйте ще раз.',
        );
      } finally {
        active.current = null;
        if (!attempt.signal.aborted) setPending(false);
      }
    })();
  }

  return auth?.signOut
    ? { pending, error, signOut }
    : { pending: false, error: '', signOut: null };
}

export default function AppLayout({ items = [], alerts }) {
  const { pending, error, signOut } = useSignOut();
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
      <Sidebar
        items={primary}
        administration={administration}
        signOut={signOut}
        signOutPending={pending}
        signOutError={error}
      />
      <main className={styles.main}>
        {alerts && <div className={styles.alerts}>{alerts}</div>}
        {(signOut || administration.length > 0) && (
          <header className={styles.mobileHeader}>
            <div className={styles.mobileControls}>
              {administration.length > 0 && (
                <MobileAdministration items={administration} />
              )}
              {signOut && (
                <SignOutControl
                  pending={pending}
                  error={error}
                  onClick={signOut}
                />
              )}
            </div>
            {error && <p role="alert">{error}</p>}
          </header>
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
