import { http, HttpResponse } from 'msw';
import { createApiClient } from '../../src/api/client.js';

if (
  import.meta.env.MOCK_SERVE &&
  import.meta.env.DEV &&
  import.meta.env.VITE_USE_MOCKS === 'true'
) {
  const { startBrowserMocks } = await import('../../src/api/mocks/browser.js');
  await startBrowserMocks(
    http.get('/__fixtures__/browser-interception', () =>
      HttpResponse.json({ message: 'Запит перехоплено' }),
    ),
  );
}

const request = createApiClient();
const response = await request('/__fixtures__/browser-interception');
document.querySelector('[role="status"]').textContent = response.message;
