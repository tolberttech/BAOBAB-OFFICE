/** What the functions do, in the language of the reader. Loaded when the first formula is written, not with the page. */
import { useEffect, useState } from 'react';
import { language } from '../../i18n.ts';

export interface About { group: string; text: string }
export function readAbout(source: string): Map<string, About> {
  const out = new Map<string, About>(); let group = '';
  for (const line of source.trim().split('\n')) if (line.startsWith('# ')) group = line.slice(2); else { const cut = line.indexOf('|'); out.set(line.slice(0, cut), { group, text: line.slice(cut + 1) }); }
  return out;
}
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', "'").toLowerCase();
/** The functions whose name begins with the words first, then those with the words in the name, then those that do what the words say. */
export function searchFunctions(all: [name: string, hint: string][], about: Map<string, About> | null, words: string, group: string): string[] {
  const q = plain(words.trim()), parts = q.split(/\s+/).filter(Boolean), score = (n: string, hint: string): number => { const name = n.toLowerCase(), a = about?.get(n); if (group && a?.group !== group) return 0; if (!q) return 1; if (name === q) return 5; if (name.startsWith(q)) return 4; if (name.includes(q)) return 3; const text = plain(`${a?.text ?? ''} ${hint} ${a?.group ?? ''}`); return parts.every((p) => text.includes(p)) ? 2 : 0; };
  return all.map(([n, h]) => [n, score(n, h)] as const).filter(([, s]) => s).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1)).map(([n]) => n);
}
let loaded: Map<string, About> | null = null, loading: Promise<Map<string, About>> | null = null;
const load = () => (loading ??= (language === 'fr' ? import('./fr.ts') : import('./en.ts')).then((m) => (loaded = readAbout(m.default)), (e: unknown) => { loading = null; throw e; }));
export function useAbout(wanted = true): Map<string, About> | null {
  const [about, setAbout] = useState(loaded);
  useEffect(() => { if (about || !wanted) return; let here = true; void load().then((m) => { if (here) setAbout(m); }, () => { /* The names and what they need are shown without it. */ }); return () => { here = false; }; }, [about, wanted]);
  return about;
}
