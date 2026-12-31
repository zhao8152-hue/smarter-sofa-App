import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    base: './',
    build: { copyPublicDir: false },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'consumer-assets',
        apply: 'build',
        generateBundle(_, bundle) {
          // Only runtime assets belong in a public deployment. Studio has its own build.
          if (
            Object.values(bundle).some(
              (chunk) =>
                chunk.type === 'chunk' && chunk.isEntry && chunk.facadeModuleId?.endsWith('/studio.html'),
            )
          )
            return;
          for (const fileName of [
            'lounge.webp',
            'room.webp',
            'effects/airflow.webp',
            'effects/warmth.webp',
            'effects/pressure.webp',
            'effects/voice.webp',
          ]) {
            this.emitFile({
              type: 'asset',
              fileName,
              source: readFileSync(path.resolve('public', fileName)),
            });
          }
        },
      },
    ],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Playwright and the packager write large files while Vite is running.
      watch: { ignored: ['**/output/playwright/**', '**/release/**'] },
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
