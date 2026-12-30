/** Turns a PDF into a document that can be changed, on this device. */
import { OPS } from 'pdfjs-dist';
import { DEFAULT_META, sha256Hex, type Meta, type Node } from '@baobab/docs';
import { figuresOf, outside, reflow, type Box, type Page } from '@baobab/docs/reflow';
import { tablesWorkbook, type Workbook } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { readPage } from './pieces.ts';
import { draw, openPdf, type PDFPageProxy } from './read.ts';

const MOST_PAGES = 500, letters = (p: Page) => p.pieces.reduce((n, x) => n + x.text.trim().length, 0);
/** Strips of one picture that lie against each other are one. */
function joined(list: Box[]): Box[] {
  const out: Box[] = []; for (const b of list) { let own = { ...b }; for (let i = out.length - 1; i >= 0; i--) { const o = out[i]!; if (own.x < o.x + o.w + 1 && o.x < own.x + own.w + 1 && own.y < o.y + o.h + 1 && o.y < own.y + own.h + 1) { const x = Math.min(o.x, own.x), y = Math.min(o.y, own.y); own = { x, y, w: Math.max(o.x + o.w, own.x + own.w) - x, h: Math.max(o.y + o.h, own.y + own.h) - y }; out.splice(i, 1); } } out.push(own); }
  return out;
}
/** Cuts places out of a page as it is drawn. */
async function cut(page: PDFPageProxy, boxes: Box[], assets: Map<string, Uint8Array>): Promise<string[]> {
  const v = page.getViewport({ scale: 1 }), scale = Math.min(2.5, Math.sqrt(16_000_000 / (v.width * v.height))), canvas = document.createElement('canvas'), out: string[] = []; await (await draw(page, canvas, scale, 0, false)).promise;
  for (const b of boxes) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.w * scale)); c.height = Math.max(1, Math.round(b.h * scale)); const ink = c.getContext('2d')!; ink.fillStyle = '#ffffff'; ink.fillRect(0, 0, c.width, c.height); ink.drawImage(canvas, -Math.round(b.x * scale), -Math.round(b.y * scale));
    const as = (type: string, q?: number) => new Promise<Uint8Array>((yes, no) => c.toBlob((x) => { if (x) void x.arrayBuffer().then((y) => yes(new Uint8Array(y))); else no(new Error(t('This page could not be drawn.'))); }, type, q)), [png, jpg] = [await as('image/png'), await as('image/jpeg', 0.9)], best = png.length < jpg.length * 1.5 ? png : jpg, id = await sha256Hex(best); assets.set(id, best); out.push(id); c.width = c.height = 0;
  }
  canvas.width = canvas.height = 0; return out;
}

const SCAN = 'This PDF holds only pictures of its pages. Open it from your files and use “Read the words in scans” first.';
async function opened(bytes: Uint8Array) { let locked = false; return openPdf(bytes, async () => { locked = true; return null; }, true).catch(() => { throw new Error(locked ? t('This PDF needs a password to open.') : t('This PDF is damaged and could not be opened.')); }); }

/** Only the tables, each on a sheet of its own. */
export async function tablesFrom(bytes: Uint8Array, title: string): Promise<{ workbook: Workbook; warnings: { code: string; message: string }[] }> {
  const file = await opened(bytes);
  try {
    const pages: Page[] = []; for (let n = 1; n <= Math.min(file.numPages, MOST_PAGES); n++) pages.push((await readPage(await file.getPage(n), OPS)).page);
    if (pages.every((p) => letters(p) < 10)) throw new Error(t(SCAN)); const workbook = tablesWorkbook(reflow(pages, title).doc, title, t('Table')); if (!workbook) throw new Error(t('No table was found in this PDF. “Edit as a document” takes all its words.'));
    return { workbook, warnings: [{ code: 'pdf', message: 'Only the tables of the PDF are here, each on a sheet of its own. Where rows and columns stand was worked out from the places of the words, so compare the numbers with the PDF.' }, ...(file.numPages > MOST_PAGES ? [{ code: 'long', message: 'Only the first 500 pages were taken.' }] : [])] };
  } finally { void file.loadingTask.destroy(); }
}

export async function documentFrom(bytes: Uint8Array, title: string): Promise<{ doc: Node; meta: Meta; assets: Map<string, Uint8Array>; warnings: { code: string; message: string }[] }> {
  const file = await opened(bytes), assets = new Map<string, Uint8Array>(), warnings: { code: string; message: string }[] = [], warn = (code: string, message: string) => { if (!warnings.some((w) => w.code === code)) warnings.push({ code, message }); };
  try {
    const pages: Page[] = [], shots: Box[][] = []; let turned = false, bare = 0;
    for (let n = 1; n <= Math.min(file.numPages, MOST_PAGES); n++) { const r = await readPage(await file.getPage(n), OPS); pages.push(r.page); shots.push(joined(r.shots)); turned ||= r.turned; if (letters(r.page) < 10) bare++; }
    if (bare === pages.length && shots.some((s) => s.length)) throw new Error(t(SCAN));
    warn('pdf', 'This document was made from a PDF, which only says where each word stands. Paragraphs, headings, lists and tables were worked out from that, and the colours of words did not come along. Look through it once.');
    // The same picture in the same place at the edge of the pages is a letterhead.
    const count = new Map<string, number>(), place = (b: Box) => [b.x, b.y, b.w, b.h].map(Math.round).join(), edge = (b: Box, p: Page) => b.y + b.h < p.h * 0.18 || b.y > p.h * 0.85; shots.forEach((s, i) => s.forEach((b) => { if (edge(b, pages[i]!)) count.set(place(b), (count.get(place(b)) ?? 0) + 1); }));
    for (const [i, p] of pages.entries()) {
      const few = letters(p) < 10, figures = figuresOf(p), over = (b: Box) => p.pieces.length - outside(p, [b]).length, kept = shots[i]!.filter((b) => {
        if (b.w < 12 || b.h < 12) return false; if (few) return true; if (b.w * b.h > p.w * p.h * 0.7) return false;
        const behind = p.pieces.reduce((n, x) => n + x.text.trim().length, 0) - outside(p, [b]).reduce((n, x) => n + x.text.trim().length, 0) > 40 && over(b) > 1, again = pages.length > 1 && (count.get(place(b)) ?? 0) >= Math.max(2, pages.length * 0.6); if (behind || again) { warn('behind', 'Some pictures that lie behind words, or stand on every page, were left out.'); return false; } return true;
      }), boxes = [...figures, ...kept.filter((b) => !figures.some((f) => b.x > f.x - 3 && b.y > f.y - 3 && b.x + b.w < f.x + f.w + 3 && b.y + b.h < f.y + f.h + 3))];
      if (few && kept.length) warn('scans', 'Pages without words are in the document as pictures. “Read the words in scans” in the PDF gives them words.'); if (figures.length) warn('drawings', 'Charts and drawings became pictures.');
      if (boxes.length) { const ids = await cut(await file.getPage(i + 1), boxes, assets); p.pieces = outside(p, figures); p.pictures = boxes.map((b, k) => ({ ...b, asset: ids[k]! })); }
    }
    if (turned) warn('turned', 'Words that stand upright or slanted were left out.'); if (file.numPages > MOST_PAGES) warn('long', 'Only the first 500 pages were taken.');
    const { doc, meta, lost } = reflow(pages, title); if (lost.has('edges')) warn('edges', 'Of several headers or footers, the first was kept.');
    return { doc, meta: { ...DEFAULT_META, ...meta }, assets, warnings };
  } finally { void file.loadingTask.destroy(); }
}
