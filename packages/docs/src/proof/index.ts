/**
 * Help with grammar and style, by rules that are written down here. Nothing is guessed and nothing leaves the device, so it also works without a
 * connection. A rule is only taken in when it is nearly always right: a helper that is often wrong is soon ignored. In languages without rules of
 * their own only spaces and signs are looked at; saying a word twice, for one, is good Yoruba and good Swahili.
 */
import { EN, enMore } from './en.ts';
import { FR, frMore } from './fr.ts';

export type Lang = 'en' | 'fr' | 'other';
export const RULES = ['double', 'article', 'sound', 'spelling', 'verb', 'plural', 'phrase', 'capital', 'elision', 'space', 'sign', 'bracket', 'long', 'wordy', 'passive', 'begin', 'formal'] as const;
export type Rule = (typeof RULES)[number];
/** What is wrong, what could be clearer, and what a formal letter avoids. */
export type Kind = 'wrong' | 'clear' | 'formal';
export const kindOf = (r: Rule): Kind => (r === 'formal' ? 'formal' : r === 'long' || r === 'wordy' || r === 'passive' || r === 'begin' ? 'clear' : 'wrong');
/** One finding, by its place in the text of a paragraph. `better` can be empty when a person has to decide, and '' in it means: leave it out. */
export interface Hint { from: number; to: number; rule: Rule; better: string[] }
/** A pattern between the borders of words, and what stands better in its place: `$1` as in a replacement, or a function that may say no. */
export type Entry = [rule: Rule, pattern: string, better: string | string[] | ((m: RegExpExecArray, text: string) => string | string[] | null)];

const START = String.raw`(?<![\p{L}\p{M}\d'\-@/_.])`, END = String.raw`(?:(?<=\s)|(?![\p{L}\p{M}\d_@/]|['\-][\p{L}]))`;
const compile = (all: Entry[]) => all.map(([rule, p, better]) => ({ rule, better, re: new RegExp(`${START}(?:${p})${END}`, 'giu') }));
/** Put before what stands better, it keeps a small letter where a capital was wrong. */
export const SMALL = '\u0000';
type Table = ReturnType<typeof compile>;
let en: Table | null = null, fr: Table | null = null;
const upper = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
/** Addresses, mail addresses, names of files and tags are no sentences. */
const NOT = /(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+|[#@][\p{L}\d_]+|\b[\w-]+\.(?:com|org|net|gov|edu|io|co|africa|gh|ng|ke|za|ci|sn|docx?|xlsx?|pptx?|pdf|txt|csv|html?|js|ts|py)\b(?:\/\S*)?|\{[^}\s]*\}/giu;
const SHORT = /(?:^|[\s(])(?:mr|mrs|ms|dr|prof|st|sr|jr|no|vs|etc|e\.g|i\.e|approx|dept|est|fig|inc|ltd|co|vol|pp?|art|cf|ex|env|tél|tel|m|mm|mme|mlle|av|bd|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|\p{L})\.$/iu;

const COMMON: Record<'en' | 'fr', Set<string>> = {
  en: new Set('the of and to in is that it was for on are with as his they at be this have from or had by but what were we when your can said there each which she do how their will other about many then them these some would him into has more her two like see could no than been who its now did get made may my our you he not all if so an me'.split(' ')),
  fr: new Set('le de et à les des est un une du en que qui dans pour il elle ne pas ce se sur avec plus par je nous vous ils elles son sa ses mais ou où cette ces la au aux été être sont ont leur leurs comme tout très sans si même aussi deux notre votre mon ma mes c\'est d\'un d\'une qu\'il l\'on n\'est j\'ai'.split(' ')) };
/** The language of a piece of text, by its small words. Null when it is too short to tell. */
export function languageOf(text: string): Lang | null {
  const words = text.toLowerCase().replaceAll('’', "'").match(/[\p{L}\p{M}'-]+/gu) ?? []; if (words.length < 2) return null; let e = 0, f = 0; for (const w of words) { if (COMMON.en.has(w)) e++; if (COMMON.fr.has(w) || /^[dljnmts]'\p{L}|^qu'/u.test(w)) f++; }
  /* A few words must be surer than many. */ const n = words.length, part = n < 5 ? 0.5 : 0.2; if (e > f && e / n >= part) return 'en'; if (f > e && f / n >= part) return 'fr'; return words.length < 12 || e === f && e ? null : 'other';
}

/** Sentences with their places. “Dr. Mensah” is not the end of one. */
export function sentences(text: string): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = []; let from = 0;
  for (const m of text.matchAll(/[.!?…]+["'”’»)\]]*(?=\s|$)|\n/gu)) { const to = m.index + m[0].length; if ((m[0] === '.' && SHORT.test(text.slice(Math.max(0, m.index - 12), to))) || (m[0] !== '\n' && /^\s+\p{Ll}/u.test(text.slice(to, to + 9)))) continue; out.push({ from, to }); from = to; }
  if (from < text.length) out.push({ from, to: text.length });
  return out.map((s) => { while (s.from < s.to && /\s/.test(text[s.from]!)) s.from++; while (s.to > s.from && /\s/.test(text[s.to - 1]!)) s.to--; return s; }).filter((s) => s.to > s.from);
}
export const wordsOf = (s: string) => s.match(/[\p{L}\p{M}\d]+(?:['’.,-][\p{L}\p{M}\d]+)*/gu) ?? [];

/** Everything to say about one paragraph. `\ufffc` stands for pictures, formulas, code and the like. */
export function proof(raw: string, lang: Lang): Hint[] {
  // A curly apostrophe is as good as a straight one. Both are one letter long, so the places stay true.
  const text = raw.replaceAll('’', "'"), hints: Hint[] = [], curly = raw.includes('’') || !raw.includes("'"), taken = [...text.matchAll(NOT)].map((m) => [m.index, m.index + m[0].length] as const), free = (a: number, b: number) => !taken.some(([x, y]) => a < y && b > x);
  const add = (rule: Rule, from: number, to: number, better: string[]) => { if (to > from && free(from, to)) hints.push({ from, to, rule, better: better.map((b) => (curly ? b.replaceAll("'", '’') : b)) }); };
  const table = lang === 'en' ? (en ??= compile(EN)) : lang === 'fr' ? (fr ??= compile(FR)) : [];
  for (const { rule, re, better } of table) for (const m of text.matchAll(re)) {
    const said = typeof better === 'function' ? better(m, text) : better; if (said === null) continue; const big = /^\p{Lu}/u.test(m[0]), all = m[0].length > 3 && m[0] === m[0].toLocaleUpperCase();
    const list = (typeof said === 'string' ? [said] : said).map((s) => s.replace(/\$(\d)/g, (_, n: string) => m[Number(n)] ?? '').replace(/ {2,}/g, ' ').replace(/^ | $/g, (x, at: number) => (at && / $/.test(m[0]) ? x : ''))).map((s) => (s[0] === SMALL ? s.slice(1) : all ? s.toLocaleUpperCase() : big ? upper(s) : s)).filter((s) => s !== m[0]); if (list.length || !(typeof said === 'string' ? [said] : said).length) add(rule, m.index, m.index + m[0].length, list);
  }
  if (lang !== 'other') {
    const twice = lang === 'en' ? /^(?:had|that|very|really|no|so|ha|bye|knock|now|there|well|far|many|never|again|yes|hear|long|much|more|quick|quickly|slowly|blah|pole|is|do)$/ : /^(?:nous|vous|très|non|oui|bien|si|ha|toc|peu|beaucoup|faire|loin|vite|encore|plus|jamais|doucement|petit)$/;
    for (const m of text.matchAll(/(?<![\p{L}\p{M}\d'-])(\p{L}[\p{L}\p{M}]*)(\s+)\1(?![\p{L}\p{M}\d'-])/giu)) if (!twice.test(m[1]!.toLowerCase()) && (COMMON[lang].has(m[1]!.toLowerCase()) || !(/^\p{Lu}/u.test(m[1]!) && m[0].endsWith(m[1]!))) && !m[2]!.includes('\n') && (m[1]!.length > 1 || /^[aàyI]$/i.test(m[1]!))) add('double', m.index, m.index + m[0].length, [m[1]!]);
    for (const h of (lang === 'en' ? enMore : frMore)(text)) add(h.rule, h.from, h.to, h.better);
    // Long sentences are hard to follow, and three that begin alike sound like a list.
    const all = sentences(text), most = lang === 'en' ? 35 : 40; let same = 0, before = ''; for (const s of all) {
      const words = wordsOf(text.slice(s.from, s.to)); if (words.length > most && !/[:;]/.test(text.slice(s.from, s.to - 1))) add('long', s.from, s.to, []);
      const first = (words[0] ?? '').toLowerCase(); if (words.length > 2 && first === before && !/^(?:the|a|an|le|la|les|un|une|des)$/.test(first)) { if (++same === 2) add('begin', s.from, s.from + words[0]!.length, []); } else { same = 0; before = words.length > 2 ? first : ''; }
    }
  }
  signs(text, lang, add); return tidy(hints);
}

function signs(text: string, lang: Lang, add: (rule: Rule, from: number, to: number, better: string[]) => void) {
  for (const m of text.matchAll(/(?<=[\p{L}\d,;)])( {2,})(?=[\p{L}\d(])/gu)) add('space', m.index, m.index + m[0].length, [' ']);
  // Before a comma or full stop no language here has a space. English and most others have none before the other signs either; French does.
  for (const m of text.matchAll(lang === 'fr' ? /(?<=[\p{L}\d)])[ \u00a0]+([,.])(?=\s|$)/gu : /(?<=[\p{L}\d)])[ \u00a0]+([,.;!?]|:(?=\s))(?=\s|$)/gu)) if (lang !== 'other' || /[,.]/.test(m[1]!)) add('space', m.index, m.index + m[0].length, [m[1]!]);
  for (const m of text.matchAll(/(?<=\p{L}{2}|\d\))([,;])(?=\p{L}{2})/gu)) add('space', m.index, m.index + 1, [`${m[1]} `]);
  for (const m of text.matchAll(/(?<=\p{Ll}{3})([.!?])(?=\p{Lu}\p{Ll}+[\s,])/gu)) add('space', m.index, m.index + 1, [`${m[1]} `]);
  if (lang === 'fr') for (const m of text.matchAll(/(?<=[\p{L}\d)»%])([;!?]+|:(?=\s))(?=\s|$)/gu)) { const nb = m[1] === ':' ? '\u00a0' : '\u202f'; add('space', m.index, m.index + m[0].length, [`${nb}${m[0]}`]); }
  for (const m of text.matchAll(/([,;:])[ \u00a0]*\1+/g)) add('sign', m.index, m.index + m[0].length, [m[1]!]); for (const m of text.matchAll(/(?<=\p{L})\.\.(?!\.)|(?<=\p{L}),\.|(?<=\p{L}{2})\.,/gu)) if (!(m[0] === '.,' && SHORT.test(text.slice(Math.max(0, m.index - 12), m.index + 1)))) add('sign', m.index, m.index + 2, m[0] === '..' ? ['.', '…'] : [m[0].includes(',') && m[0][0] === '.' ? ',' : '.']);
  // Brackets that open and never close, or the other way round. “a)” and smileys are neither.
  const quoted = [...text.matchAll(/["“'‘«]\s?[()[\]]+\s?["”'’»]/g)].map((m) => [m.index, m.index + m[0].length - 1] as const);
  for (const [open, close] of ['()', '[]', '«»'] as unknown as [string, string][]) { const waits: number[] = []; for (let i = 0; i < text.length; i++) { const c = text[i]!; if (quoted.some(([a, b]) => i > a && i < b)) continue; if (c === open) waits.push(i); else if (c === close && !waits.length) { if (!/(?:^|[\s(])(?:\p{L}{1,4}|\d{1,3})$/u.test(text.slice(Math.max(0, i - 5), i)) && !/[:;=8][-o']?$/.test(text.slice(Math.max(0, i - 2), i))) add('bracket', i, i + 1, ['']); } else if (c === close) waits.pop(); } for (const i of waits) if (!/[:;=8][-o']?$/.test(text.slice(Math.max(0, i - 2), i))) add('bracket', i, i + 1, []); }
}
/** In reading order. Where two lie over each other, the first and longer one stays; a remark on a whole sentence disturbs none in it. */
function tidy(all: Hint[]): Hint[] {
  const wide = (h: Hint) => h.rule === 'long' || h.rule === 'begin', rank = (h: Hint) => ['wrong', 'clear', 'formal'].indexOf(kindOf(h.rule)), out: Hint[] = [];
  for (const h of all.toSorted((a, b) => rank(a) - rank(b) || (b.to - b.from) - (a.to - a.from))) if (wide(h) || !out.some((o) => !wide(o) && h.from < o.to && h.to > o.from)) out.push(h); return out.sort((a, b) => a.from - b.from || b.to - a.to);
}

// ---- How easy it is to read ---------------------------------------------------------------------------------------------------------

export interface Ease { words: number; sentences: number; /** Words in a sentence, on average. */ length: number; /** 0 to 100, higher is easier: Flesch for English, Kandel and Moles for French. Null for other languages and short texts. */ score: number | null }
const syllables = (w: string, lang: Lang) => { const s = w.toLowerCase(); if (lang === 'en') { const t = s.replace(/(?:[^laeiouy]es|[^laeiouytd]ed|[^laeiouy]e)$/, '').replace(/^y/, ''); return Math.max(1, t.match(/[aeiouy]{1,2}/g)?.length ?? 1); } return Math.max(1, s.replace(/(?<=\p{L}{2}[^aeiouyéèêàâîôûù])(?:es|e|ent)$/u, '').match(/[aeiouyéèêëàâîïôûùüœæ]+/g)?.length ?? 1); };
export function ease(paragraphs: { text: string; lang: Lang }[]): Ease {
  let words = 0, count = 0, sounds = 0, told = 0, french = 0; for (const p of paragraphs) { const w = wordsOf(p.text); if (!w.length) continue; words += w.length; count += sentences(p.text).length; if (p.lang !== 'other') { told += w.length; if (p.lang === 'fr') french += w.length; for (const x of w) sounds += syllables(x, p.lang); } }
  const length = count ? words / count : 0, per = told ? sounds / told : 0, fr = french * 2 > told; return { words, sentences: count, length, score: words < 100 || told < words * 0.8 ? null : Math.round(Math.min(100, Math.max(0, fr ? 207 - 1.015 * length - 73.6 * per : 206.835 - 1.015 * length - 84.6 * per))) };
}
