import { Outlet, Route, Routes } from 'react-router';
import AppLayout from '../layouts/AppLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import RoutePlaceholder from '../pages/RoutePlaceholder.jsx';
import RequireAuth from './RequireAuth.jsx';
import RequireOwner from './RequireOwner.jsx';
import { routes } from './routes.js';
import styles from './AppRouter.module.css';

const homeNavigation = [{ to: '/', label: routes.authenticated[0].label }];

function placeholderRoute({ path, label }) {
  return (
    <Route
      key={path}
      path={path}
      element={
        path === '/login' ? (
          <>
            <RoutePlaceholder
              title="ЗапасОк"
              description="Система обліку запасів"
            />
            <h2 className={styles.loginHeading}>{label}</h2>
          </>
        ) : (
          <RoutePlaceholder title={label} />
        )
      }
    />
  );
}

export default function AppRouter() {
  return (
    <Routes>
      <Route
        element={
          <PublicLayout>
            <Outlet />
          </PublicLayout>
        }
      >
        {routes.public.map(placeholderRoute)}
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout items={homeNavigation} />}>
          {routes.authenticated.map(placeholderRoute)}
          <Route element={<RequireOwner />}>
            {routes.owner.map(placeholderRoute)}
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
