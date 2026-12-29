/**
 * Reads the words in a picture or a scan. All of it happens on this device: no picture is sent anywhere. The reader and the letters of a language are
 * fetched from our own server the first time and then stay here, so it also works without a connection.
 */
import type { Worker } from 'tesseract.js';

declare const __OCR_PARTS__: string;
/** Languages that were tried with printed text, by the name their speakers use. */
export const SCRIPTS = [['eng', 'English', 3], ['fra', 'Français', 0.7], ['por', 'Português', 1.4], ['swa', 'Kiswahili', 1.1], ['yor', 'Yorùbá', 0.6], ['amh', 'አማርኛ', 2.4], ['ara', 'العربية', 1.7], ['afr', 'Afrikaans', 1.8]] as const;
export type Script = (typeof SCRIPTS)[number][0];
const KEY = 'baobab-ocr';
/** The languages chosen last time, or those of the device. */
export function usualScripts(): Script[] {
  try { const was = JSON.parse(localStorage.getItem(KEY) ?? '') as string[], fine = SCRIPTS.filter(([id]) => was.includes(id)).map(([id]) => id); if (fine.length) return fine; } catch { /* nothing chosen yet */ }
  const two: Record<string, Script> = { fr: 'fra', pt: 'por', sw: 'swa', yo: 'yor', am: 'amh', ar: 'ara', af: 'afr' }, mine = [...new Set(navigator.languages.map((l) => two[l.slice(0, 2)]).filter((x) => x !== undefined))]; return mine.length ? mine.slice(0, 2) : ['eng'];
}
export const rememberScripts = (s: Script[]) => localStorage.setItem(KEY, JSON.stringify(s));

/** A word and where it stands, in the pixels of the picture. `base` is the line it stands on, `room` how far it is to the next word. */
export interface Seen { text: string; x: number; base: number; w: number; h: number; room: number }
export interface Read { text: string; words: Seen[]; /** How sure the reader is, from 0 to 100. */ sure: number }
export interface Reader { read: (picture: HTMLCanvasElement | Blob) => Promise<Read>; end: () => void }
export async function openReader(scripts: Script[], tell?: (part: number) => void): Promise<Reader> {
  const { createWorker, OEM } = await import('tesseract.js'); let fail: (e: Error) => void = () => {}; const broken = new Promise<never>((_, no) => { fail = no; }); broken.catch(() => {});
  const worker: Worker = await Promise.race([createWorker(scripts, OEM.LSTM_ONLY, { workerPath: `${__OCR_PARTS__}worker.min.js`, corePath: __OCR_PARTS__.replace(/\/$/, ''), langPath: `${__OCR_PARTS__}letters`, workerBlobURL: false, cacheMethod: 'none', gzip: true, logger: (m) => { if (m.status === 'recognizing text') tell?.(m.progress); }, errorHandler: (e: unknown) => fail(new Error(String(e))) }), broken]);
  return {
    async read(picture) {
      const { data } = await Promise.race([worker.recognize(picture, { rotateAuto: true }, { text: true, blocks: true }), broken]), words: Seen[] = [];
      for (const line of (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))) {
        const all = line.words.filter((w) => w.text.trim() && w.confidence > 20), top = Math.min(...all.map((w) => w.bbox.y0)), low = Math.max(...all.map((w) => w.bbox.y1)), { x0, y0, x1, y1 } = line.baseline, slope = x1 > x0 ? (y1 - y0) / (x1 - x0) : 0;
        all.forEach((w, i) => { const next = all[i + 1]; words.push({ text: w.text, x: w.bbox.x0, base: Math.min(low, y0 + (w.bbox.x0 - x0) * slope), w: w.bbox.x1 - w.bbox.x0, h: low - top, room: next && next.bbox.x0 > w.bbox.x0 ? next.bbox.x0 - w.bbox.x0 : 0 }); });
      }
      return { text: tidyText(data.text), words, sure: data.confidence };
    },
    end: () => { void worker.terminate(); },
  };
}
/** Lines that only ended because the paper did are put together again; an empty line stays the end of a paragraph. */
export const tidyText = (s: string) => s.replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean).reduce((a, l) => (!a ? l : /\p{L}-$/u.test(a) && /^\p{Ll}/u.test(l) ? a.slice(0, -1) + l : `${a} ${l}`), '')).filter(Boolean).join('\n\n');
