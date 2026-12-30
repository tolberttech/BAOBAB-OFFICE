/** Reading a PDF aloud. A PDF only says where words stand, so lines are put together to sentences here, and each letter still knows its place on the page. */
import { spoken, type Place, type Reader, type Sentence } from '../aloud/voices.ts';
import { t } from '../i18n.ts';
import type { PageOf } from './edit.ts';

export interface Item { str: string; /** Where it stands: two directions, then the place from the left and from below. */ transform: number[]; width: number; hasEOL?: boolean }
interface Line { text: string; /** The number of each letter among all letters of the page. */ at: number[]; angle: number; /** Along the line, and from line to line. */ left: number; right: number; down: number; size: number; last: number }
/** Letters on one page are numbered from its first number on. */
const PAGE = 1e6, LIST = /^([•▪◦●■*–-]|\(?[\da-z]{1,3}[.)])\s/i, NUMBER = /^(page|seite)?\s*[-–|]?\s*(\d+|[ivxlc]+)\s*([-–|]|(\/|of|sur|de)\s*\d+)?$/i;

/** The sentences of a page in the order in which they were put there, without the page number at its edge. */
export function pageWords(items: readonly Item[], height: number): Sentence[] {
  const lines: Line[] = []; let n = 0;
  for (const i of items) {
    const [a = 1, b = 0, c = 0, d = 0, x = 0, y = 0] = i.transform, size = Math.hypot(c, d) || Math.hypot(a, b) || 1, angle = Math.atan2(b, a), left = x * Math.cos(angle) + y * Math.sin(angle), down = x * Math.sin(angle) - y * Math.cos(angle), from = n, at = Array.from({ length: i.str.length }, (_, k) => from + k); n += i.str.length; if (!i.str) continue;
    const l = lines.at(-1), same = l && Math.abs(l.angle - angle) < 0.02 && Math.abs(down - l.down) < 0.5 * Math.max(size, l.size) && left > l.right - Math.max(size, l.size);
    if (!i.str.trim()) { if (same) { l.text += i.str; l.at.push(...at); } continue; }
    if (same) { if (left - l.right > 0.2 * size && !/\s$/.test(l.text)) { l.text += ' '; l.at.push(l.at.at(-1)!); } l.text += i.str; l.at.push(...at); l.right = Math.max(l.right, left + i.width); l.size = Math.max(l.size, size); } else lines.push({ text: i.str, at, angle, left, right: left + i.width, down, size, last: y });
  }
  const kept = lines.filter((l) => !(NUMBER.test(l.text.trim()) && l.text.trim() && (l.last < height * 0.09 || l.last > height * 0.92))), edge = new Map<number, number>(), out: Sentence[] = []; for (const l of kept) { const k = Math.round(l.left / 20); edge.set(k, Math.max(edge.get(k) ?? 0, l.right)); }
  let text = '', at: number[] = [], was: Line | null = null; const done = () => { if (text) out.push(...spoken(text, at)); text = ''; at = []; };
  for (const l of kept) {
    if (was) {
      const gap = l.down - was.down, size = Math.max(l.size, was.size), short = was.right < was.left + 0.72 * ((edge.get(Math.round(was.left / 20)) ?? was.right) - was.left);
      // A gap, other letters, a list, or a line that ends early before a new one begins: then another paragraph.
      if (Math.abs(l.angle - was.angle) > 0.02 || gap > 1.75 * size || Math.max(l.size, was.size) > 1.12 * Math.min(l.size, was.size) || LIST.test(l.text) || Math.abs(gap) < 0.5 * size || (short && /^[\p{Lu}\p{N}]/u.test(l.text.trim()))) done();
      else if (/\p{L}[-\u00ad\u2010]\s*$/u.test(text) && /^\p{Ll}/u.test(l.text)) { const end = text.replace(/[-\u00ad\u2010]\s*$/u, '').length; text = text.slice(0, end); at.length = end; } else if (!/\s$/.test(text)) { text += ' '; at.push(at.at(-1)!); }
    }
    text += l.text; at.push(...l.at); was = l;
  }
  done(); return out;
}

/** The sentences of many pages, each looked up when its turn has come. */
export function wordsReader(count: () => number, page: (n: number) => Promise<Sentence[]>): Pick<Reader, 'from' | 'before'> {
  const lift = (s: Sentence, n: number): Sentence => ({ ...s, from: s.from + n * PAGE, to: s.to + n * PAGE, at: s.at.map((x) => x + n * PAGE) });
  const from = async (pos: number): Promise<Sentence | null> => { for (let n = Math.floor(pos / PAGE); n < count(); n++) { const s = (await page(n)).find((x) => x.to + n * PAGE > pos); if (s) return lift(s, n); } return null; };
  return { from, before: async (pos) => { for (let n = Math.min(count() - 1, Math.floor(pos / PAGE)); n >= 0; n--) { const s = (await page(n)).filter((x) => x.to + n * PAGE <= pos).at(-1); if (s) return lift(s, n); } return from(0); } };
}

interface Desk { pages: () => PageOf[]; now: () => number; view: (id: string) => HTMLElement | null; area: HTMLElement; words: (p: PageOf) => Promise<{ items: readonly unknown[]; height: number }> }
export function pdfReader(o: Desk): Reader {
  const known = new Map<string, Promise<Sentence[]>>(), sentencesOf = (n: number) => { const p = o.pages()[n]; if (!p) return Promise.resolve([]); const key = `${p.src}:${p.n}`, had = known.get(key); if (had) return had; const made = o.words(p).then(({ items, height }) => pageWords(items.filter((i): i is Item => 'str' in (i as object)), height)); known.set(key, made); return made; };
  let place: Place | null = null, wanted = false, closed = false; const spans = (n: number) => { const p = o.pages()[n], el = p && o.view(p.id); return el ? [...el.querySelectorAll<HTMLElement>('.textLayer [data-i]')].sort((a, b) => Number(a.dataset.i) - Number(b.dataset.i)) : []; };
  /** The letters on the screen that belong to a place. */
  const ranges = (at: { from: number; to: number } | null): Range[] => { if (!at) return []; const n = Math.floor(at.from / PAGE), out: Range[] = []; let k = n * PAGE; for (const s of spans(n)) { const word = s.firstChild, size = s.textContent?.length ?? 0, a = Math.max(0, at.from - k), b = Math.min(size, at.to - k); k += size; if (word?.nodeType === 3 && b > a) { const r = document.createRange(); r.setStart(word, a); r.setEnd(word, b); out.push(r); } } return out; };
  const paint = () => {
    const all = ranges(place), word = ranges(place?.word ?? null);
    if ('highlights' in CSS) for (const [name, list] of [['aloud', all], ['aloud-word', word]] as const) { if (list.length) { const h = new Highlight(...list); h.priority = name === 'aloud' ? 0 : 1; CSS.highlights.set(name, h); } else CSS.highlights.delete(name); }
    else { for (const s of o.area.querySelectorAll('.aloud-here')) s.classList.remove('aloud-here'); for (const r of word.length ? word : all) r.startContainer.parentElement?.classList.add('aloud-here'); }
    if (wanted && all.length) { wanted = false; const r = all[0]!.getBoundingClientRect(), box = o.area.getBoundingClientRect(); if (r.top < box.top + 40 || r.bottom > box.bottom - 60) o.area.scrollTop += r.top - box.top - box.height / 3; }
  };
  const ready = () => { if (!closed) paint(); }; o.area.addEventListener('ready', ready);
  /** The place of a point of the selection, if it is among the words of a page. */
  const spot = (node: globalThis.Node | null, offset: number): number | null => { const el = node?.nodeType === 3 ? node.parentElement : (node as HTMLElement | null), span = el?.closest<HTMLElement>('[data-i]'), n = span ? o.pages().findIndex((p) => o.view(p.id)?.contains(span)) : -1; if (!span || n < 0) return null; let k = n * PAGE; for (const s of spans(n)) { if (s === span) return k + (node!.nodeType === 3 ? offset : 0); k += s.textContent?.length ?? 0; } return null; };
  return {
    ...wordsReader(() => o.pages().length, sentencesOf), none: t('There are no words to read here. “Read the words in scans” finds them on pages that are pictures.'), gone: () => closed || !o.area.isConnected, now: () => place,
    sample: async () => { let s = ''; for (let n = o.now(); n < o.pages().length && n < o.now() + 5 && s.length < 3000; n++) s += (await sentencesOf(n)).map((x) => `${x.text} `).join(''); return s; },
    chosen: () => { const s = getSelection(), r = s?.rangeCount ? s.getRangeAt(0) : null, from = r && spot(r.startContainer, r.startOffset), to = r && spot(r.endContainer, r.endOffset); if (from !== null && to !== null && (to > from || Math.floor(from / PAGE) === o.now())) return { from, to: Math.max(from, to) }; const at = o.now() * PAGE; return { from: at, to: at, loose: true }; },
    mark: (p) => { place = p; paint(); }, show: () => { if (!place) return; wanted = true; const n = Math.floor(place.from / PAGE); if (!spans(n).length) o.view(o.pages()[n]!.id)?.scrollIntoView({ block: 'start' }); paint(); },
  };
}
