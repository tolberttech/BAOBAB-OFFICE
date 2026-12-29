/** Black places on pages: finding the words for them, and making the file in which nothing is behind them. */
import { TextLayer } from 'pdfjs-dist';
import { flatten, type Flat, type Unseen } from './clean.ts';
import { t } from '../i18n.ts';
import { spot, type Mark, type PageOf } from './edit.ts';
import { draw, openPdf, type PDFPageProxy } from './read.ts';

export const isBlack = (m: Mark) => m.kind === 'black';
export type Viewport = ReturnType<PDFPageProxy['getViewport']>;
export type Box = [number, number, number, number];
/** The boxes around a piece of text, one for each line. */
export function linesIn(range: Range, r: DOMRect): Box[] {
  const lines: Box[] = [];
  for (const c of range.getClientRects()) {
    if (c.width < 1 || c.height < 3 || c.left < r.left - 1 || c.right > r.right + 1 || c.bottom > r.bottom + 1) continue; const box: Box = [c.left - r.left, c.top - r.top, c.right - r.left, c.bottom - r.top], same = lines.find((l) => Math.abs((l[1] + l[3]) / 2 - (box[1] + box[3]) / 2) < (l[3] - l[1]) * 0.6);
    if (same) { same[0] = Math.min(same[0], box[0]); same[1] = Math.min(same[1], box[1]); same[2] = Math.max(same[2], box[2]); same[3] = Math.max(same[3], box[3]); } else lines.push(box);
  }
  return lines;
}
/** A black mark over a box of the screen, a little larger, so that no edge of a letter looks out. */
export function blackOn(v: Viewport, [x0, y0, x1, y1]: Box, scale: number): Mark { const e = 1.5 * scale, [x, y] = v.convertToPdfPoint(x0 - e, y0 - e) as [number, number]; return { id: crypto.randomUUID(), kind: 'black', x, y, angle: v.rotation, w: (x1 - x0 + 2 * e) / scale, h: (y1 - y0 + 2 * e) / scale }; }

/** Every place on a page where these words stand, also when a line ends in the middle of them. */
export async function placesOf(proxy: PDFPageProxy, turn: number, query: string): Promise<Mark[]> {
  const v = proxy.getViewport({ scale: 1, rotation: (((proxy.rotate + turn) % 360) + 360) % 360 }), layer = document.createElement('div'), out: Mark[] = []; layer.className = 'textLayer'; layer.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;width:${v.width}px;height:${v.height}px;--total-scale-factor:1;--scale-round-x:1px;--scale-round-y:1px`; document.body.append(layer);
  try {
    await new TextLayer({ textContentSource: proxy.streamTextContent(), container: layer, viewport: v }).render();
    let all = ''; const at: [Text, number][] = [], walk = document.createTreeWalker(layer, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT), wanted = query.trim().toLowerCase().replace(/\s+/g, ' ');
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n instanceof Text) for (let i = 0; i < n.data.length; i++) { const c = n.data[i]!; if (/\s/.test(c)) { if (all.endsWith(' ')) continue; all += ' '; } else all += c.toLowerCase().length === 1 ? c.toLowerCase() : c; at.push([n, i]); } else if (n.nodeName === 'BR' && all && !all.endsWith(' ')) { all += ' '; at.push(at.at(-1)!); }
    const r = layer.getBoundingClientRect(); if (wanted) for (let i = all.indexOf(wanted); i >= 0; i = all.indexOf(wanted, i + wanted.length)) { const range = document.createRange(), [a, b] = [at[i]!, at[i + wanted.length - 1]!]; range.setStart(a[0], a[1]); range.setEnd(b[0], b[1] + 1); out.push(...linesIn(range, r).map((l) => blackOn(v, l, 1))); }
  } finally { layer.remove(); }
  return out;
}

/** The finished file. Pages with black places are drawn as pictures; words that no black place touches can still be found and read aloud. */
export async function blackOut(bytes: Uint8Array, pages: PageOf[], tell?: (done: number, all: number) => void): Promise<Uint8Array> {
  const doc = await openPdf(bytes, async () => null), flat = new Map<number, Flat>(), some = pages.map((p, n) => [n, p.marks.filter(isBlack)] as const).filter(([, m]) => m.length);
  try {
    for (const [i, [n, marks]] of some.entries()) {
      tell?.(i, some.length); const page = await doc.getPage(n + 1), v = page.getViewport({ scale: 1 }), scale = Math.min(200 / 72, Math.sqrt(16_000_000 / (v.width * v.height))), canvas = document.createElement('canvas'), w = v.width, h = v.height;
      const boxes = marks.map((m): Box => { const [a, b] = v.convertToViewportPoint(...spot(m, 0, 0)) as [number, number], [c, d] = v.convertToViewportPoint(...spot(m, m.w, m.h)) as [number, number]; return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; });
      await (await draw(page, canvas, scale, 0, false)).promise; const ink = canvas.getContext('2d')!; ink.setTransform(1, 0, 0, 1, 0, 0); ink.globalAlpha = 1; ink.globalCompositeOperation = 'source-over'; ink.fillStyle = '#000000'; for (const [a, b, c, d] of boxes) { const x = Math.floor(a * scale) - 1, y = Math.floor(b * scale) - 1; ink.fillRect(x, y, Math.ceil(c * scale) + 1 - x, Math.ceil(d * scale) + 1 - y); }
      const as = (type: string, q?: number) => new Promise<Uint8Array>((yes, no) => canvas.toBlob((x) => { if (x) void x.arrayBuffer().then((y) => yes(new Uint8Array(y))); else no(new Error(t('This page could not be drawn.'))); }, type, q)), [png, jpg] = [await as('image/png'), await as('image/jpeg', 0.9)]; canvas.width = canvas.height = 0;
      const words: Unseen[] = [];
      for (const t of (await page.getTextContent()).items) {
        if (!('str' in t) || !t.str.trim() || !t.width) continue; const p = v.transform, m = t.transform as number[], [a, b, c, d, e, f] = [p[0]! * m[0]! + p[2]! * m[1]!, p[1]! * m[0]! + p[3]! * m[1]!, p[0]! * m[2]! + p[2]! * m[3]!, p[1]! * m[2]! + p[3]! * m[3]!, p[0]! * m[4]! + p[2]! * m[5]! + p[4]!, p[1]! * m[4]! + p[3]! * m[5]! + p[5]!], long = Math.hypot(a, b) || 1, size = Math.hypot(c, d) || long;
        const ends = [[0, -0.35], [0, 1.1]].flatMap(([, up]) => [0, t.width].map((x) => [e + (a / long) * x + (c / size) * up! * size, f + (b / long) * x + (d / size) * up! * size])), xs = ends.map((x) => x[0]!), ys = ends.map((x) => x[1]!);
        // A line is kept only when nothing of it is black: part of a line could say what is missing.
        if (boxes.some((q) => q[0] < Math.max(...xs) && q[2] > Math.min(...xs) && q[1] < Math.max(...ys) && q[3] > Math.min(...ys))) continue;
        words.push({ text: t.str, x: e, y: h - f, size, width: t.width, angle: (-Math.atan2(b, a) * 180) / Math.PI });
      }
      flat.set(n, { picture: png.length < jpg.length * 1.5 ? png : jpg, w, h, words });
    }
    return await flatten(bytes, flat);
  } finally { void doc.loadingTask.destroy(); }
}
