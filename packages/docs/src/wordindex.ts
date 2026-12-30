/** An index for the back of a document: words in the text are marked, and listed by the alphabet with the pages they are on. */
import { plainText, walk, type Node } from './index.ts';

/** One marked place. `under` is a word that is listed below `term`; with `see` it points to another word instead of a page. */
export interface IndexMark { term: string; under: string; see: string }
const words = (v: unknown) => (typeof v === 'string' ? v.replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, 120) : '');
export const cleanMark = (raw: Record<string, unknown> | undefined): IndexMark => ({ term: words(raw?.term), under: words(raw?.under), see: words(raw?.see) });
const gone = (n: Node) => !!n.marks?.some((m) => m.type === 'deletion');
/** All marked places in the order of the text. */
export const marksOf = (doc: Node): { node: Node; mark: IndexMark }[] => [...walk(doc)].filter((n) => n.type === 'indexMark' && !gone(n)).map((node) => ({ node, mark: cleanMark(node.attrs) })).filter((x) => x.mark.term);

export const hasIndex = (doc: Node) => [...walk(doc)].some((n) => n.type === 'wordIndex') && marksOf(doc).length > 0;

export interface IndexLine { words: string; /** Below another word. */ under: boolean; /** Each page once, with the first place on it (its number among all marks). */ pages: { page: number | null; at: number }[]; see: string[] }
export interface IndexGroup { letter: string; lines: IndexLine[] }
const key = (s: string) => s.toLocaleLowerCase();
/** The first letter without its accents. What does not begin with a letter comes first. */
export const letterOf = (s: string) => { const c = [...s.normalize('NFD').replace(/^[^\p{L}\p{N}]+/u, '')][0] ?? ''; return /\p{L}/u.test(c) ? c.toLocaleUpperCase() : '#'; };
/** The index. `page` says on which page a mark stands; where nobody knows it, each mark counts by itself. */
export function indexOf(marks: IndexMark[], page: (at: number) => number | undefined = () => undefined): IndexGroup[] {
  type Entry = { words: string; pages: Map<string, { page: number | null; at: number }>; see: Map<string, string>; under: Map<string, Entry> };
  const all = new Map<string, Entry>(), into = (map: Map<string, Entry>, s: string) => { let e = map.get(key(s)); if (!e) map.set(key(s), e = { words: s, pages: new Map(), see: new Map(), under: new Map() }); return e; };
  marks.forEach((m, at) => {
    if (!m.term) return; let e = into(all, m.term); if (m.under) e = into(e.under, m.under); if (m.see) { if (!e.see.has(key(m.see))) e.see.set(key(m.see), m.see); return; }
    const n = page(at), k = n === undefined ? `at ${at}` : String(n); if (!e.pages.has(k)) e.pages.set(k, { page: n ?? null, at });
  });
  const order = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true, ignorePunctuation: true }), sorted = (map: Map<string, Entry>) => [...map.values()].sort((a, b) => order.compare(a.words, b.words) || (a.words < b.words ? -1 : 1)), groups = new Map<string, IndexLine[]>();
  const line = (e: Entry, under: boolean): IndexLine => ({ words: e.words, under, pages: [...e.pages.values()].sort((a, b) => (a.page ?? 0) - (b.page ?? 0) || a.at - b.at), see: [...e.see.values()].sort(order.compare) });
  for (const e of sorted(all)) { const l = letterOf(e.words); groups.set(l, [...(groups.get(l) ?? []), line(e, false), ...sorted(e.under).map((u) => line(u, true))]); }
  return [...groups].map(([letter, lines]) => ({ letter, lines })).sort((a, b) => (a.letter === '#' ? -1 : b.letter === '#' ? 1 : order.compare(a.letter, b.letter)));
}

/** Where a word or a group of words stands in a text, as whole words, without regard to capitals. */
export function placesOfWords(text: string, look: string): number[] {
  const want = look.trim().toLowerCase(), low = text.toLowerCase(), out: number[] = []; if (!want || low.length !== text.length) return out;
  const part = /[\p{L}\p{M}\p{N}]/u; for (let i = low.indexOf(want); i >= 0; i = low.indexOf(want, i + want.length)) if (!(i && part.test(text[i - 1]!)) && !(i + want.length < text.length && part.test(text[i + want.length]!))) out.push(i); return out;
}
const NAME = /\p{Lu}[\p{L}\p{M}\p{N}'’-]+(?: (?:(?:of|de|du|des|d’|la|le) )?\p{Lu}[\p{L}\p{M}\p{N}'’-]+)*/gu;
/** Names and short forms that come up more than once: words that people often want in an index. */
export function suggestWords(doc: Node, most = 40): { words: string; count: number }[] {
  const texts = [...walk(doc)].filter((n) => n.type === 'paragraph' || n.type === 'heading').map((n) => ({ text: plainText(n), body: n.type === 'paragraph' })), had = new Set(marksOf(doc).map((m) => key(m.mark.under || m.mark.term))), found = new Set<string>();
  // A capital at the beginning of a sentence says nothing.
  for (const { text, body } of texts) if (body) for (const m of text.matchAll(NAME)) if (m[0].length > 2 && m.index && !/[.!?:…«“"(\n\t–-]\s*$/.test(text.slice(0, m.index)) && !/^\p{Lu}['’]/u.test(m[0])) found.add(m[0]);
  const count = (w: string) => texts.reduce((n, x) => n + placesOfWords(x.text, w).length, 0);
  return [...found].filter((w) => !had.has(key(w))).slice(0, 400).map((w) => ({ words: w, count: count(w) })).filter((x) => x.count > 1).sort((a, b) => b.count - a.count || (a.words < b.words ? -1 : 1)).slice(0, most);
}

/** What a field of Word says about a marked place, and back. */
const quoted = (s: string) => s.replace(/["\\:]/g, '\\$&');
export const markField = (m: IndexMark, see: string) => `XE "${quoted(m.term)}${m.under ? `:${quoted(m.under)}` : ''}"${m.see ? ` \\t "${see} ${m.see.replace(/["\\]/g, '\\$&')}"` : ''}`;
export function readMark(instr: string): IndexMark | null {
  const m = /^\s*XE\s+["“”]((?:\\.|[^"\\“”])*)["“”](.*)$/is.exec(instr); if (!m) return null; const parts = m[1]!.match(/(?:\\.|[^:\\])+/gs) ?? [], plain = (s: string | undefined) => (s ?? '').replace(/\\(.)/gs, '$1');
  const mark = cleanMark({ term: plain(parts[0]), under: parts.slice(1).map(plain).join(', '), see: plain(/\\t\s+["“”]((?:\\.|[^"\\“”])*)["“”]/i.exec(m[2]!)?.[1]).replace(/^\s*(?:see(?: also)?|voir(?: aussi)?)\s+/i, '') }); return mark.term ? mark : null;
}

/** Headings that Baobab itself writes into a file are in the language of the text. */
export function writtenIn(doc: Node): 'en' | 'fr' {
  let en = 0, fr = 0, seen = 0; for (const n of walk(doc)) { if (n.type !== 'text' || !n.text) continue; seen += n.text.length; en += n.text.match(/(?<![\p{L}'’])(?:the|and|of|is|to|for|with)(?![\p{L}'’])/giu)?.length ?? 0; fr += n.text.match(/(?<![\p{L}'’])(?:le|la|les|des|et|du|est|une|pour|dans)(?![\p{L}'’])/giu)?.length ?? 0; if (seen > 20_000) break; }
  return fr > en ? 'fr' : 'en';
}
export const OWN_WORDS = { en: { contents: 'Contents', index: 'Index', see: 'see' }, fr: { contents: 'Sommaire', index: 'Index', see: 'voir' } } as const;
