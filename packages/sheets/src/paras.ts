/** Lines of a text that are in a list, moved in or aligned by themselves: in the cells of a table of a presentation, and in the shapes of a sheet. */
export interface TextPara { list?: 'bullet' | 'number'; /** How far it is moved in, from 1 to 4. */ level?: number; align?: 'left' | 'center' | 'right' | 'justify' }
/** Each with the number of its line, from 0. */
export type Paras = [number, TextPara][];
/** How far a level goes in on a sheet, and how far the words of a list stand from their mark. */
export const PARA_IN = 24, PARA_HANG = 18;

export function cleanParas(v: unknown): Paras | undefined {
  const out = new Map<number, TextPara>(); if (!Array.isArray(v)) return undefined;
  for (const e of v.slice(0, 1000)) {
    if (!Array.isArray(e) || !Number.isInteger(e[0]) || e[0] < 0 || e[0] > 10_000) continue; const o = (e[1] && typeof e[1] === 'object' ? e[1] : {}) as Record<string, unknown>, x: TextPara = {}, level = typeof o.level === 'number' && Number.isFinite(o.level) ? Math.round(Math.min(4, Math.max(0, o.level))) : 0;
    if (o.list === 'bullet' || o.list === 'number') x.list = o.list; if (level) x.level = level; if (o.align === 'left' || o.align === 'center' || o.align === 'right' || o.align === 'justify') x.align = o.align; if (Object.keys(x).length) out.set(e[0], x);
  }
  return out.size ? [...out].sort((a, b) => a[0] - b[0]) : undefined;
}
/** The lines after the text was changed from outside, as by finding and replacing. Those at the top and at the end stay what they were. */
export function movedParas(paras: Paras | undefined, was: string, now: string): Paras | undefined {
  if (!paras) return undefined; const a = was.split('\n'), b = now.split('\n'); if (a.length === b.length) return paras;
  let top = 0, end = 0; const most = Math.min(a.length, b.length); while (top < most && a[top] === b[top]) top++; while (end < most - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return cleanParas(paras.flatMap(([n, x]) => (n < top || (n === top && top < b.length - end) ? [[n, x]] : n >= a.length - end ? [[n + b.length - a.length, x]] : [])));
}
/** Every line that says something gets a change; without words the first one. */
export const allParas = (paras: Paras | undefined, text: string, change: (p: TextPara) => TextPara): Paras | undefined => { const now = new Map(paras); return cleanParas(text.split('\n').map((x, n) => [n, x || !text ? change(now.get(n) ?? {}) : now.get(n) ?? {}])); };
/** Another alignment for the whole text: no line keeps one of its own. */
export const alignedParas = (paras: Paras | undefined) => cleanParas(paras?.map(([n, { align: _, ...x }]) => [n, x]));
/** The mark before each line, as the screen draws it: a line without words has none and takes no number, and every step has numbers of its own. */
export function marksOf(paras: Paras | undefined, text: string): string[] {
  const own = new Map(paras), at = [0, 0, 0, 0, 0];
  return text.split('\n').map((x, n) => { const { list, level = 0 } = own.get(n) ?? {}; at.fill(0, level + 1); if (list !== 'number') at[level] = 0; else if (x) at[level]!++; return !x || !list ? '' : list === 'bullet' ? '•' : `${at[level]}.`; });
}
