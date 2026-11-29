import { defineConfig } from '@playwright/test';

const devUrl = 'http://127.0.0.1:5173';
const previewUrl = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 15_000,
  expect: { timeout: 5_000 },
  globalTimeout: 180_000,
  updateSnapshots: 'none',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    locale: 'uk-UA',
    timezoneId: 'UTC',
    colorScheme: 'light',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'dev', grepInvert: /@preview-only/, use: { baseURL: devUrl } },
    { name: 'preview', grepInvert: /@dev-only/, use: { baseURL: previewUrl } },
  ],
  webServer: [
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort',
      url: devUrl,
      env: { VITE_USE_MOCKS: 'true' },
      timeout: 30_000,
      reuseExistingServer: false,
    },
    {
      command:
        'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: previewUrl,
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
});
