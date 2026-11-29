import { Outlet, Route, Routes } from 'react-router';
import { AuthContext, useAuth } from '../auth/useAuth.js';
import AppLayout from '../layouts/AppLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import NotFound from '../pages/NotFound.jsx';
import RoutePlaceholder from '../pages/RoutePlaceholder.jsx';
import RequireAuth from './RequireAuth.jsx';
import RequireOwner from './RequireOwner.jsx';
import { navigationFor, routes } from './routes.js';
import styles from './AppRouter.module.css';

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
  const session = useAuth();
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
        <Route
          element={
            <AuthContext
              value={{ ...session, request: session.protectedRequest }}
            >
              <AppLayout items={navigationFor(session.role)} />
            </AuthContext>
          }
        >
          {routes.authenticated.map(placeholderRoute)}
          <Route element={<RequireOwner />}>
            {routes.owner.map(placeholderRoute)}
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
