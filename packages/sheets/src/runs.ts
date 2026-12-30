/**
 * Several styles in the text of one cell: a bold word, a red one, a small 2 above the line. They are part of the look of the cell, so they go with it
 * when it is copied, sorted or moved. They say which text they were made for, and count only while the cell holds that text.
 */
import type { Style } from './model.ts';

/** What a part of the text has that the cell has not. 0 takes something of the cell away. `up` is above (1) or below (-1) the line. */
export interface PartLook { b?: 0 | 1; i?: 0 | 1; u?: 0 | 1; s?: 0 | 1; color?: string; size?: number; font?: string; up?: 1 | -1; /** An address the words lead to. Only in presentations: in a sheet the whole cell is a link. */ link?: string }
/** `of` is a sign for the text. Each part has its first letter, the letter after its last, and its look. */
export interface Runs { of: string; at: [number, number, PartLook][] }
export const PART_KEYS = ['b', 'i', 'u', 's', 'color', 'size', 'font', 'up'] as const;
const MOST = 400, USUAL = { color: undefined, size: 11, font: 'Calibri' };

const signOf = (text: string) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return `${text.length}.${(h >>> 0).toString(36)}`; };
/** Presentations also name colours by their place in the theme. A sheet has none of those, so they do not get into one. */
const SLOT = /^([dl][kt][12]|a[1-6])$/;
function cleanLook(raw: unknown, slots = false): PartLook {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, out: PartLook = {};
  for (const k of ['b', 'i', 'u', 's'] as const) if (o[k] === 0 || o[k] === 1) out[k] = o[k];
  if (typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color)) out.color = o.color.toLowerCase(); else if (slots && typeof o.color === 'string' && SLOT.test(o.color)) out.color = o.color;
  if (typeof o.size === 'number' && o.size >= 4 && o.size <= 96) out.size = o.size;
  if (typeof o.font === 'string' && /^[\p{L}\p{N} _-]{1,60}$/u.test(o.font)) out.font = o.font;
  if (slots && typeof o.link === 'string' && o.link.length <= 2000 && /^(https?:\/\/|mailto:|tel:)/i.test(o.link)) out.link = o.link;
  if (o.up === 1 || o.up === -1) out.up = o.up; return out;
}
export function cleanRuns(raw: unknown, slots = false): Runs | undefined {
  const o = raw as Partial<Runs> | null; if (!o || typeof o !== 'object' || typeof o.of !== 'string' || !/^\d{1,5}\.[0-9a-z]{1,7}$/.test(o.of) || !Array.isArray(o.at)) return undefined;
  const at: Runs['at'] = []; let end = 0;
  for (const p of o.at.slice(0, MOST)) { if (!Array.isArray(p)) continue; const [a, b] = p, look = cleanLook(p[2], slots); if (Number.isInteger(a) && Number.isInteger(b) && a >= end && b > a && b <= 32_767 && Object.keys(look).length) { at.push([a, b, look]); end = b; } }
  return at.length ? { of: o.of, at } : undefined;
}

/** The look of every letter. */
const spread = (runs: Runs | undefined, text: string): PartLook[] => { const out = Array<PartLook>(text.length).fill({}); if (runs?.of === signOf(text)) for (const [a, b, l] of runs.at) out.fill(l, a, b); return out; };
function gather(text: string, looks: PartLook[], own: Style): Runs | undefined {
  const at: Runs['at'] = [], seen = new Map<PartLook, [string, PartLook]>(); let last = '';
  looks.forEach((l, i) => {
    let y = seen.get(l); if (!y) { const c = cleanLook(l, true); for (const k of ['b', 'i', 'u', 's'] as const) if (c[k] !== undefined && c[k] === (own[k] ?? 0)) delete c[k]; for (const k of ['color', 'size', 'font'] as const) if (c[k] !== undefined && c[k] === (own[k] ?? USUAL[k])) delete c[k]; seen.set(l, y = [JSON.stringify(c), c]); }
    if (y[0] === last && at.length && at.at(-1)![1] === i) at.at(-1)![1] = i + 1; else if (y[0] !== '{}') at.push([i, i + 1, y[1]]); last = y[0];
  });
  return cleanRuns({ of: signOf(text), at }, true);
}
/** The text cut into its parts, or nothing when it has one look. */
export function partsOfText(style: Pick<Style, 'runs'>, text: string): { text: string; look: PartLook }[] | null {
  const r = style.runs; if (!r || !text || r.of !== signOf(text)) return null;
  const out: { text: string; look: PartLook }[] = []; let at = 0; for (const [a, b, look] of r.at) { if (a > at) out.push({ text: text.slice(at, a), look: {} }); out.push({ text: text.slice(a, b), look }); at = b; } if (at < text.length) out.push({ text: text.slice(at), look: {} }); return out;
}
/** Gives some letters another look. A key that is undefined goes back: for bold and the like that means off. */
export function lookRuns(style: Style, text: string, from: number, to: number, part: { [K in keyof PartLook]?: PartLook[K] | undefined }): Runs | undefined {
  const looks = spread(style.runs, text), made = new Map<PartLook, PartLook>();
  for (let i = from; i < Math.min(to, text.length); i++) { const was = looks[i]!; let l = made.get(was); if (!l) { l = { ...was }; for (const [k, v] of Object.entries(part)) if (v === undefined && !'bius'.includes(k)) delete l[k as keyof PartLook]; else Object.assign(l, { [k]: v ?? 0 }); made.set(was, l); } looks[i] = l; }
  return gather(text, looks, style);
}
/** The parts of a text after somebody changed it. What is put in looks like the letter before it. */
export function movedRuns(style: Style, was: string, now: string): Runs | undefined {
  if (!style.runs || style.runs.of !== signOf(was)) return undefined; if (was === now) return style.runs;
  let a = 0, b = 0; const most = Math.min(was.length, now.length); while (a < most && was[a] === now[a]) a++; while (b < most - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
  const looks = spread(style.runs, was); return gather(now, [...looks.slice(0, a), ...Array<PartLook>(now.length - a - b).fill(looks[a ? a - 1 : 0] ?? {}), ...looks.slice(looks.length - b)], style);
}
/** What all of some letters have, together with what the cell has. */
export function lookAt(style: Style, text: string, from: number, to: number): Style & { up?: 1 | -1 } {
  const list = spread(style.runs, text).slice(from, Math.max(from + 1, to)), out: Record<string, unknown> = { ...style }; for (const k of PART_KEYS) { const first = list[0]?.[k], same = list.every((l) => l[k] === first); if (!same) delete out[k]; else if (first !== undefined) { if (first) out[k] = first; else delete out[k]; } } return out;
}
/** The whole cell gets a look: its parts lose what they had of it. */
export function without(runs: Runs | undefined, keys: string[]): Runs | undefined { return runs && keys.some((k) => (PART_KEYS as readonly string[]).includes(k)) ? cleanRuns({ of: runs.of, at: runs.at.map(([a, b, l]) => [a, b, Object.fromEntries(Object.entries(l).filter(([k]) => !keys.includes(k)))]) }, true) : runs; }
/** The parts of a text that a file says one after the other, each with its full look. */
export function runsFrom(parts: { text: string; look: PartLook | null }[], own: Style): Runs | undefined {
  const text = parts.map((p) => p.text).join(''); return gather(text, parts.flatMap(({ text: x, look }) => { const l = look && { b: 0, i: 0, u: 0, s: 0, ...(own.color ? { color: '#000000' } : {}), ...look } as PartLook; return Array<PartLook>(x.length).fill(l ?? {}); }), own);
}
/** The words of a shape: what all letters have is the look of the shape, the rest belongs to single parts. */
export function partsOfWords(parts: { text: string; look: PartLook | null }[], was: { b?: 1; i?: 1; color?: string; size?: number; font?: string }): { b?: 1 | undefined; i?: 1 | undefined; color?: string | undefined; size?: number | undefined; font?: string | undefined; runs: Runs | undefined } {
  const own = { b: was.b, i: was.i, color: was.color ?? WORDS.color, size: was.size ?? WORDS.size, font: was.font ?? WORDS.font }, full = parts.map(({ text, look }) => ({ text, look: look && { ...look, b: look.b ?? 0, i: look.i ?? 0, color: look.color ?? own.color, size: look.size ?? own.size, font: look.font ?? own.font } as PartLook })), said = full.filter((p) => p.look && p.text);
  if (said.length) for (const k of ['b', 'i', 'color', 'size', 'font'] as const) { const v = said[0]!.look![k]; if (said.every((p) => p.look![k] === v)) Object.assign(own, { [k]: v || undefined }); }
  const plain = <K extends 'color' | 'size' | 'font'>(k: K) => (own[k] === WORDS[k] ? undefined : own[k]);
  return { b: own.b, i: own.i, color: was.color === own.color ? was.color : plain('color'), size: plain('size'), font: plain('font'), runs: runsFrom(full, own) };
}
/** How words in a shape look when nobody said otherwise. */
export const WORDS = { color: '#1a202c', size: 11, font: 'Calibri' };
/** Texts put one after the other, with a sign between them. */
export function chained(list: { text: string; runs: Runs | undefined }[], between: string): Runs | undefined {
  let from = 0; const at: Runs['at'] = [], text = list.map((x) => x.text).join(between);
  for (const x of list) { if (x.runs?.of === signOf(x.text)) for (const [a, b, l] of x.runs.at) at.push([a + from, b + from, l]); from += x.text.length + between.length; } return cleanRuns({ of: signOf(text), at }, true);
}
