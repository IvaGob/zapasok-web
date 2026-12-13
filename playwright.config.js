import { join } from 'node:path';
import { env } from 'node:process';
import { defineConfig } from '@playwright/test';
import { shellContext, shellServer } from './tests/visual/shellCapture.js';
import { authContext, authServer } from './tests/visual/authCapture.js';
import {
  backendTargetOrigins,
  backendTargetServers,
} from './tests/fixtures/backendTargets.js';

const devUrl = 'http://127.0.0.1:5173';
const ownerUrl = shellServer.url;
const captureCandidates =
  env.PLAYWRIGHT_CAPTURE_CANDIDATES === '1' ||
  env.PLAYWRIGHT_CAPTURE_REPEAT === '1';
const employeeUrl = 'http://127.0.0.1:5177';
// Opt-in auth capture smoke project (T024). Off by default so the
// default project list is unchanged; the candidate-capture spread
// below still wins when both flags are set.
const authCaptureSmoke = env.PLAYWRIGHT_AUTH_CAPTURE_SMOKE === '1';
// Opt-in auth candidate capture project (T025). Off by default so
// the default project list is unchanged; selecting it captures
// twelve PNGs under .sdd/artifacts/auth/ via auth-candidates.spec.js.
const authCaptureCandidates =
  env.PLAYWRIGHT_AUTH_CAPTURE_CANDIDATES === '1' ||
  env.PLAYWRIGHT_AUTH_CAPTURE_REPEAT === '1';
const previewUrl = 'http://127.0.0.1:4173';
const overridePreviewUrl = 'http://127.0.0.1:4174';
const previewOutDir = 'node_modules/.cache/production-isolation/normal';
const overrideOutDir = 'node_modules/.cache/production-isolation/development';
const mockDisabledOrigins = {
  absent: 'http://127.0.0.1:5174',
  false: 'http://127.0.0.1:5175',
};

function isolationPreview(build, outDir, url, port) {
  return {
    command: `${build} && npm run preview -- --outDir ${outDir} --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`,
    stdout: 'pipe',
    url,
    env: { PLAYWRIGHT_BUILD_OUT_DIR: outDir },
    timeout: 60_000,
    reuseExistingServer: false,
  };
}

// Ralph isolates each Playwright invocation so reports never need copying.
const evidence = env.RALPH_PLAYWRIGHT_EVIDENCE
  ? join(
      env.RALPH_PLAYWRIGHT_EVIDENCE,
      env.npm_lifecycle_event || 'playwright',
      env.PLAYWRIGHT_CAPTURE_REPEAT === '1' ||
        env.PLAYWRIGHT_AUTH_CAPTURE_REPEAT === '1'
        ? 'repeat'
        : 'primary',
    )
  : undefined;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 15_000,
  expect: { timeout: 5_000 },
  globalTimeout: 180_000,
  updateSnapshots: 'none',
  ...(evidence && { outputDir: join(evidence, 'test-results') }),
  reporter: [
    ['list'],
    [
      'html',
      {
        open: 'never',
        ...(evidence && { outputFolder: join(evidence, 'playwright-report') }),
      },
    ],
  ],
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
      metadata: {
        mockDisabledOrigins,
        ownerUrl,
        employeeUrl,
        backendTargetOrigins,
      },
      use: { baseURL: devUrl },
    },
    {
      name: 'preview',
      grepInvert: /@dev-only/,
      metadata: { buildOutDir: previewOutDir },
      use: { baseURL: previewUrl },
    },
    {
      name: 'preview-development-override',
      testMatch: '**/production-isolation.spec.js',
      metadata: { buildOutDir: overrideOutDir },
      use: { baseURL: overridePreviewUrl },
    },
    {
      name: 'visual',
      testDir: './tests/visual',
      testMatch: ['**/shell.spec.js', '**/auth.spec.js'],
      snapshotPathTemplate: '{testDir}/baselines/{arg}{ext}',
      use: shellContext,
    },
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
      env: {
        VITE_MOCK_ROLE: 'owner',
        BACKEND_TARGET: backendTargetOrigins.A,
      },
      timeout: 30_000,
      reuseExistingServer: false,
    },
    {
      command:
        'npm run dev -- --host 127.0.0.1 --port 5175 --strictPort --bypass-lock',
      url: mockDisabledOrigins.false,
      env: {
        VITE_USE_MOCKS: 'false',
        VITE_MOCK_ROLE: 'owner',
        BACKEND_TARGET: backendTargetOrigins.A,
      },
      timeout: 30_000,
      reuseExistingServer: false,
    },
    shellServer,
    authServer,
    ...backendTargetServers(),
    {
      command:
        'npm run dev -- --host 127.0.0.1 --port 5177 --strictPort --bypass-lock',
      url: employeeUrl,
      env: { VITE_USE_MOCKS: 'true', VITE_MOCK_ROLE: 'employee' },
      timeout: 30_000,
      reuseExistingServer: false,
    },
    isolationPreview(
      'env -u NODE_ENV VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner npm run build',
      previewOutDir,
      previewUrl,
      4173,
    ),
    isolationPreview(
      'env NODE_ENV=development VITE_USE_MOCKS=true VITE_MOCK_ROLE=owner npm run build -- --mode development',
      overrideOutDir,
      overridePreviewUrl,
      4174,
    ),
  ],
  ...(authCaptureCandidates && {
    projects: [
      {
        name: 'visual-auth-candidates',
        testDir: './tests/visual',
        testMatch: '**/auth-candidates.spec.js',
        use: authContext,
      },
    ],
    webServer: [authServer],
  }),
  ...(captureCandidates && {
    projects: [
      {
        name: 'visual-candidates',
        testDir: './tests/visual',
        testMatch: '**/capture.spec.js',
        use: shellContext,
      },
    ],
    webServer: [shellServer],
  }),
  ...(!captureCandidates &&
    !authCaptureCandidates &&
    authCaptureSmoke && {
      projects: [
        {
          name: 'visual-auth-smoke',
          testDir: './tests/visual',
          testMatch: '**/authCapture.spec.js',
          snapshotPathTemplate: '{testDir}/baselines/{arg}{ext}',
          use: authContext,
        },
      ],
      webServer: [authServer],
    }),
});
