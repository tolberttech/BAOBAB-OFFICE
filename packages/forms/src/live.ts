/** The live, shared form. Questions are kept by id with a sorting key, so two people can add, move and change them at the same time. */
import * as Y from 'yjs';
import { cleanForm, cleanQuestion, MAX_QUESTIONS, newId, type FormContent, type Question } from './model.ts';

export const HERE = Symbol('changed here');
type Map = Y.Map<any>;
/** A sorting key between two others, with a random end so that two people do not make the same one. */
export function between(a: string | null, b: string | null): string { if (a !== null && b !== null && a >= b) b = null; let out = ''; for (let i = 0, open = b === null; ; i++) { const lo = a !== null && i < a.length ? a.charCodeAt(i) - 97 : 0, hi = open || b === null ? 26 : i < b.length ? b.charCodeAt(i) - 97 : 0, mid = (lo + hi) >> 1; if (mid > lo) return out + String.fromCharCode(97 + mid) + String.fromCharCode(98 + Math.floor(Math.random() * 25)); out += String.fromCharCode(97 + lo); if (hi > lo) open = true; } }
const settings = ['about', 'color', 'picture', 'quiz', 'thanks', 'reveal', 'progress'] as const;
export type Settings = Pick<FormContent, (typeof settings)[number]>;

export function fillForm(doc: Y.Doc, f: FormContent, origin: unknown = HERE) {
  doc.transact(() => { const meta = doc.getMap('meta'), form = doc.getMap('form'), all = doc.getMap('questions') as Map; meta.set('title', f.meta.title); for (const k of settings) if (f[k] !== undefined) form.set(k, f[k]); else form.delete(k); for (const k of [...all.keys()]) all.delete(k); let last: string | null = null; for (const q of f.questions) { last = between(last, null); all.set(q.id, map(q, last)); } }, origin);
}
function map(q: Question, k: string): Map { const m: Map = new Y.Map(); m.set('k', k); for (const [p, v] of Object.entries(q)) if (p !== 'id' && v !== undefined) m.set(p, v); return m; }
const order = (all: Map): [string, Map][] => [...all.entries()].filter((x): x is [string, Map] => x[1] instanceof Y.Map).sort(([a, x], [b, y]) => { const p = String(x.get('k')), q = String(y.get('k')); return p < q ? -1 : p > q ? 1 : a < b ? -1 : 1; });
export function readForm(doc: Y.Doc): FormContent { const form = doc.getMap('form').toJSON(); return cleanForm({ ...form, meta: { title: doc.getMap('meta').get('title') }, questions: order(doc.getMap('questions') as Map).slice(0, MAX_QUESTIONS).map(([id, m]) => ({ ...m.toJSON(), id })) }); }

/** A key for what comes after place `i` of the list. Two people can have made the same key at the same moment; those behind get new ones then, so that there is room. */
function spot(list: [string, Map][], i: number): string {
  const key = (n: number): string | null => list[n]?.[1].get('k') ?? null, a = key(i); let end = i + 1; while (a !== null && end < list.length && key(end) === a) end++;
  const b = key(end), k = between(a, b); let last = k; for (let n = i + 1; n < end; n++) { last = between(last, b); list[n]![1].set('k', last); } return k;
}

export class LiveForm {
  readonly doc: Y.Doc; readonly undo: Y.UndoManager; private now: FormContent | null = null; private listeners = new Set<() => void>(); private all: Map; private form: Y.Map<unknown>;
  constructor(doc: Y.Doc) { this.doc = doc; this.all = doc.getMap('questions') as Map; this.form = doc.getMap('form'); this.undo = new Y.UndoManager([this.all, this.form], { trackedOrigins: new Set([HERE]), captureTimeout: 700 }); this.all.observeDeep(this.changed); this.form.observe(this.changed); doc.getMap('meta').observe(this.changed); }
  private changed = () => { this.now = null; for (const f of this.listeners) f(); };
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  read = (): FormContent => (this.now ??= readForm(this.doc));
  destroy() { this.undo.destroy(); this.all.unobserveDeep(this.changed); this.form.unobserve(this.changed); this.doc.getMap('meta').unobserve(this.changed); }
  private run(f: () => void) { this.doc.transact(f, HERE); }
  set(part: Partial<Settings>) { this.run(() => { for (const [k, v] of Object.entries(part)) if (v === undefined) this.form.delete(k); else this.form.set(k, v); }); }
  /** Puts it after another one, or at the beginning. */
  add(q: Question, after: string | null | undefined = undefined): string { const list = order(this.all); if (list.length >= MAX_QUESTIONS) throw new Error(`A form can have ${MAX_QUESTIONS} questions.`); const i = after === undefined ? list.length - 1 : after === null ? -1 : list.findIndex(([id]) => id === after); this.undo.stopCapturing(); this.run(() => this.all.set(q.id, map(q, spot(list, i)))); this.undo.stopCapturing(); return q.id; }
  change(id: string, part: Partial<Question>) { const m = this.all.get(id); if (!(m instanceof Y.Map)) return; const next = cleanQuestion({ ...m.toJSON(), ...part, id }) as Record<string, unknown> | null; if (!next) return; this.run(() => { for (const k of [...m.keys()]) if (k !== 'k' && next[k] === undefined) m.delete(k); for (const [k, v] of Object.entries(next)) if (k !== 'id' && JSON.stringify(m.get(k)) !== JSON.stringify(v)) m.set(k, v); }); }
  remove(id: string) { this.undo.stopCapturing(); this.run(() => { this.all.delete(id); }); }
  copy(id: string): string | null { const q = this.read().questions.find((x) => x.id === id); if (!q) return null; const again = (c: Question['choices']) => c?.map((x) => ({ ...x, id: newId() })); return this.add({ ...structuredClone(q), id: newId(), ...(q.choices ? { choices: again(q.choices)! } : {}), ...(q.cols ? { cols: again(q.cols)! } : {}) }, id); }
  /** To a place in the list, counted without itself. */
  move(id: string, to: number) { const list = order(this.all).filter(([x]) => x !== id), m = this.all.get(id); if (!(m instanceof Y.Map)) return; this.undo.stopCapturing(); this.run(() => m.set('k', spot(list, to - 1))); }
}
