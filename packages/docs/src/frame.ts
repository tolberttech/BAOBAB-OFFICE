/** Lines around a paragraph, a colour behind it, and the places its tabs jump to. All three are kept as short words that can be checked at a glance. */
import type { Node } from './index.ts';

export const LINES = ['solid', 'dashed', 'dotted', 'double'] as const;
export interface Frame { /** Which sides have a line: some of t, b, l, r. */ sides: string; style: (typeof LINES)[number]; /** In points. */ width: number; color: string }
/** How far the words keep from the line, in points: above and below, left and right. */
export const FRAME_GAP = { v: 3, h: 6 };
const HEX = /^#[0-9a-f]{6}$/i, FRAME = /^(t?b?l?r?) (solid|dashed|dotted|double) (\d+(?:\.\d+)?) (#[0-9a-f]{6})$/i;
export function frameOf(v: unknown): Frame | null { const m = typeof v === 'string' ? FRAME.exec(v) : null, width = Number(m?.[3]); return m && m[1] && width > 0 ? { sides: m[1], style: m[2] as Frame['style'], width: Math.min(6, Math.max(0.25, width)), color: m[4]!.toLowerCase() } : null; }
export const frameText = (f: Frame): string | null => cleanFrame(`${['t', 'b', 'l', 'r'].filter((s) => f.sides.includes(s)).join('')} ${f.style} ${f.width} ${f.color}`);
export function cleanFrame(v: unknown): string | null { const f = frameOf(v); return f && `${f.sides} ${f.style} ${f.width} ${f.color}`; }
export const cleanFill = (v: unknown): string | null => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null);

export const STOP_KINDS = { l: 'left', c: 'center', r: 'right', d: 'decimal' } as const;
/** What fills the way to the stop. */
export const LEADERS = { '.': 'dot', '-': 'hyphen', _: 'underscore' } as const;
export interface Stop { /** From the left edge of the text, in points. */ at: number; kind: keyof typeof STOP_KINDS; leader?: keyof typeof LEADERS | undefined }
/** Where tabs go when nothing else is said. */
export const TAB = 36;
export function stopsOf(v: unknown): Stop[] {
  const all = new Map<number, Stop>(); for (const s of typeof v === 'string' ? v.split(' ').slice(0, 40) : []) { const m = /^(\d+(?:\.\d+)?)([lcrd])([.\-_]?)$/.exec(s), at = Math.round(Number(m?.[1]) * 10) / 10; if (m && at > 0 && at <= 1600) all.set(at, { at, kind: m[2] as Stop['kind'], ...(m[3] ? { leader: m[3] as Stop['leader'] } : {}) }); }
  return [...all.values()].sort((a, b) => a.at - b.at).slice(0, 30);
}
export const stopsText = (l: Stop[]): string | null => { const s = stopsOf(l.map((x) => `${x.at}${x.kind}${x.leader ?? ''}`).join(' ')); return s.length ? s.map((x) => `${x.at}${x.kind}${x.leader ?? ''}`).join(' ') : null; };
export const cleanStops = (v: unknown): string | null => stopsText(stopsOf(v));

const WORDS = /^(paragraph|heading)$/, look = (n: Node | undefined) => (n && WORDS.test(n.type) && (frameOf(n.attrs?.frame) || cleanFill(n.attrs?.fill)) ? JSON.stringify([cleanFrame(n.attrs!.frame), cleanFill(n.attrs!.fill), Number(n.attrs!.indent) || 0, Number(n.attrs!.indentRight) || 0]) : null);
/** Paragraphs below each other with the same lines and colour stand in one box, as in Word. */
export const sameBox = (a: Node | undefined, b: Node | undefined): boolean => { const x = look(a); return x !== null && x === look(b); };
