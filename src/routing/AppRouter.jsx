import { Outlet, Route, Routes } from 'react-router';
import { useAuth } from '../auth/useAuth.js';
import AppLayout from '../layouts/AppLayout.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import ForgotPassword from '../pages/auth/ForgotPassword.jsx';
import RecoveryEmailSent from '../pages/auth/RecoveryEmailSent.jsx';
import PasswordChanged from '../pages/auth/PasswordChanged.jsx';
import ResetPasswordRoute from '../pages/auth/ResetPasswordRoute.jsx';
import Login from '../pages/auth/Login.jsx';
import NotFound from '../pages/NotFound.jsx';
import RoutePlaceholder from '../pages/RoutePlaceholder.jsx';
import ProductPage from '../pages/ProductPage.jsx';
import ProductsAdminPage from '../pages/ProductsAdminPage.jsx';
import PurchasePage from '../pages/PurchasePage.jsx';
import SuppliersAdminPage from '../pages/SuppliersAdminPage.jsx';
import ReceivePage from '../pages/ReceivePage.jsx';
import ShiftClosePage from '../pages/ShiftClosePage.jsx';
import StockPage from '../pages/StockPage.jsx';
import TodayPage from '../pages/TodayPage.jsx';
import RequireAuth from './RequireAuth.jsx';
import RequireOwner from './RequireOwner.jsx';
import { navigationFor, routes } from './routes.js';

function placeholderRoute({ path, label }) {
  return (
    <Route
      key={path}
      path={path}
      element={<RoutePlaceholder title={label} />}
    />
  );
}

export default function AppRouter() {
  const { role } = useAuth();
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicLayout branded>
            <Login />
          </PublicLayout>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicLayout branded>
            <ForgotPassword />
          </PublicLayout>
        }
      />
      <Route
        path="/forgot-password/sent"
        element={
          <PublicLayout branded>
            <RecoveryEmailSent />
          </PublicLayout>
        }
      />
      <Route
        path="/reset-password"
        element={
          <PublicLayout branded>
            <ResetPasswordRoute />
          </PublicLayout>
        }
      />
      <Route
        path="/reset-password/done"
        element={
          <PublicLayout branded>
            <PasswordChanged />
          </PublicLayout>
        }
      />
      <Route
        element={
          <PublicLayout>
            <Outlet />
          </PublicLayout>
        }
      >
        {routes.public
          .filter(
            ({ path }) =>
              path !== '/login' &&
              path !== '/forgot-password' &&
              path !== '/forgot-password/sent' &&
              path !== '/reset-password' &&
              path !== '/reset-password/done',
          )
          .map(placeholderRoute)}
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout items={navigationFor(role)} />}>
          <Route path="/" element={<TodayPage />} />
          <Route path="/stock" element={<StockPage />} />
          <Route path="/stock/:id" element={<ProductPage />} />
          <Route path="/receive" element={<ReceivePage />} />
          <Route path="/shift" element={<ShiftClosePage />} />
          {routes.authenticated
            .filter(
              ({ path }) =>
                path !== '/' &&
                path !== '/stock' &&
                path !== '/stock/:id' &&
                path !== '/receive' &&
                path !== '/shift',
            )
            .map(placeholderRoute)}
          <Route element={<RequireOwner />}>
            <Route path="/purchase" element={<PurchasePage />} />
            <Route path="/products" element={<ProductsAdminPage />} />
            <Route path="/suppliers" element={<SuppliersAdminPage />} />
            {routes.owner
              .filter(
                ({ path }) =>
                  path !== '/purchase' &&
                  path !== '/products' &&
                  path !== '/suppliers',
              )
              .map(placeholderRoute)}
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
