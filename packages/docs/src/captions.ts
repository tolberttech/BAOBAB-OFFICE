/** Numbered captions, such as “Figure 3: Wells in the north”, and the words elsewhere that refer to them or to a heading. */
import { plainText, walk, type Node } from './index.ts';
import { headingNumbers, type HeadingNumbers } from './lists.ts';

/** What a reference shows: “Figure 3”, “3”, the words themselves, or the page. */
export const SHOWS = ['label', 'number', 'text', 'page'] as const;
export type Shows = (typeof SHOWS)[number];
export interface Place { id: string; kind: 'heading' | 'caption'; label: string; number: number; text: string; level: number; /** The number of a heading, when they count themselves. */ no: string }
export const isPlaceId = (v: unknown): v is string => typeof v === 'string' && /^[0-9]{1,12}$/.test(v);
export const newPlaceId = (): string => String(100_000_000 + Math.floor(Math.random() * 899_999_999));
export const cleanLabel = (v: unknown): string => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N}\p{M} .'’-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40) : '') || 'Figure';
export const showsOf = (v: unknown): Shows => SHOWS.find((s) => s === v) ?? 'label';
const gone = (n: Node) => !!n.marks?.some((m) => m.type === 'deletion');
/** What stands between the number and the words. */
export const AFTER_NUMBER = /^[\s:.\u2013\u2014-]+/;
export const counterOf = (n: Node): Node | undefined => (n.type === 'paragraph' ? n.content?.find((c) => c.type === 'counter' && !gone(c)) : undefined);

/** Every caption and heading, in the order of the text. Captions with the same label are counted together. */
export function placesIn(doc: Node, style: HeadingNumbers = 'none'): Place[] {
  const numbers = headingNumbers(doc, style);
  const counts = new Map<string, number>(), out: Place[] = [];
  for (const n of walk(doc)) {
    if (n.type === 'heading') { const text = plainText(n); if (text) out.push({ id: isPlaceId(n.attrs?.ref) ? n.attrs.ref : '', kind: 'heading', label: '', number: 0, text, level: Number(n.attrs?.level) || 1, no: numbers.get(n) ?? '' }); continue; }
    const c = counterOf(n); if (!c) continue; const label = cleanLabel(c.attrs?.label), number = (counts.get(label) ?? 0) + 1; counts.set(label, number);
    out.push({ id: isPlaceId(c.attrs?.id) ? c.attrs.id : '', kind: 'caption', label, number, text: plainText({ ...n, content: n.content!.slice(n.content!.indexOf(c) + 1) }).replace(AFTER_NUMBER, ''), level: 0, no: '' });
  }
  return out;
}
/** What a reference to this place shows. The page is only known where the text is laid out. */
export function refersTo(p: Place, shows: Shows, page?: number): string { return shows === 'page' ? String(page ?? '…') : p.kind === 'heading' ? (shows === 'number' && p.no.replace(/\.$/, '')) || p.text : shows === 'text' ? p.text : shows === 'number' ? String(p.number) : `${p.label} ${p.number}`; }
/** The numbers of the captions and the words of the references, for each of those nodes. */
export function shownIn(doc: Node, style: HeadingNumbers = 'none'): Map<Node, string> {
  const places = placesIn(doc, style), byId = new Map(places.map((p) => [p.id, p] as const).reverse()), captions = places.filter((p) => p.kind === 'caption'), out = new Map<Node, string>(); let i = 0;
  for (const n of walk(doc)) { const c = counterOf(n); if (c) { const p = captions[i++]!; out.set(c, `${p.label} ${p.number}`); } else if (n.type === 'crossRef') { const p = byId.get(String(n.attrs?.target)); out.set(n, p && p.id ? refersTo(p, showsOf(n.attrs?.shows)) : '(?)'); } }
  return out;
}
export const labelsIn = (doc: Node): string[] => [...new Set(placesIn(doc).filter((p) => p.kind === 'caption').map((p) => p.label))];
/** How captions look. */
export const CAPTION = { size: 9, color: '#44546a' };
/** Whether nothing may come between these two, not even the end of a page. */
export const staysWith = (n: Node, next: Node): boolean => (counterOf(next) ? n.type === 'paragraph' && !counterOf(n) && !!n.content?.some((c) => c.type === 'image' || c.type === 'chart') : !!counterOf(n) && next.type === 'table');
