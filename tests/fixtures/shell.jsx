import '@fontsource-variable/inter';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import { useAuth } from '../../src/auth/useAuth.js';
import AppLayout from '../../src/layouts/AppLayout.jsx';
import RoutePlaceholder from '../../src/pages/RoutePlaceholder.jsx';
import RequireAuth from '../../src/routing/RequireAuth.jsx';
import { navigationFor } from '../../src/routing/routes.js';
import '../../src/styles/tokens.css';
import '../../src/styles/base.css';

function ShellLayout() {
  const { role } = useAuth();
  return <AppLayout items={navigationFor(role)} />;
}

function ShellApp() {
  return (
    <AuthProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route element={<ShellLayout />}>
              <Route index element={<RoutePlaceholder title="Сьогодні" />} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

const container = document.getElementById('root');

async function bootstrap() {
  if (
    import.meta.env.MOCK_SERVE &&
    import.meta.env.DEV &&
    import.meta.env.VITE_USE_MOCKS === 'true'
  ) {
    const { createBrowserSessionHandlers, startBrowserMocks } =
      await import('../../src/api/mocks/browser.js');
    await startBrowserMocks(...createBrowserSessionHandlers());
  }

  createRoot(container).render(<ShellApp />);
}

bootstrap().catch((error) => {
  globalThis.console.error(error);
  container.setAttribute('role', 'alert');
  container.textContent = 'Не вдалося запустити застосунок.';
});
