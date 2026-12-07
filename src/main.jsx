import { createRoot } from 'react-dom/client';
import App from './App.jsx';

const container = document.getElementById('root');

async function bootstrap() {
  if (
    import.meta.env.MOCK_SERVE &&
    import.meta.env.DEV &&
    import.meta.env.VITE_USE_MOCKS === 'true'
  ) {
    const { createBrowserSessionHandlers, startBrowserMocks } =
      await import('./api/mocks/browser.js');
    await startBrowserMocks(...createBrowserSessionHandlers());
  }

  createRoot(container).render(<App />);
}

bootstrap().catch((error) => {
  globalThis.console.error(error);
  container.setAttribute('role', 'alert');
  container.textContent = 'Не вдалося запустити застосунок.';
});
