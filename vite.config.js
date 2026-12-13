import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { env } from 'node:process';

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

export default defineConfig(({ command, isPreview }) => {
  const isDevServer = command === 'serve' && isPreview === false;
  const isolationOutDir = command === 'build' && env.PLAYWRIGHT_BUILD_OUT_DIR;

  return {
    plugins: [
      react(),
      ...(isDevServer ? [mockSessionMiddleware()] : []),
      ...(isolationOutDir ? [buildModuleMetadata()] : []),
    ],
    server: {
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
    publicDir: isDevServer ? 'dev-public' : false,
    define: {
      'import.meta.env.MOCK_SERVE': JSON.stringify(isDevServer),
    },
  };
});
