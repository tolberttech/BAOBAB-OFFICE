import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Writes sw.js with the list of built files, so that the whole app opens without a connection. */
const serviceWorker = (): Plugin => ({
  name: 'baobab-service-worker', apply: 'build',
  // Last of all: Vite takes empty files out of the bundle, and one name too many in the list would stop the whole app from being kept.
  generateBundle: { order: 'post', handler(_o, bundle) {
    const files = ['/', '/icon.svg', '/manifest.webmanifest', ...Object.keys(bundle).filter((f) => f !== 'index.html' && !f.startsWith('pdf/') && !f.startsWith('backdrop/') && !f.startsWith('ocr/')).map((f) => `/${f}`)];
    const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
    const version = createHash('sha256').update(source).update(files.join()).digest('hex').slice(0, 12);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__FILES__', JSON.stringify(files)).replace('__PARTS__', JSON.stringify([`/${PDF}`, `/${OCR}`, `/${BACK}`])).replace('__VERSION__', version) });
  } },
});

/** What the PDF reader fetches only when a file needs it: replacement fonts, Asian letters and old picture formats. */
const pdfHome = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), PDF = `pdf/${(JSON.parse(readFileSync(join(pdfHome, 'package.json'), 'utf8')) as { version: string }).version}/`;
const pdfFiles = new Map([...['standard_fonts', 'cmaps'].flatMap((d) => readdirSync(join(pdfHome, d)).map((f) => `${d}/${f}`)), ...readdirSync(join(pdfHome, 'wasm')).filter((f) => /nowasm|^LICENSE/.test(f)).map((f) => `wasm/${f}`)].map((f): [string, string] => [f, join(pdfHome, f)]));
/** What reads words in scans: the program and the letters of each language, fetched only by those who use it. */
const from = createRequire(import.meta.url), ocrHome = dirname(from.resolve('tesseract.js/package.json')), coreHome = dirname(from.resolve('tesseract.js-core/package.json')), OCR = `ocr/${(JSON.parse(readFileSync(join(ocrHome, 'package.json'), 'utf8')) as { version: string }).version}/`;
const ocrFiles = new Map([['worker.min.js', join(ocrHome, 'dist/worker.min.js')], ...['-relaxedsimd', '-simd', ''].map((k): [string, string] => [`tesseract-core${k}-lstm.wasm.js`, join(coreHome, `tesseract-core${k}-lstm.wasm.js`)]), ...['eng', 'fra', 'por', 'swa', 'yor', 'amh', 'ara', 'afr'].map((l): [string, string] => [`letters/${l}.traineddata.gz`, join(dirname(from.resolve(`@tesseract.js-data/${l}/package.json`)), `4.0.0_best_int/${l}.traineddata.gz`)])] as [string, string][]);
/** What hides the room behind a person in a call. The name changes with every part of it. */
const backHome = dirname(from.resolve('@mediapipe/selfie_segmentation/package.json')), backWorker = fileURLToPath(new URL('./src/teams/backdrop.worker.js', import.meta.url)), BACK = `backdrop/${createHash('sha256').update(readFileSync(join(backHome, 'package.json'))).update(readFileSync(backWorker)).digest('hex').slice(0, 10)}/`;
const backFiles = new Map<string, string>([['worker.js', backWorker], ...['selfie_segmentation.js', 'selfie_segmentation.binarypb', 'selfie_segmentation_landscape.tflite', ...['simd_wasm', 'wasm'].flatMap((k) => ['js', 'wasm'].map((e) => `selfie_segmentation_solution_${k}_bin.${e}`))].map((f): [string, string] => [f, join(backHome, f)])]);
const parts = (PLACE: string, all: Map<string, string>): Plugin => {
  return {
    name: `baobab-parts-${PLACE.split('/')[0]}`,
    generateBundle() { for (const [name, path] of all) this.emitFile({ type: 'asset', fileName: PLACE + name, source: readFileSync(path) }); },
    configureServer(server) { server.middlewares.use(`/${PLACE}`, (req, res, next) => { const path = all.get((req.url ?? '').slice(1)); if (!path) return next(); if (path.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript'); res.end(readFileSync(path)); }); },
  };
};

/** Every file of text also small, once and for all: people pay for each megabyte. The server sends the smallest one a browser reads. */
const small = (): Plugin => ({
  name: 'baobab-small', apply: 'build', enforce: 'post',
  closeBundle() {
    const home = new URL('./dist/', import.meta.url); if (!existsSync(home)) return;
    for (const f of readdirSync(home, { recursive: true, encoding: 'utf8' })) if (/\.(js|mjs|css|html|svg|json|webmanifest|wasm|tflite)$/.test(f)) {
      const at = join(fileURLToPath(home), f), whole = readFileSync(at); if (whole.length < 1024) continue;
      writeFileSync(`${at}.br`, brotliCompressSync(whole, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: whole.length } })); writeFileSync(`${at}.gz`, gzipSync(whole, { level: 9 }));
    }
  },
});

export default defineConfig({
  define: { __PDF_PARTS__: JSON.stringify(`/${PDF}`), __OCR_PARTS__: JSON.stringify(`/${OCR}`), __BACKDROP__: JSON.stringify(BACK) },
  plugins: [react(), parts(PDF, pdfFiles), parts(OCR, ocrFiles), parts(BACK, backFiles), serviceWorker(), small()],
  server: { port: 5173, proxy: { '/api': { target: 'http://127.0.0.1:4100', ws: true } } },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
