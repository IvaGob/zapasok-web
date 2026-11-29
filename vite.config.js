import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, isPreview }) => {
  const isDevServer = command === 'serve' && isPreview === false;

  return {
    plugins: [react()],
    publicDir: isDevServer ? 'dev-public' : false,
    define: {
      'import.meta.env.MOCK_SERVE': JSON.stringify(isDevServer),
    },
  };
});
