/** Changed formatting that waits to be accepted. The mark `restyled` keeps, as JSON, what the words looked like before. */
import { cleanFill, cleanFrame, cleanStops } from './frame.ts';
import type { Mark, Node } from './index.ts';

export const STYLE_MARKS = ['bold', 'italic', 'underline', 'strike', 'subscript', 'superscript', 'code', 'textStyle', 'highlight'];
const ATTRS: Record<string, string[]> = { textStyle: ['color', 'backgroundColor', 'fontFamily', 'fontSize', 'lineHeight'], highlight: ['color'] };
/** Only the marks for the look of words, with attributes that cannot carry anything else. */
export function styleMarks(marks: readonly { type: string; attrs?: Record<string, any> | null | undefined }[]): Mark[] {
  const out: Mark[] = [];
  for (const type of STYLE_MARKS) {
    const m = marks.find((x) => x?.type === type); if (!m) continue;
    const attrs = Object.fromEntries((ATTRS[type] ?? []).flatMap((k) => { const v = m.attrs?.[k]; return typeof v === 'string' && v && v.length <= 200 && !/[;{}<>\\]|url\s*\(/i.test(v) ? [[k, v]] : []; }));
    if (type === 'textStyle' && !Object.keys(attrs).length) continue; out.push({ type, ...(Object.keys(attrs).length ? { attrs } : {}) });
  }
  return out;
}
export const styleKey = (marks: Parameters<typeof styleMarks>[0]): string => JSON.stringify(styleMarks(marks));
/** What the words looked like before. */
export function styleBefore(kept: unknown): Mark[] { try { const x: unknown = JSON.parse(String(kept)); return Array.isArray(x) ? styleMarks(x.filter((m) => m && typeof m === 'object')) : []; } catch { return []; } }
/** Marks words of `now` whose look is not that of `was`. */
export function restyled(was: Node, now: Node, by: { author: string; at: string }): Node {
  if (now.text === undefined || was.text === undefined) return now; const before = styleKey(was.marks ?? []); if (before === styleKey(now.marks ?? [])) return now;
  return { ...now, marks: [...(now.marks ?? []).filter((m) => m.type !== 'restyled'), { type: 'restyled', attrs: { author: by.author, authorId: null, at: by.at, before } }] };
}

/** Changes to a whole paragraph, kept in three attributes as JSON: `reshaped` holds its earlier form, `parted` says that it was split off or added behind the one before, `joins` that it is to be joined with that one. */
export const EDGES = ['reshaped', 'parted', 'joins'] as const;
/** A whole table row that is new, or goes. On cells, the same for a whole column: every cell in it carries the note. */
export const ROWS = ['added', 'gone'] as const;
export interface Signed { author: string; authorId: string | null; at: string }
export interface Shape { type: 'paragraph' | 'heading'; attrs: Record<string, string | number> }
const LENGTHS = ['indent', 'indentRight', 'firstLine', 'spaceBefore', 'spaceAfter', 'lineHeight'];
/** The form of a paragraph: heading or not, alignment, distances, lines around it, colour and tab stops. Nothing else gets through. */
export function shapeOf(type: unknown, attrs: Record<string, any> | null | undefined): Shape {
  const heading = type === 'heading', a = attrs ?? {}, out: Shape['attrs'] = {};
  if (heading) { const l = Math.round(Number(a.level)); out.level = l >= 1 && l <= 6 ? l : 1; }
  if (['center', 'right', 'justify'].includes(a.textAlign)) out.textAlign = a.textAlign;
  for (const k of LENGTHS) if (typeof a[k] === 'number' && Number.isFinite(a[k]) && Math.abs(a[k]) <= 2000) out[k] = a[k];
  const frame = cleanFrame(a.frame), fill = cleanFill(a.fill), stops = cleanStops(a.stops); if (frame) out.frame = frame; if (fill) out.fill = fill; if (stops) out.stops = stops;
  return { type: heading ? 'heading' : 'paragraph', attrs: out };
}
export const shapeKey = (s: Shape): string => JSON.stringify(s);
const parsed = (v: unknown): any => { if (typeof v !== 'string') return null; try { const x: unknown = JSON.parse(v); return x && typeof x === 'object' ? x : null; } catch { return null; } };
/** Who made a change to a paragraph, or null when there is none. */
export function signed(v: unknown): Signed | null { const x = parsed(v); return x ? { author: String(x.author ?? '').slice(0, 100), authorId: typeof x.authorId === 'string' ? x.authorId : null, at: String(x.at ?? '').slice(0, 40) } : null; }
export const sign = (by: { author: string; authorId?: string | null; at: string }, before?: Shape): string => JSON.stringify({ author: by.author, authorId: by.authorId ?? null, at: by.at, ...(before ? { before } : {}) });
/** The form the paragraph had before. */
export function shapeBefore(v: unknown): Shape | null { const b = parsed(v)?.before; return b && typeof b === 'object' ? shapeOf(b.type, b.attrs) : null; }
/** Notes on `now` the form of `was`, when they are not the same. */
export function reshaped(was: Node, now: Node, by: { author: string; at: string }): Node { const before = shapeOf(was.type, was.attrs); return shapeKey(before) === shapeKey(shapeOf(now.type, now.attrs)) ? now : { ...now, attrs: { ...now.attrs, reshaped: sign(by, before) } }; }
