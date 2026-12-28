/** Sources, how they are named in the text, and the list of them at the end. Each citation carries its source with it, so nothing is lost when text is copied or two people write at once. */
import { walk, type Node } from './index.ts';

export const SOURCE_KINDS = ['book', 'article', 'web', 'report'] as const, CITE_STYLES = ['apa', 'mla', 'chicago', 'harvard', 'ieee'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number]; export type CiteStyle = (typeof CITE_STYLES)[number];
/** `authors` are written as "Surname, First name", with semicolons between them. `container` is the journal or website it appeared in. */
export interface Source { id: string; kind: SourceKind; authors: string; title: string; year: string; container: string; volume: string; issue: string; pages: string; publisher: string; place: string; url: string; accessed: string }
export interface Run { text: string; italic?: boolean }
export interface Cited { entries: { source: Source; number: number; runs: Run[] }[]; /** What stands in the text. */ mark: (id: string, page?: string) => string }

const FIELDS = ['authors', 'title', 'year', 'container', 'volume', 'issue', 'pages', 'publisher', 'place', 'url', 'accessed'] as const;
/** Sources come from other people's browsers and from pasted text, so every part is checked. */
export function cleanSource(raw: unknown): Source | null {
  if (!raw || typeof raw !== 'object') return null; const r = raw as Record<string, unknown>; if (typeof r.id !== 'string' || !/^[\w-]{1,64}$/.test(r.id)) return null;
  return { id: r.id, kind: SOURCE_KINDS.find((k) => k === r.kind) ?? 'book', ...(Object.fromEntries(FIELDS.map((f) => [f, typeof r[f] === 'string' ? (r[f] as string).replace(/\s+/g, ' ').trim().slice(0, 500) : ''])) as Record<(typeof FIELDS)[number], string>) };
}

/** The sources of a document in the order they are first named. */
export function sourcesOf(doc: Node): Source[] {
  const out = new Map<string, Source>(); for (const n of walk(doc)) if (n.type === 'citation' && !n.marks?.some((m) => m.type === 'deletion')) { const s = cleanSource(n.attrs?.source); if (s && !out.has(s.id)) out.set(s.id, s); } return [...out.values()];
}

interface Person { last: string; first: string }
const people = (s: Source): Person[] => s.authors.split(';').map((a) => a.trim()).filter(Boolean).map((a) => { const at = a.indexOf(','); return at < 0 ? { last: a, first: '' } : { last: a.slice(0, at).trim(), first: a.slice(at + 1).trim() }; });
const initials = (p: Person) => p.first.split(/[\s.]+/).filter(Boolean).map((w) => w.split('-').map((x) => `${[...x][0]!.toUpperCase()}.`).join('-')).join(' ');
const join = (list: string[], and: string, comma = true) => (list.length < 2 ? list[0] ?? '' : list.length === 2 ? `${list[0]}${comma && and === '&' ? ',' : ''} ${and} ${list[1]}` : `${list.slice(0, -1).join(', ')}${comma ? ',' : ''} ${and} ${list.at(-1)}`);
const stop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`), short = (t: string) => { const w = t.split(' '); return w.length > 5 ? `${w.slice(0, 5).join(' ')}…` : t; };

export function cited(doc: Node, style: CiteStyle): Cited {
  const all = sourcesOf(doc), key = (s: Source) => `${people(s).map((p) => `${p.last} ${p.first}`).join(' ') || s.title}`.toLowerCase();
  const sorted = style === 'ieee' ? all : [...all].sort((a, b) => key(a).localeCompare(key(b)) || a.year.localeCompare(b.year) || a.title.localeCompare(b.title));
  const names = (s: Source) => { const p = people(s).map((x) => x.last); return !p.length ? `“${short(s.title || s.url)}”` : p.length === 1 ? p[0]! : p.length === 2 ? `${p[0]} ${style === 'apa' ? '&' : 'and'} ${p[1]}` : `${p[0]} et al.`; };
  // Two works by the same people in one year are told apart by a letter.
  const letter = new Map<string, string>(); if (style !== 'ieee' && style !== 'mla') { const same = new Map<string, Source[]>(); for (const s of sorted) { const k = `${names(s)}|${s.year}`; same.set(k, [...(same.get(k) ?? []), s]); } for (const group of same.values()) if (group.length > 1) group.forEach((s, i) => letter.set(s.id, String.fromCharCode(97 + (i % 26)))); }
  const year = (s: Source) => `${s.year || 'n.d.'}${letter.get(s.id) ? `${s.year ? '' : '-'}${letter.get(s.id)}` : ''}`, number = new Map(sorted.map((s, i) => [s.id, i + 1])), byId = new Map(sorted.map((s) => [s.id, s]));
  const mark = (id: string, page = '') => {
    const s = byId.get(id); if (!s) return ''; const p = page.trim(), pp = p && `${/[-–,]/.test(p) ? 'pp.' : 'p.'} ${p}`;
    if (style === 'ieee') return `[${number.get(id)}${pp ? `, ${pp}` : ''}]`; if (style === 'mla') return `(${names(s)}${p ? ` ${p}` : ''})`; if (style === 'chicago') return `(${names(s)} ${year(s)}${p ? `, ${p}` : ''})`; return `(${names(s)}, ${year(s)}${pp ? `, ${pp}` : ''})`;
  };
  return { mark, entries: sorted.map((s) => ({ source: s, number: number.get(s.id)!, runs: entry(s, style, year(s), number.get(s.id)!) })) };
}

function entry(s: Source, style: CiteStyle, year: string, n: number): Run[] {
  const out: Run[] = [], add = (text: string, italic = false) => { if (!text) return; const last = out.at(-1); if (last && !!last.italic === italic) last.text += text; else out.push(italic ? { text, italic } : { text }); };
  const who = people(s), title = s.title || 'Untitled', pages = s.pages.replace(/(\d)\s*-+\s*(\d)/g, '$1–$2'), part = s.kind === 'article' || s.kind === 'web', house = [s.place, s.publisher].filter(Boolean).join(': '), pp = pages && `${/[–,]/.test(pages) ? 'pp.' : 'p.'} ${pages}`;
  const family = (p: Person, short: boolean) => (p.first ? `${p.last}, ${short ? initials(p) : p.first}` : p.last), natural = (p: Person) => [p.first, p.last].filter(Boolean).join(' ');
  if (style === 'apa' || style === 'harvard') {
    const apa = style === 'apa', by = join(who.map((p) => family(p, true)), apa ? '&' : 'and', apa), end = apa ? '.' : '', whole = !part || s.kind === 'web';
    if (by) add(`${apa ? stop(by) : by} (${year})${end} `); if (apa || whole) add(apa ? stop(title) : title, whole); else add(`‘${title}’`); if (!by) add(` (${year})`);
    if (s.kind === 'article') { add(apa ? ' ' : ', '); add(s.container, true); if (s.volume) { add(', '); add(s.volume, apa); } if (s.issue) add(`(${s.issue})`); if (pages) add(`, ${apa ? pages : pp}`); add('.'); }
    else { if (!apa || !by) add('.'); const from = apa ? (s.kind === 'web' ? s.container : s.publisher) : s.kind === 'web' ? s.container : house; if (from) add(` ${stop(from)}`); }
    if (s.url) add(apa ? ` ${s.url}` : ` Available at: ${s.url}${s.accessed ? ` (Accessed: ${s.accessed})` : ''}.`);
  } else if (style === 'ieee') {
    const by = join(who.map((p) => [initials(p), p.last].filter(Boolean).join(' ')), 'and'); add(`[${n}] ${by ? `${by}, ` : ''}`); if (part) add(`“${title},” `); else { add(title, true); add('. '); }
    if (s.kind === 'article') { add(s.container, true); add([s.volume && `, vol. ${s.volume}`, s.issue && `, no. ${s.issue}`, pp && `, ${pp}`, `, ${year}.`].filter(Boolean).join('')); } else add(`${[s.kind === 'web' ? s.container : house, year].filter(Boolean).join(', ')}.`);
    if (s.url) add(` ${s.url}${s.accessed ? ` (accessed ${s.accessed})` : ''}`);
  } else {
    const by = join(who.map((p, i) => (i ? natural(p) : family(p, false))), 'and'), many = style === 'mla' && who.length > 2 ? `${family(who[0]!, false)}, et al` : who.length === 2 ? `${family(who[0]!, false)}, and ${natural(who[1]!)}` : by; if (many) add(`${stop(many)} `);
    if (style === 'chicago' && many) add(`${stop(year)} `); if (part) add(`“${stop(title)}” `); else { add(title, true); add('. '); } if (style === 'chicago' && !many) add(`${stop(year)} `);
    if (s.kind === 'article') { add(s.container, true); add(style === 'mla' ? `${[s.volume && `, vol. ${s.volume}`, s.issue && `, no. ${s.issue}`, `, ${year}`, pp && `, ${pp}`].filter(Boolean).join('')}.` : `${s.volume && ` ${s.volume}`}${s.issue && ` (${s.issue})`}${pages && `: ${pages}`}.`); }
    else if (style === 'mla') { if (s.kind === 'web' && s.container) { add(s.container, true); add(`, ${year}.`); } else add(`${[s.publisher, year].filter(Boolean).join(', ')}.`); } else { const from = s.kind === 'web' ? s.container : house; if (from) add(stop(from)); }
    if (s.url) add(` ${stop(s.url)}${s.accessed ? ` Accessed ${stop(s.accessed)}` : ''}`);
  }
  return out;
}

/** Reads what Google Scholar and libraries give out under "BibTeX". */
export function readBibtex(text: string): Source[] {
  const out: Source[] = [], accents: Record<string, string> = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', c: '\u0327' };
  const plain = (s: string) => s.replace(/\\(['`^"~c])\s*\{?(\p{L})\}?/gu, (_, a: string, l: string) => (l + accents[a]!).normalize('NFC')).replace(/\\&/g, '&').replace(/[{}]/g, '').replace(/\\[a-z]+\s?/gi, '').replace(/~/g, ' ').replace(/\s+/g, ' ').trim();
  for (const m of text.slice(0, 500_000).matchAll(/@(\w+)\s*\{\s*([^,\s]*)\s*,/g)) {
    const type = m[1]!.toLowerCase(); if (['comment', 'string', 'preamble'].includes(type)) continue; const f: Record<string, string> = {}; let i = m.index + m[0].length;
    for (;;) {
      const name = /^[\s,]*([\w-]+)\s*=\s*/.exec(text.slice(i, i + 200)); if (!name) break; i += name[0].length; const open = text[i]; let end = i;
      if (open === '{') { let deep = 0; do { if (text[end] === '{') deep++; if (text[end] === '}') deep--; end++; } while (deep && end < text.length); } else if (open === '"') { end = text.indexOf('"', i + 1) + 1 || text.length; } else while (end < text.length && !/[,}\n]/.test(text[end]!)) end++;
      f[name[1]!.toLowerCase()] = plain(open === '"' ? text.slice(i + 1, end - 1) : text.slice(i, end)); i = end;
    }
    const authors = (f.author ?? f.editor ?? '').split(/\s+and\s+/i).filter((a) => a && a !== 'others').map((a) => { if (a.includes(',')) return a; const w = a.split(' '); return w.length > 1 ? `${w.at(-1)}, ${w.slice(0, -1).join(' ')}` : a; }).join('; ');
    const s = cleanSource({ id: crypto.randomUUID(), kind: /article|inproceedings|conference|incollection/.test(type) ? 'article' : /misc|online|electronic/.test(type) ? 'web' : /report|thesis/.test(type) ? 'report' : 'book', authors, title: f.title, year: f.year ?? /\d{4}/.exec(f.date ?? '')?.[0], container: f.journal ?? f.booktitle ?? f.howpublished?.replace(/^\\?url/, ''), volume: f.volume, issue: f.number, pages: f.pages?.replace(/--+/g, '–'), publisher: f.publisher ?? f.institution ?? f.school, place: f.address, url: f.url ?? (f.doi ? `https://doi.org/${f.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')}` : '') });
    if (s && (s.title || s.authors)) out.push(s);
  }
  return out;
}
