/** Opens PDF files with PDF.js. Its worker and fonts come from our own server; nothing in a file is ever run. */
import { AnnotationMode, getDocument, GlobalWorkerOptions, PasswordResponses, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

declare const __PDF_PARTS__: string;
GlobalWorkerOptions.workerSrc = worker;
export type { PDFDocumentProxy, PDFPageProxy };
/** `ask` is called for a protected file, again with true when the password was wrong. */
export function openPdf(bytes: Uint8Array, ask: (wrong: boolean) => Promise<string | null>, /** Also what the fonts are called. */ fonts = false): Promise<PDFDocumentProxy> {
  const task = getDocument({ data: bytes.slice(), enableXfa: false, useWasm: false, wasmUrl: `${__PDF_PARTS__}wasm/`, standardFontDataUrl: `${__PDF_PARTS__}standard_fonts/`, cMapUrl: `${__PDF_PARTS__}cmaps/`, verbosity: 0, fontExtraProperties: fonts });
  task.onPassword = (answer: (s: string) => void, reason: number) => { void ask(reason === PasswordResponses.INCORRECT_PASSWORD).then((p) => { if (p === null) void task.destroy(); else answer(p); }); };
  return task.promise;
}
export async function draw(page: PDFPageProxy, canvas: HTMLCanvasElement, scale: number, turn: number, forms: boolean) {
  const viewport = page.getViewport({ scale, rotation: (((page.rotate + turn) % 360) + 360) % 360 }); canvas.width = Math.max(1, Math.floor(viewport.width)); canvas.height = Math.max(1, Math.floor(viewport.height));
  const task = page.render({ canvas, viewport, annotationMode: forms ? AnnotationMode.ENABLE_FORMS : AnnotationMode.ENABLE }); return task;
}
