/**
 * Every sentence people see goes through t(), written in English where it is used. A language is a table from those sentences to its own, in `lang/`.
 * scripts/words.mjs finds all sentences, and a test makes sure that no language misses one. What the server says is translated here as well: in a table,
 * {0} and {1} stand for the names and numbers in it.
 */
export const LANGUAGES = [{ id: 'en', name: 'English', checked: true }, { id: 'fr', name: 'Français', checked: false }] as const; export type Language = (typeof LANGUAGES)[number]['id'];
const TABLES: Partial<Record<Language, () => Promise<{ default: Record<string, string> }>>> = { fr: () => import('./lang/fr.json') };
const FILES: typeof TABLES = { fr: () => import('./lang/files.fr.json') };
const known = (l: string | null | undefined) => LANGUAGES.find((x) => x.id === l?.slice(0, 2).toLowerCase())?.id, kept = () => { try { return localStorage.getItem('baobab-language'); } catch { return null; } };
/** What the person chose, or null to follow the browser. */
export const chosen: Language | null = known(kept()) ?? null;
export const language: Language = chosen ?? navigator.languages.map(known).find(Boolean) ?? 'en';
/** For dates and numbers: the country the browser names, when it speaks the same language. */
export const locale: string = navigator.languages.find((l) => known(l) === language) ?? language;
const numbers = (() => { try { const n = localStorage.getItem('baobab-numbers'); return n === 'comma' || n === 'point' ? n : null; } catch { return null; } })();
/** Whether numbers are written 1 234,56 and not 1,234.56. The person's choice, or what is usual in the language. */
export const chosenNumbers = numbers, comma = numbers ? numbers === 'comma' : language === 'fr';
export function chooseNumbers(n: 'comma' | 'point' | null) { try { if (n) localStorage.setItem('baobab-numbers', n); else localStorage.removeItem('baobab-numbers'); } catch { /* It follows the language then. */ } location.reload(); }
let words: Record<string, string> = {}; const patterns: [RegExp, string][] = [], met = new Map<string, string>();
/** Fetches the table before anything is drawn. Without it, English is better than nothing. */
export async function loadLanguage() {
  document.documentElement.lang = language; const load = TABLES[language]; if (!load) return;
  try { words = (await load()).default; } catch { document.documentElement.lang = 'en'; return; }
  for (const [k, v] of Object.entries(words)) if (/\{\d\}/.test(k)) patterns.push([new RegExp(`^${k.split(/\{\d\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`, 's'), v]);
}
/** A ready-made file in the language of the app. */
export async function inOwnWords<T>(file: T): Promise<T> {
  const load = FILES[language]; if (!load) return file;
  const [{ eachWord }, { default: table }] = await Promise.all([import('./lang/content.ts'), load()]); return eachWord(file, (s) => table[s] ?? s);
}
export function chooseLanguage(l: Language | null) { try { if (l) localStorage.setItem('baobab-language', l); else localStorage.removeItem('baobab-language'); } catch { /* It follows the browser then. */ } location.reload(); }

/** A sentence of the server with names and numbers in it. Parts that begin with a small letter may be words of ours too. */
function pattern(text: string): string {
  let out = met.get(text); if (out !== undefined) return out; out = text;
  for (const [r, to] of patterns) { const m = r.exec(text); if (m) { out = to.replace(/\{(\d)\}/g, (_, n: string) => { const part = m[Number(n) + 1] ?? ''; return /^[a-z]/.test(part) || / is not empty$/.test(part) ? t(part) : part; }); break; } }
  if (met.size > 500) met.clear(); met.set(text, out); return out;
}
export const t = (text: string, values?: Record<string, string | number>): string => (words[text] ?? (values || !patterns.length ? text : pattern(text))).replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

export function when(date: string | Date): string {
  const d = new Date(date), minutes = (Date.now() - d.getTime()) / 60_000;
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (minutes < 1) return t('Just now');
  if (minutes < 60) return relative.format(-Math.round(minutes), 'minute');
  if (minutes < 60 * 12) return relative.format(-Math.round(minutes / 60), 'hour');
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(locale, minutes < 60 * 24 * 6 ? { weekday: 'short', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(d);
}
/** Bytes are "octets" in French: Ko, Mo and Go. */
export const size = (bytes: number) => { const b = language === 'fr' ? 'o' : 'B', n = (x: number) => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }).format(x); return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} K${b}` : bytes < 1024 ** 3 ? `${n(bytes / 1024 ** 2)} M${b}` : `${n(bytes / 1024 ** 3)} G${b}`; };
