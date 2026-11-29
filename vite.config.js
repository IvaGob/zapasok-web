import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { env } from 'node:process';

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
    plugins: [react(), ...(isolationOutDir ? [buildModuleMetadata()] : [])],
    build: isolationOutDir
      ? { outDir: isolationOutDir, emptyOutDir: true }
      : {},
    publicDir: isDevServer ? 'dev-public' : false,
    define: {
      'import.meta.env.MOCK_SERVE': JSON.stringify(isDevServer),
    },
  };
});
