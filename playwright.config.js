import { defineConfig } from '@playwright/test';

const devUrl = 'http://127.0.0.1:5173';
const ownerUrl = 'http://127.0.0.1:5176';
const employeeUrl = 'http://127.0.0.1:5177';
const previewUrl = 'http://127.0.0.1:4173';
const mockDisabledOrigins = {
  absent: 'http://127.0.0.1:5174',
  false: 'http://127.0.0.1:5175',
};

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
    {
      name: 'dev',
      grepInvert: /@preview-only/,
      metadata: { mockDisabledOrigins, ownerUrl, employeeUrl },
      use: { baseURL: devUrl },
    },
    { name: 'preview', grepInvert: /@dev-only/, use: { baseURL: previewUrl } },
  ],
  webServer: [
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort',
      url: devUrl,
      env: { VITE_USE_MOCKS: 'true', VITE_MOCK_ROLE: 'anonymous' },
      timeout: 30_000,
      reuseExistingServer: false,
    },
    // The flag matrix needs concurrent Vite processes for the same project.
    // Playwright owns each process on its own strict loopback port.
    {
      // Clear the inherited flag and prevent Vite from restoring it from dotenv files.
      command: [
        'env -u VITE_USE_MOCKS node --input-type=module -e',
        '\'import { createServer } from "vite";',
        'const server = await createServer({ envDir: false,',
        'server: { host: "127.0.0.1", port: 5174, strictPort: true } });',
        "await server.listen();'",
      ].join(' '),
      url: mockDisabledOrigins.absent,
      env: { VITE_MOCK_ROLE: 'owner' },
      timeout: 30_000,
      reuseExistingServer: false,
    },
    {
      command:
        'npm run dev -- --host 127.0.0.1 --port 5175 --strictPort --bypass-lock',
      url: mockDisabledOrigins.false,
      env: { VITE_USE_MOCKS: 'false', VITE_MOCK_ROLE: 'owner' },
      timeout: 30_000,
      reuseExistingServer: false,
    },
    {
      command:
        'npm run dev -- --host 127.0.0.1 --port 5176 --strictPort --bypass-lock',
      url: ownerUrl,
      env: { VITE_USE_MOCKS: 'true', VITE_MOCK_ROLE: 'owner' },
      timeout: 30_000,
      reuseExistingServer: false,
    },
    {
      command:
        'npm run dev -- --host 127.0.0.1 --port 5177 --strictPort --bypass-lock',
      url: employeeUrl,
      env: { VITE_USE_MOCKS: 'true', VITE_MOCK_ROLE: 'employee' },
      timeout: 30_000,
      reuseExistingServer: false,
    },
    {
      command:
        'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: previewUrl,
      env: { VITE_USE_MOCKS: 'true', VITE_MOCK_ROLE: 'owner' },
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
});
