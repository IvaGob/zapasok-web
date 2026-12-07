import { createRoot } from 'react-dom/client';
import App from './App.jsx';

const container = document.getElementById('root');

async function bootstrap() {
  let initialRole = null;
  if (
    import.meta.env.MOCK_SERVE &&
    import.meta.env.DEV &&
    import.meta.env.VITE_USE_MOCKS === 'true'
  ) {
    const { createBrowserSessionHandlers, startBrowserMocks } =
      await import('./api/mocks/browser.js');
    await startBrowserMocks(...createBrowserSessionHandlers());
    const { resolveMockRole } = await import('./api/mocks/sessionFixture.js');
    initialRole = resolveMockRole(import.meta.env.VITE_MOCK_ROLE);
  }

  createRoot(container).render(<App initialRole={initialRole} />);
}

bootstrap().catch((error) => {
  globalThis.console.error(error);
  container.setAttribute('role', 'alert');
  container.textContent = 'Не вдалося запустити застосунок.';
});
