/** Answers: which questions somebody passes, what is wrong, how many marks, and what all of them say together. The browser and the server use the same rules. */
import { asks, END, ENDINGS, OTHER, SOME_FILES, type FormContent, type Question } from './model.ts';

/** choice: ids of the choices, and one's own words as "other:…". rank: ids in order. grid: ids of the columns by line. file: one "id:bytes:name" for each. rating and nps: a number. text and date: as written. */
export type Value = string | number | string[] | Record<string, string[]>;
export type Data = Record<string, Value>;
export const own = (v: unknown) => (typeof v === 'string' && v.startsWith(`${OTHER}:`) ? v.slice(OTHER.length + 1) : null);
/** A file that was sent with an answer. */
export interface SentFile { id: string; size: number; name: string }
export const fileIn = (s: unknown): SentFile | null => { const m = typeof s === 'string' ? /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}):(\d{1,9}):([^\0/\\]{1,200})$/.exec(s) : null; return m && { id: m[1]!, size: Number(m[2]), name: m[3]! }; };
export const asFile = (f: SentFile) => `${f.id}:${f.size}:${f.name}`;
export const filesIn = (v: Value | undefined): SentFile[] => (Array.isArray(v) ? v.flatMap((x) => fileIn(x) ?? []) : []);
export const mostFiles = (q: Question) => (q.many ? q.most ?? SOME_FILES : 1);
export const fitsKind = (q: Question, name: string) => !q.takes || ENDINGS[q.takes].includes(/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '');
export const empty = (v: Value | undefined): boolean => v === undefined || v === null || v === '' || (Array.isArray(v) ? !v.length || v.every((x) => own(x) === '') : typeof v === 'object' && !Object.values(v).some((x) => x?.length));

/** The questions on the way through the form with these answers, in pages. One can only be sent forwards, so there is always an end. */
export function pages(f: FormContent, data: Data): Question[][] {
  const out: Question[][] = [[]], at = new Map(f.questions.map((q, i) => [q.id, i])), go = (id: string | undefined, i: number): number | null => { if (!id) return null; if (id === END) return f.questions.length; const n = at.get(id); return n !== undefined && n > i ? n : null; };
  let part: Question | null = null; for (let i = 0; i < f.questions.length;) {
    const q = f.questions[i]!; if (q.type === 'section') { const to = part && go(part.next, at.get(part.id)!); if (to !== null && to > i) { part = null; i = to; continue; } part = q; if (out.at(-1)!.length) out.push([]); out.at(-1)!.push(q); i++; continue; }
    out.at(-1)!.push(q); let to = go(q.next, i); if (q.type === 'choice' && !q.many && Array.isArray(data[q.id])) { const c = q.choices!.find((x) => x.id === (data[q.id] as string[])[0]); to = go(c?.next, i) ?? to; } i = to ?? i + 1;
  } return out.filter((p) => p.length);
}
/** Whether answers can change what comes next: then questions after it appear only when it is clear. */
export const branches = (f: FormContent) => f.questions.some((q) => q.next || q.choices?.some((c) => c.next));

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, day = (s: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (!m) return false; const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)); return d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!; }, time = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
/** What is wrong with one answer, in words, or nothing. */
export function problem(q: Question, v: Value | undefined): string | null {
  if (empty(v)) return q.required ? 'This question needs an answer.' : null; const ids = new Set((q.choices ?? []).map((c) => c.id)), bad = 'This answer does not fit the question.';
  if (q.type === 'text') { if (typeof v !== 'string') return bad; if (v.length > 10_000) return 'This answer is too long.'; if (q.check === 'number') { const n = number(v); if (n === null) return 'Write a number.'; if (q.min !== undefined && n < q.min) return `The smallest number is ${q.min}.`; if (q.max !== undefined && n > q.max) return `The largest number is ${q.max}.`; return null; } if (q.check === 'email' && !MAIL.test(v.trim())) return 'Write a complete email address.'; if (q.check === 'phone' && !(/^[+()\d\s./-]+$/.test(v) && v.replace(/\D/g, '').length >= 6)) return 'Write a telephone number.'; if (q.check === 'link' && !/^https?:\/\/\S+\.\S+$/i.test(v.trim())) return 'Write an address that begins with https://.'; if (q.min !== undefined && v.trim().length < q.min) return `Write at least ${q.min} letters.`; if (q.max !== undefined && v.trim().length > q.max) return `Write at most ${q.max} letters.`; return null; }
  if (q.type === 'choice') { if (!Array.isArray(v) || new Set(v).size !== v.length || !v.every((x) => typeof x === 'string' && (ids.has(x) || (q.other && !!own(x) && x.length < 1010))) || (!q.many && v.length > 1) || v.filter((x) => own(x) !== null).length > 1) return bad; if (q.many && q.least && v.length < q.least) return `Choose at least ${q.least}.`; if (q.many && q.most && v.length > q.most) return `Choose at most ${q.most}.`; return null; }
  if (q.type === 'file') { const l = filesIn(v); if (!Array.isArray(v) || l.length !== v.length || new Set(l.map((x) => x.id)).size !== l.length) return bad; const most = mostFiles(q); return l.length > most ? (most === 1 ? 'Only one file can be sent here.' : `Choose at most ${most}.`) : l.every((x) => fitsKind(q, x.name)) ? null : 'This kind of file is not asked for here.'; }
  if (q.type === 'rank') return Array.isArray(v) && v.length === ids.size && new Set(v).size === v.length && v.every((x) => ids.has(x)) ? null : bad;
  if (q.type === 'grid') { const cols = new Set(q.cols!.map((c) => c.id)); if (typeof v !== 'object' || Array.isArray(v) || !Object.entries(v).every(([l, a]) => ids.has(l) && Array.isArray(a) && new Set(a).size === a.length && (q.many || a.length < 2) && a.every((x) => cols.has(x)))) return bad; return q.required && [...ids].some((l) => !v[l]?.length) ? 'Answer every line.' : null; }
  if (q.type === 'rating' || q.type === 'nps') return typeof v === 'number' && Number.isInteger(v) && v >= (q.type === 'nps' ? 0 : 1) && v <= (q.type === 'nps' ? 10 : q.steps!) ? null : bad;
  if (q.type === 'date') { if (typeof v !== 'string') return bad; const [d, h] = q.what === 'both' ? v.split('T') : q.what === 'time' ? [null, v] : [v, null]; return (d === null || day(d ?? '')) && (h === null || time(h ?? '')) ? null : 'Write a complete date or time.'; } return bad;
}
/** "1,250.5" and "1250,5" are the same number. */
export function number(s: string): number | null { let x = s.trim().replace(/[\s\u00a0']/g, ''); if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(x)) x = x.replaceAll(',', ''); else if (/^[+-]?\d*,\d+$/.test(x)) x = x.replace(',', '.'); return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(x) ? Number(x) : null; }
/** Keeps only answers to questions that were on the way, and says what is wrong with them. */
export function check(f: FormContent, data: unknown): { data: Data; problems: Record<string, string> } {
  const d = data && typeof data === 'object' && !Array.isArray(data) ? data as Data : {}, out: Data = {}, problems: Record<string, string> = {}; for (const q of pages(f, d).flat()) { if (!asks(q)) continue; const v = Object.hasOwn(d, q.id) ? d[q.id] : undefined, why = problem(q, v); if (why) problems[q.id] = why; else if (!empty(v)) out[q.id] = typeof v === 'string' ? v.trim().replaceAll('\0', '') : v!; } return { data: out, problems };
}

export interface Marks { points: number; of: number; each: Record<string, { points: number; of: number; /** A person has to look at it. */ open?: boolean }> }
const plain = (s: string) => s.trim().toLowerCase().normalize('NFC').replace(/\s+/g, ' ');
export const rightOf = (q: Question): boolean => q.type === 'choice' ? !!q.choices?.some((c) => c.right) : q.type === 'text' && !!q.accept?.length;
/** Marks of a quiz. `given` are marks a person gave by hand. */
export function marks(f: FormContent, data: Data, given: Record<string, number> = {}): Marks {
  const each: Marks['each'] = {}; for (const q of pages(f, data).flat()) {
    const of = q.points ?? 0; if (!asks(q) || !of) continue; const v = data[q.id]; if (Object.hasOwn(given, q.id)) { each[q.id] = { points: Math.max(0, Math.min(of, given[q.id]!)), of }; continue; } if (!rightOf(q)) { each[q.id] = empty(v) ? { points: 0, of } : { points: 0, of, open: true }; continue; }
    const ok = q.type === 'choice' ? (() => { const right = q.choices!.filter((c) => c.right).map((c) => c.id), a = (v as string[] | undefined) ?? []; return q.many ? right.length === a.length && right.every((x) => a.includes(x)) : a.length === 1 && right.includes(a[0]!); })() : typeof v === 'string' && q.accept!.some((x) => { const n = q.check === 'number' ? number(x) : null; return n !== null ? n === number(v) : plain(x) === plain(v); }); each[q.id] = { points: ok ? of : 0, of };
  } const all = Object.values(each); return { points: all.reduce((s, x) => s + x.points, 0), of: all.reduce((s, x) => s + x.of, 0), each };
}

/** One answer in words, for lists and tables. */
export function words(q: Question, v: Value | undefined): string {
  if (empty(v)) return ''; if (q.type === 'file') return filesIn(v).map((f) => f.name).join('; '); const name = (id: string, list = q.choices) => own(id) ?? list?.find((c) => c.id === id)?.text ?? '?';
  if (Array.isArray(v)) return q.type === 'rank' ? v.map((x, i) => `${i + 1}. ${name(x)}`).join('; ') : v.map((x) => name(x)).join('; '); if (typeof v === 'object') return (q.choices ?? []).filter((c) => v[c.id]?.length).map((c) => `${c.text}: ${v[c.id]!.map((x) => name(x, q.cols)).join(', ')}`).join('; '); return typeof v === 'string' && q.what === 'both' ? v.replace('T', ' ') : String(v);
}
export interface Bar { id: string; text: string; n: number; right?: boolean }
export interface Summary { q: Question; answered: number; bars?: Bar[]; /** Mean of ratings, numbers and places. */ mean?: number; low?: number; high?: number; middle?: number; /** Promoters less critics, from -100 to 100. */ nps?: number; lines?: { text: string; bars: Bar[] }[]; texts?: { id: string; text: string }[]; /** In a quiz: how many had it right. */ right?: number }
export function summary(q: Question, all: { id: string; data: Data }[]): Summary {
  const got = all.filter((a) => !empty(a.data[q.id])), s: Summary = { q, answered: got.length }, mean = (l: number[]) => (l.length ? l.reduce((x, y) => x + y, 0) / l.length : undefined), of = (list: { id: string; text: string; right?: boolean }[], pick: (a: Data) => string[]): Bar[] => list.map((c) => ({ id: c.id, text: c.text, ...(c.right ? { right: true } : {}), n: got.filter((a) => pick(a.data).includes(c.id)).length }));
  if (q.type === 'choice') { s.bars = of(q.choices ?? [], (d) => d[q.id] as string[]); const mine = got.flatMap((a) => (a.data[q.id] as string[]).flatMap((x) => { const t = own(x); return t ? [{ id: a.id, text: t }] : []; })); if (mine.length || q.other) { s.bars.push({ id: OTHER, text: 'Other', n: mine.length }); s.texts = mine; } }
  else if (q.type === 'rating' || q.type === 'nps') { const n = got.map((a) => a.data[q.id] as number), from = q.type === 'nps' ? 0 : 1, to = q.type === 'nps' ? 10 : q.steps ?? 5; s.bars = Array.from({ length: to - from + 1 }, (_, i) => ({ id: String(from + i), text: String(from + i), n: n.filter((x) => x === from + i).length })); s.mean = mean(n); if (q.type === 'nps' && n.length) s.nps = Math.round((100 * (n.filter((x) => x >= 9).length - n.filter((x) => x <= 6).length)) / n.length); }
  else if (q.type === 'rank') s.bars = (q.choices ?? []).map((c) => ({ id: c.id, text: c.text, n: mean(got.map((a) => (a.data[q.id] as string[]).indexOf(c.id) + 1).filter((x) => x > 0)) ?? 0 })).sort((a, b) => (a.n || 1e9) - (b.n || 1e9));
  else if (q.type === 'grid') s.lines = (q.choices ?? []).map((l) => ({ text: l.text, bars: of(q.cols ?? [], (d) => (d[q.id] as Record<string, string[]>)[l.id] ?? []) }));
  else { s.texts = got.map((a) => ({ id: a.id, text: words(q, a.data[q.id]) })); if (q.check === 'number') { const n = got.map((a) => number(a.data[q.id] as string)).filter((x): x is number => x !== null).sort((a, b) => a - b); s.mean = mean(n); if (n.length) { s.low = n[0]; s.high = n.at(-1); s.middle = n.length % 2 ? n[n.length >> 1] : (n[n.length / 2 - 1]! + n[n.length / 2]!) / 2; } } } return s;
}
const joined = (q: Question, o: Question | undefined): Question => { if (!o || o.type !== q.type) return q; const more = (a: Question['choices'], b: Question['choices']) => (a && b ? [...a, ...b.filter((c) => !a.some((x) => x.id === c.id))] : a); return { ...q, ...(q.choices ? { choices: more(q.choices, o.choices)! } : {}), ...(q.cols ? { cols: more(q.cols, o.cols)! } : {}) }; };
/** Remembers the questions that were just answered, so that the answers stay readable. */
export function remember(old: Question[], f: FormContent, data: Data): Question[] { const all = new Map(old.map((q) => [q.id, q])); for (const q of f.questions) if (Object.hasOwn(data, q.id)) all.set(q.id, joined(q, all.get(q.id))); return [...all.values()]; }
/** The questions of now and those that were answered before they were deleted or lost a choice. */
export function withOld(f: FormContent, old: Question[]): { q: Question; gone: boolean }[] {
  const was = new Map(old.map((q) => [q.id, q])), all = f.questions.filter(asks).map((q) => { const o = was.get(q.id); was.delete(q.id); return { q: joined(q, o), gone: false }; }); return [...all, ...[...was.values()].map((q) => ({ q, gone: true }))];
}
