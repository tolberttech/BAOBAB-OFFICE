/** How wide and how high text is, asked from the browser and remembered. */
import { partsOfText, type PartLook, COL_WIDTH, DEFAULT_FONT, DEFAULT_SIZE, type Book, type SheetView, type Style } from '@baobab/sheets';
import { FALLBACK } from '../fonts.ts';

export const LINE = 1.28, PAD = 4;
const px = (pt: number) => (pt * 96) / 72;
export const family = (s: Style) => { const f = s.font ?? DEFAULT_FONT; return `"${f}", ${FALLBACK[f] ?? 'sans-serif'}`; };
export const fontOf = (s: Style) => `${s.i ? 'italic ' : ''}${s.b ? '700 ' : ''}${px(s.size ?? DEFAULT_SIZE).toFixed(2)}px ${family(s)}`;

const pen = document.createElement('canvas').getContext('2d')!;
let widths = new Map<string, number>();
export function widthOf(text: string, font: string): number {
  const key = `${font}|${text}`; let w = widths.get(key);
  if (w === undefined) { if (widths.size > 50_000) widths = new Map(); pen.font = font; widths.set(key, w = pen.measureText(text).width); }
  return w;
}
/** The width of a text whose parts look different. */
export const wideText = (text: string, st: Style): number => partsOfText(st, text)?.reduce((n, p) => n + widthOf(p.text, fontOf(partStyle(st, p.look))), 0) ?? widthOf(text, fontOf(st));
export const partStyle = (st: Style, l: PartLook): Style => ({ ...st, b: (l.b ?? st.b) ? 1 : undefined, i: (l.i ?? st.i) ? 1 : undefined, ...(l.font ? { font: l.font } : {}), size: (l.size ?? st.size ?? DEFAULT_SIZE) * (l.up ? 0.68 : 1) });
export const forgetWidths = () => { widths = new Map(); };

/** The number of lines wrapped text takes, broken as browsers break it. */
function lines(text: string, font: string, width: number): number {
  let n = 0;
  for (const part of text.split('\n')) {
    n++; let x = 0;
    for (const word of part.split(/(?<=[\s-])/)) {
      let w = widthOf(word, font); const bare = widthOf(word.trimEnd(), font);
      if (x && x + bare > width) { n++; x = 0; }
      while (w > width && w === bare && word.length > 1) { n++; w -= width; }
      x += w;
    }
  }
  return n;
}
export function heightOf(book: Book, s: SheetView, r: number, cols: number[]): number {
  let most = 0;
  for (const c of cols) {
    if (book.mergeAt(s, r, c)) continue;
    let st = book.style(s, r, c); if (st.runs) { const l = partsOfText(st, book.said(s, r, c).text)?.map((p) => p.look); if (l) st = { ...st, b: st.b || l.some((x) => x.b) ? 1 : undefined, size: Math.max(st.size ?? DEFAULT_SIZE, ...l.map((x) => x.size ?? 0)) }; } const size = px(st.size ?? DEFAULT_SIZE) * LINE, text = st.wrap ? book.said(s, r, c).text : '';
    most = Math.max(most, Math.ceil(size * (text ? lines(text, fontOf(st), (book.line(s, 'colInfo', c).size ?? COL_WIDTH) - PAD * 2 - (st.indent ?? 0) * 9) : 1) + 4));
  }
  return Math.min(most, 1200);
}
/** The width a column needs for everything in it. */
export function fitCol(book: Book, s: SheetView, c: number): number {
  let most = 0;
  for (let r = 0, n = 0; r <= s.used.r && n < 5000; r++) { if (!book.has(s, r, c) || book.mergeAt(s, r, c)) continue; n++; const st = book.style(s, r, c); if (st.runs && !book.said(s, r, c).text.includes('\n')) { most = Math.max(most, wideText(book.said(s, r, c).text, st) + (st.indent ?? 0) * 9); continue; } for (const line of book.said(s, r, c).text.split('\n')) most = Math.max(most, widthOf(line, fontOf(st)) + (st.indent ?? 0) * 9); }
  return most ? Math.min(600, Math.ceil(most) + PAD * 2 + 4) : COL_WIDTH;
}
