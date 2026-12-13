import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { cwd, env } from 'node:process';
import { URL } from 'node:url';

const defaultBackendTarget = 'http://localhost:8080';

function resolvedValue(envFiles, key) {
  return env[key] ?? envFiles[key];
}

function resolvedBackendTarget(envFiles) {
  const value = resolvedValue(envFiles, 'BACKEND_TARGET');
  if (value === undefined) return defaultBackendTarget;

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      'BACKEND_TARGET must be an absolute HTTP(S) origin without credentials, path, query or fragment.',
    );
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.hostname === '' ||
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== '' ||
    (url.port !== '' && (Number(url.port) < 1 || Number(url.port) > 65_535))
  ) {
    throw new Error(
      'BACKEND_TARGET must be an absolute HTTP(S) origin without credentials, path, query or fragment.',
    );
  }
  return url.origin;
}

function backendProxy(target) {
  return {
    '^/api(/|$)': {
      target,
      configure(proxy) {
        proxy.on('error', (_error, _request, response) => {
          if (response && 'writeHead' in response && response.writeHead) {
            if (!response.headersSent) {
              response.writeHead(502, {
                'Content-Type': 'application/problem+json',
                'Cache-Control': 'no-store',
              });
            }
            response.end(
              JSON.stringify({
                type: 'about:blank',
                title: 'Bad Gateway',
                status: 502,
                code: 'BACKEND_UNAVAILABLE',
              }),
            );
          } else {
            response?.end?.();
          }
        });
      },
    },
  };
}

function mockSessionMiddleware() {
  return {
    name: 'mock-session-middleware',
    configureServer(server) {
      const { VITE_USE_MOCKS, VITE_MOCK_ROLE, DEV } = server.config.env;
      if (!DEV || VITE_USE_MOCKS !== 'true') return;

      const fixture = server.ssrLoadModule('/src/api/mocks/sessionFixture.js');
      const middleware = fixture.then(
        ({ createSessionMiddleware, resolveMockRole }) =>
          createSessionMiddleware(resolveMockRole(VITE_MOCK_ROLE)),
      );
      server.middlewares.use((request, response, next) => {
        if (!request.url?.startsWith('/__fixtures__/auth-session/'))
          return next();
        middleware
          .then((dispatch) => dispatch(request, response, next))
          .catch(next);
      });
    },
  };
}

function buildModuleMetadata() {
  return {
    name: 'build-module-metadata',
    generateBundle(_options, bundle) {
      const chunks = Object.fromEntries(
        Object.values(bundle)
          .filter((output) => output.type === 'chunk')
          .map((chunk) => [chunk.fileName, Object.keys(chunk.modules)]),
      );
      this.emitFile({
        type: 'asset',
        fileName: 'build-modules.json',
        source: JSON.stringify(chunks, null, 2),
      });
    },
  };
}

export default defineConfig(({ command, mode, isPreview }) => {
  const isDevServer = command === 'serve' && isPreview === false;
  const envFiles = isDevServer ? loadEnv(mode, cwd(), '') : {};
  const useMocks = resolvedValue(envFiles, 'VITE_USE_MOCKS');
  const isMockDev = isDevServer && useMocks === 'true';
  const isLiveDev = isDevServer && useMocks !== 'true';
  const backendTarget = isLiveDev ? resolvedBackendTarget(envFiles) : undefined;
  const isolationOutDir = command === 'build' && env.PLAYWRIGHT_BUILD_OUT_DIR;

  return {
    plugins: [
      react(),
      ...(isMockDev ? [mockSessionMiddleware()] : []),
      ...(isolationOutDir ? [buildModuleMetadata()] : []),
    ],
    server: {
      ...(isLiveDev ? { proxy: backendProxy(backendTarget) } : {}),
      watch: {
        ignored: [
          '**/.sdd/logs/**',
          '**/.sdd/artifacts/**',
          '**/test-results/**',
          '**/playwright-report/**',
        ],
      },
    },
    build: isolationOutDir
      ? { outDir: isolationOutDir, emptyOutDir: true }
      : {},
    publicDir: isMockDev ? 'dev-public' : false,
    define: {
      'import.meta.env.MOCK_SERVE': JSON.stringify(isDevServer),
    },
  };
});
