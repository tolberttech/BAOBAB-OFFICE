import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Writes sw.js with the list of built files, so that the whole app opens without a connection. */
const serviceWorker = (): Plugin => ({
  name: 'baobab-service-worker', apply: 'build',
  generateBundle(_o, bundle) {
    const files = ['/', '/icon.svg', '/manifest.webmanifest', ...Object.keys(bundle).filter((f) => f !== 'index.html').map((f) => `/${f}`)];
    const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
    const version = createHash('sha256').update(source).update(files.join()).digest('hex').slice(0, 12);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', version) });
  },
});

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: { port: 5173, proxy: { '/api': { target: 'http://127.0.0.1:4100', ws: true } } },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
