import { createRoot } from 'react-dom/client';
import App from './App.jsx';

const container = document.getElementById('root');
const liveReloadKey = 'zapasok-live-sw-cleanup-reload';

async function clearStaleMockServiceWorker() {
  const serviceWorker = globalThis.navigator?.serviceWorker;
  if (!serviceWorker) return true;
  const scriptUrl = `${globalThis.location.origin}/mockServiceWorker.js`;
  const registrations = await serviceWorker.getRegistrations();
  await Promise.all(
    registrations
      .filter((registration) =>
        [
          registration.active,
          registration.waiting,
          registration.installing,
        ].some((worker) => worker?.scriptURL === scriptUrl),
      )
      .map((registration) => registration.unregister()),
  );
  if (!serviceWorker.controller) return true;
  if (globalThis.sessionStorage.getItem(liveReloadKey)) return false;
  globalThis.sessionStorage.setItem(liveReloadKey, '1');
  globalThis.location.reload();
  return false;
}

async function bootstrap() {
  if (
    import.meta.env.MOCK_SERVE &&
    import.meta.env.DEV &&
    import.meta.env.VITE_USE_MOCKS === 'true'
  ) {
    globalThis.sessionStorage.removeItem(liveReloadKey);
    const { createBrowserSessionHandlers, startBrowserMocks } =
      await import('./api/mocks/browser.js');
    await startBrowserMocks(...createBrowserSessionHandlers());
  } else if (
    import.meta.env.MOCK_SERVE &&
    import.meta.env.DEV &&
    import.meta.env.VITE_USE_MOCKS !== 'true'
  ) {
    if (!(await clearStaleMockServiceWorker())) {
      if (!globalThis.navigator?.serviceWorker?.controller) return;
      container.setAttribute('role', 'alert');
      container.textContent =
        'Не вдалося запустити застосунок. Закрийте всі вкладки застосунку та відкрийте сторінку знову.';
      return;
    }
  }

  createRoot(container).render(<App />);
}

bootstrap().catch((error) => {
  globalThis.console.error(error);
  container.setAttribute('role', 'alert');
  container.textContent = 'Не вдалося запустити застосунок.';
});
