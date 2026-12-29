/** The live, shared plan. Tasks and lists are kept by id with a sorting key; people, labels, steps and comments are entries of their own, so that several people can change one task at the same time. */
import * as Y from 'yjs';
import { cleanPlan, cleanTask, MAX_COMMENTS, MAX_LISTS, MAX_TASKS, newId, nextTime, today, type Color, type List, type Plan, type Step, type Task } from './model.ts';

export const HERE = Symbol('changed here');
type Map = Y.Map<any>; type Entry = [string, Map];
/** A sorting key between two others, with a random end so that two people do not make the same one. */
export function between(a: string | null, b: string | null): string { if (a !== null && b !== null && a >= b) b = null; let out = ''; for (let i = 0, open = b === null; ; i++) { const lo = a !== null && i < a.length ? a.charCodeAt(i) - 97 : 0, hi = open || b === null ? 26 : i < b.length ? b.charCodeAt(i) - 97 : 0, mid = (lo + hi) >> 1; if (mid > lo) return out + String.fromCharCode(97 + mid) + String.fromCharCode(98 + Math.floor(Math.random() * 25)); out += String.fromCharCode(97 + lo); if (hi > lo) open = true; } }
const order = (all: Entry[]) => all.sort(([a, x], [b, y]) => { const p = String(x.get('k')), q = String(y.get('k')); return p < q ? -1 : p > q ? 1 : a < b ? -1 : 1; });
const entries = (m: Map): Entry[] => [...m.entries()].filter((x): x is Entry => x[1] instanceof Y.Map);
/** A key for what comes after place `i`. Two people can have made the same key at the same moment; those behind get new ones then. */
function spot(list: Entry[], i: number): string {
  i = Math.min(i, list.length - 1);
  const key = (n: number): string | null => list[n]?.[1].get('k') ?? null, a = key(i); let end = i + 1; while (a !== null && end < list.length && key(end) === a) end++;
  const b = key(end), k = between(a, b); let last = k; for (let n = i + 1; n < end; n++) { last = between(last, b); list[n]![1].set('k', last); } return k;
}
const PLAIN = ['list', 'title', 'note', 'start', 'due', 'priority', 'state', 'doneOn', 'repeat'] as const;
/** A task as the entries of its map. */
function parts(t: Task): Record<string, unknown> {
  const m: Record<string, unknown> = {}; for (const k of PLAIN) if (t[k] !== undefined) m[k] = t[k]; for (const p of t.people) m[`p:${p.id}`] = p.name; for (const l of t.labels) m[`l:${l}`] = true; for (const f of t.files) m[`f:${f.id}`] = f.title;
  let last: string | null = null; for (const s of t.steps) { last = between(last, null); m[`s:${s.id}`] = { k: last, text: s.text, done: s.done }; } for (const { id, ...c } of t.comments) m[`c:${id}`] = c; return m;
}
function task(id: string, m: Map): Task | null {
  const o: Record<string, unknown> = { id }, people: unknown[] = [], labels: string[] = [], steps: { k: string; id: string }[] = [], comments: unknown[] = [], files: unknown[] = [];
  for (const [k, v] of m.entries()) { const what = k.slice(0, 2), key = k.slice(2); if (what === 'p:') people.push({ id: key, name: v }); else if (what === 'l:') labels.push(key); else if (what === 'f:') files.push({ id: key, title: v }); else if (what === 's:') steps.push({ ...v, k: String(v?.k), id: key }); else if (what === 'c:') comments.push({ ...v, id: key }); else o[k] = v; }
  people.sort((a: any, b: any) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1)); steps.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.id < b.id ? -1 : 1)); return cleanTask({ ...o, people, labels, steps, comments, files });
}
const map = (o: Record<string, unknown>, k: string): Map => { const m: Map = new Y.Map(); m.set('k', k); for (const [p, v] of Object.entries(o)) m.set(p, v); return m; };

/** Makes the shared plan say what `p` says: for a new plan, and to go back to a version. */
export function fillPlan(doc: Y.Doc, p: Plan, origin: unknown = HERE) {
  doc.transact(() => {
    const plan = doc.getMap('plan'), lists = doc.getMap('lists') as Map, tasks = doc.getMap('tasks') as Map; doc.getMap('meta').set('title', p.meta.title); plan.set('about', p.about); plan.set('color', p.color); for (const k of [...plan.keys()]) if (k.startsWith('l:')) plan.delete(k); for (const [c, name] of Object.entries(p.labels)) plan.set(`l:${c}`, name);
    for (const all of [lists, tasks]) for (const k of [...all.keys()]) all.delete(k); let last: string | null = null; for (const l of p.lists) { last = between(last, null); lists.set(l.id, map({ name: l.name }, last)); } last = null; for (const t of p.tasks) { last = between(last, null); tasks.set(t.id, map(parts(t), last)); }
  }, origin);
}
export function readPlan(doc: Y.Doc): Plan {
  const { about, color, ...rest } = doc.getMap('plan').toJSON() as Record<string, unknown>, labels = Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith('l:')).map(([k, v]) => [k.slice(2), v]));
  return cleanPlan({ meta: { title: doc.getMap('meta').get('title') }, about, color, labels, lists: order(entries(doc.getMap('lists') as Map)).map(([id, m]) => ({ id, name: m.get('name') })), tasks: order(entries(doc.getMap('tasks') as Map)).slice(0, MAX_TASKS).map(([id, m]) => task(id, m)) });
}

export type Change = Partial<Pick<Task, 'title' | 'note' | 'priority' | 'state'>> & { start?: string | null; due?: string | null; repeat?: Task['repeat'] | null };
export class LivePlan {
  readonly doc: Y.Doc; readonly undo: Y.UndoManager; private now: Plan | null = null; private listeners = new Set<() => void>(); private lists: Map; private tasks: Map; private plan: Y.Map<unknown>;
  constructor(doc: Y.Doc) { this.doc = doc; this.lists = doc.getMap('lists') as Map; this.tasks = doc.getMap('tasks') as Map; this.plan = doc.getMap('plan'); this.undo = new Y.UndoManager([this.lists, this.tasks, this.plan], { trackedOrigins: new Set([HERE]), captureTimeout: 700 }); this.lists.observeDeep(this.changed); this.tasks.observeDeep(this.changed); this.plan.observe(this.changed); doc.getMap('meta').observe(this.changed); }
  private changed = () => { this.now = null; for (const f of this.listeners) f(); };
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  read = (): Plan => (this.now ??= readPlan(this.doc));
  destroy() { this.undo.destroy(); this.lists.unobserveDeep(this.changed); this.tasks.unobserveDeep(this.changed); this.plan.unobserve(this.changed); this.doc.getMap('meta').unobserve(this.changed); }
  /** One step of undo of its own, unless it is typing. */
  private run(f: () => void, typing = false) { if (!typing) this.undo.stopCapturing(); this.doc.transact(f, HERE); if (!typing) this.undo.stopCapturing(); }
  private at(id: string): Map | null { const m = this.tasks.get(id); return m instanceof Y.Map ? m : null; }
  /** The tasks of a list in their order. Those of a list that is gone stand in the first one, as `cleanPlan` shows them. */
  private of(list: string): Entry[] { const known = new Set(this.read().lists.map((l) => l.id)), first = this.read().lists[0]!.id; return order(entries(this.tasks).filter(([, m]) => { const l = m.get('list'); return (known.has(l) ? l : first) === list; })); }

  set(part: Partial<Pick<Plan, 'about' | 'color'>>) { this.run(() => { for (const [k, v] of Object.entries(part)) this.plan.set(k, v); }, true); }
  nameLabel(c: Color, name: string) { this.run(() => { if (name.trim()) this.plan.set(`l:${c}`, name.slice(0, 60)); else this.plan.delete(`l:${c}`); }, true); }

  addList(name: string): string { const list = order(entries(this.lists)); if (list.length >= MAX_LISTS) throw new Error(`A plan can have ${MAX_LISTS} lists.`); const id = newId(); this.run(() => { if (!list.length) this.lists.set(this.read().lists[0]!.id, map({ name: '' }, spot([], -1))); this.lists.set(id, map({ name }, spot(order(entries(this.lists)), Infinity))); }); return id; }
  nameList(id: string, name: string) { this.run(() => { const m = this.lists.get(id); if (m instanceof Y.Map) m.set('name', name.slice(0, 100)); else this.lists.set(id, map({ name: name.slice(0, 100) }, spot(order(entries(this.lists)), Infinity))); }); }
  moveList(id: string, to: number) { const m = this.lists.get(id); if (!(m instanceof Y.Map)) return; this.run(() => m.set('k', spot(order(entries(this.lists).filter(([x]) => x !== id)), to - 1))); }
  /** The list and everything in it. The last list stays. */
  removeList(id: string) { if (this.read().lists.length < 2) return; const gone = this.of(id); this.run(() => { for (const [t] of gone) this.tasks.delete(t); this.lists.delete(id); }); }

  add(t: Partial<Omit<Task, 'id'>> & { list: string }, top = false): string { return this.addMany([t], top)[0]!; }
  addMany(all: (Partial<Omit<Task, 'id'>> & { list: string })[], top = false): string[] {
    if (this.tasks.size + all.length > MAX_TASKS) throw new Error(`A plan can have ${MAX_TASKS} tasks.`); const ids: string[] = [];
    this.run(() => { for (const t of all) { const id = newId(), fine = cleanTask({ ...t, id })!; this.tasks.set(id, map(parts(fine), spot(order(entries(this.tasks)), top ? -1 : Infinity))); ids.push(id); } }); return ids;
  }
  change(id: string, part: Change, typing = false) {
    const m = this.at(id), was = m && task(id, m); if (!m || !was) return; const next = { ...was, ...part } as Record<string, unknown>; for (const k of ['start', 'due', 'repeat']) if (next[k] === null) delete next[k];
    if (part.start && was.due && part.start > was.due && !('due' in part)) next.due = part.start; if (part.due && was.start && was.start > part.due && !('start' in part)) next.start = part.due;
    const ends = part.state === 'done' && was.state !== 'done', back = part.state !== undefined && part.state !== 'done' && was.state === 'done'; if (ends) next.doneOn = today(); if (back) delete next.doneOn; const fine = cleanTask(next); if (!fine) return;
    this.run(() => { for (const k of PLAIN) { if (k === 'list') continue; if (fine[k] === undefined) { if (m.has(k)) m.delete(k); } else if (JSON.stringify(m.get(k)) !== JSON.stringify(fine[k])) m.set(k, fine[k]); }
      const again = ends && nextTime(fine); if (again && !this.tasks.has(again.id)) this.tasks.set(again.id, map(parts(again), spot(order(entries(this.tasks)), order(entries(this.tasks)).findIndex(([x]) => x === id)))); if (again) m.delete('repeat'); }, typing);
  }
  /** To a list, before another task or at its end. */
  move(id: string, list: string, before: string | null) {
    const m = this.at(id); if (!m || before === id) return; const all = order(entries(this.tasks).filter(([x]) => x !== id)), mine = this.of(list).filter(([x]) => x !== id), next = before ?? null, i = next ? all.findIndex(([x]) => x === next) - 1 : mine.length ? all.findIndex(([x]) => x === mine.at(-1)![0]) : all.length - 1;
    this.run(() => { m.set('list', list); m.set('k', spot(all, i)); });
  }
  remove(id: string) { this.run(() => this.tasks.delete(id)); }
  copy(id: string): string | null { const t = this.read().tasks.find((x) => x.id === id); if (!t) return null; const again = newId(); this.run(() => { const all = order(entries(this.tasks)); this.tasks.set(again, map(parts({ ...structuredClone(t), id: again, state: 'new', doneOn: undefined, comments: [], steps: t.steps.map((s) => ({ ...s, id: newId(), done: false })) }), spot(all, all.findIndex(([x]) => x === id)))); }); return again; }

  person(id: string, p: { id: string; name: string }, on: boolean) { const m = this.at(id); if (m) this.run(() => { if (on) m.set(`p:${p.id}`, p.name); else m.delete(`p:${p.id}`); }); }
  label(id: string, c: Color, on: boolean) { const m = this.at(id); if (m) this.run(() => { if (on) m.set(`l:${c}`, true); else m.delete(`l:${c}`); }); }
  attach(id: string, f: { id: string; title: string }, on: boolean) { const m = this.at(id); if (m) this.run(() => { if (on) m.set(`f:${f.id}`, f.title); else m.delete(`f:${f.id}`); }); }
  addStep(id: string, text: string): string | null { const m = this.at(id); if (!m) return null; const step = newId(), last = [...m.entries()].filter(([k]) => k.startsWith('s:')).map(([, v]) => String(v?.k)).sort().at(-1) ?? null; this.run(() => m.set(`s:${step}`, { k: between(last, null), text: text.slice(0, 300), done: false })); return step; }
  step(id: string, step: string, part: Partial<Step> | null) { const m = this.at(id), was = m?.get(`s:${step}`); if (!m || !was) return; this.run(() => { if (part) m.set(`s:${step}`, { ...was, ...part, k: was.k }); else m.delete(`s:${step}`); }, !!part && part.text !== undefined); }
  moveStep(id: string, step: string, by: 1 | -1) { const m = this.at(id), t = m && task(id, m); if (!m || !t) return; const i = t.steps.findIndex((s) => s.id === step), other = t.steps[i + by]; if (i < 0 || !other) return; this.run(() => { const a = m.get(`s:${step}`), b = m.get(`s:${other.id}`); m.set(`s:${step}`, { ...a, k: b.k }); m.set(`s:${other.id}`, { ...b, k: a.k }); }); }
  comment(id: string, by: { id: string; name: string }, text: string) { const m = this.at(id); if (!m || !text.trim() || [...m.keys()].filter((k) => k.startsWith('c:')).length >= MAX_COMMENTS) return; this.run(() => m.set(`c:${newId()}`, { by: by.id, name: by.name, at: new Date().toISOString(), text: text.trim().slice(0, 5000) })); }
  uncomment(id: string, comment: string) { const m = this.at(id); if (m) this.run(() => m.delete(`c:${comment}`)); }
}
export type { List };
