/** A plan: lists of tasks with people, days, steps and labels. Everything that comes from outside passes `cleanPlan`. */
export const COLORS = ['green', 'blue', 'gold', 'red', 'purple', 'teal', 'brown', 'pink'] as const;
export type Color = (typeof COLORS)[number];
/** 0 is urgent, 3 can wait. */
export const PRIORITIES = ['Urgent', 'Important', 'Medium', 'Low'] as const;
export type Priority = 0 | 1 | 2 | 3;
export const UNITS = ['day', 'week', 'month', 'year'] as const;
export interface Repeat { every: number; unit: (typeof UNITS)[number] }
export type State = 'new' | 'doing' | 'done';
export interface Step { id: string; text: string; done: boolean }
export interface Comment { id: string; by: string; name: string; at: string; text: string }
export interface Task {
  id: string; list: string; title: string; note: string; /** Days as 2026-05-31, without a time or a zone. */ start?: string; due?: string; priority: Priority; state: State; /** The day it was finished. */ doneOn?: string; repeat?: Repeat;
  people: { id: string; name: string }[]; labels: Color[]; steps: Step[]; comments: Comment[]; files: { id: string; title: string }[]; /** The tasks that must be finished first. */ after: string[];
}
export interface List { id: string; name: string }
export interface Plan { meta: { title: string }; about: string; color: Color; /** What the labels mean here. */ labels: Partial<Record<Color, string>>; lists: List[]; tasks: Task[] }

export const MAX_TASKS = 3000, MAX_LISTS = 60, MAX_STEPS = 100, MAX_COMMENTS = 500, MAX_PEOPLE = 30, MAX_FILES = 20, MAX_AFTER = 30;
export const newId = () => { const b = crypto.getRandomValues(new Uint8Array(12)); return [...b].map((x) => (x % 36).toString(36)).join(''); };
const ID = /^[\w.~-]{1,64}$/, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const str = (v: unknown, most: number) => (typeof v === 'string' ? v.replaceAll('\0', '').slice(0, most) : '');
const arr = (v: unknown) => (Array.isArray(v) ? v : []), obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && v >= '1900' && v < '2200' && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const isColor = (v: unknown): v is Color => COLORS.includes(v as Color);
const once = <T>(list: T[], key: (x: T) => string) => { const seen = new Set<string>(); return list.filter((x) => !seen.has(key(x)) && !!seen.add(key(x))); };

export function cleanTask(v: unknown): Task | null {
  const o = obj(v); if (!ID.test(str(o.id, 65)) || !ID.test(str(o.list, 65))) return null; const r = obj(o.repeat), unit = UNITS.find((u) => u === r.unit), every = Math.trunc(Number(r.every)), state: State = o.state === 'doing' || o.state === 'done' ? o.state : 'new', priority = [0, 1, 2, 3].includes(o.priority as number) ? (o.priority as Priority) : 2;
  let start = isDay(o.start) ? o.start : undefined; const due = isDay(o.due) ? o.due : undefined; if (start && due && start > due) start = due;
  return { id: str(o.id, 64), list: str(o.list, 64), title: str(o.title, 300).replace(/\s+/g, ' '), note: str(o.note, 20_000), ...(start ? { start } : {}), ...(due ? { due } : {}), priority, state, ...(state === 'done' && isDay(o.doneOn) ? { doneOn: o.doneOn } : {}), ...(unit && every >= 1 && every <= 99 ? { repeat: { every, unit } } : {}),
    people: once(arr(o.people).map(obj).filter((p) => UUID.test(str(p.id, 36))).map((p) => ({ id: str(p.id, 36), name: str(p.name, 100) })), (p) => p.id).slice(0, MAX_PEOPLE), labels: COLORS.filter((c) => arr(o.labels).includes(c)),
    steps: once(arr(o.steps).map(obj).filter((s) => ID.test(str(s.id, 65))).map((s) => ({ id: str(s.id, 64), text: str(s.text, 300), done: s.done === true })), (s) => s.id).slice(0, MAX_STEPS),
    comments: once(arr(o.comments).map(obj).filter((c) => ID.test(str(c.id, 65)) && str(c.text, 1)).map((c) => ({ id: str(c.id, 64), by: str(c.by, 36), name: str(c.name, 100), at: str(c.at, 30), text: str(c.text, 5000) })), (c) => c.id).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1)).slice(-MAX_COMMENTS),
    files: once(arr(o.files).map(obj).filter((f) => UUID.test(str(f.id, 36))).map((f) => ({ id: str(f.id, 36), title: str(f.title, 200) })), (f) => f.id).slice(0, MAX_FILES), after: [...new Set(arr(o.after).filter((x): x is string => typeof x === 'string' && ID.test(x) && x !== o.id))].slice(0, MAX_AFTER) };
}
export function cleanPlan(v: unknown): Plan {
  const o = obj(v), lists = once(arr(o.lists).map(obj).filter((l) => ID.test(str(l.id, 65))).map((l) => ({ id: str(l.id, 64), name: str(l.name, 100) })), (l) => l.id).slice(0, MAX_LISTS), names = obj(o.labels); if (!lists.length) lists.push({ id: 'first', name: '' });
  const known = new Set(lists.map((l) => l.id)), tasks = once(arr(o.tasks).map(cleanTask).filter((t) => t !== null), (t) => t.id).slice(0, MAX_TASKS);
  // Whoever deletes a list while somebody else puts a task into it must not lose that task: it goes to the first list.
  for (const t of tasks) if (!known.has(t.list)) t.list = lists[0]!.id;
  const there = new Set(tasks.map((t) => t.id)); for (const t of tasks) if (t.after.length) t.after = t.after.filter((x) => there.has(x));
  return { meta: { title: str(obj(o.meta).title, 200).trim() || 'Untitled plan' }, about: str(o.about, 5000), color: isColor(o.color) ? o.color : 'green', labels: Object.fromEntries(COLORS.filter((c) => str(names[c], 60).trim()).map((c) => [c, str(names[c], 60)])), lists, tasks };
}

// ---- Days ----------------------------------------------------------------------------------------------------------------------
export const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** The 31st of a month stays the last day where a month is shorter. */
export function addUnits(day: string, { every, unit }: Repeat): string {
  if (unit === 'day' || unit === 'week') return addDays(day, every * (unit === 'week' ? 7 : 1));
  const [y, m, d] = day.split('-').map(Number) as [number, number, number], n = m - 1 + every * (unit === 'year' ? 12 : 1), last = new Date(Date.UTC(y, n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, n, Math.min(d, last))).toISOString().slice(0, 10);
}
export const late = (t: Pick<Task, 'due' | 'state'>, now = today()) => t.state !== 'done' && !!t.due && t.due < now;

/** The same task for the next time, or null when it does not come back. Its name follows from the one before, so that two people who finish it at the same moment make one, not two. */
export function nextTime(t: Task, now = today()): Task | null {
  if (!t.repeat) return null; const [base, n] = t.id.split('~') as [string, string?]; const from = t.due ?? t.start ?? now; let due = addUnits(from, t.repeat), steps = 1;
  // Those that were missed are not made up for.
  while (due < now && steps < 5000) { steps++; due = addUnits(from, { ...t.repeat, every: t.repeat.every * steps }); }
  const { doneOn: _, ...rest } = structuredClone(t); return { ...rest, id: `${base}~${Number(n ?? 0) + 1}`, state: 'new', due, ...(t.start && t.due ? { start: addDays(due, -daysBetween(t.start, t.due)) } : {}), steps: t.steps.map((s) => ({ ...s, done: false })), comments: [], after: [] };
}

// ---- What waits for what ------------------------------------------------------------------------------------------------------------
const byId = new WeakMap<Plan, Map<string, Task>>();
const index = (p: Plan) => { let m = byId.get(p); if (!m) byId.set(p, (m = new Map(p.tasks.map((t) => [t.id, t])))); return m; };
/** The unfinished tasks that a task waits for. A finished one waits for nothing. */
export const waiting = (p: Plan, t: Task): Task[] => (t.state === 'done' || !t.after.length ? [] : t.after.map((x) => index(p).get(x)).filter((x): x is Task => !!x && x.state !== 'done'));
/** Whether `t` may wait for `other`: not when `other`, over any number of tasks, already waits for `t`. */
export function mayWait(p: Plan, t: string, other: string): boolean { const seen = new Set<string>(), next = [other]; while (next.length) { const x = next.pop()!; if (x === t) return false; if (seen.has(x)) continue; seen.add(x); next.push(...(index(p).get(x)?.after ?? [])); } return true; }
/** The first day on which a task can begin, if something it waits for has a day and it is planned for earlier. */
export function tooEarly(p: Plan, t: Task): string | null { const first = t.start ?? t.due, last = waiting(p, t).map((x) => x.due ?? '').sort().at(-1); return first && last && first <= last ? addDays(last, 1) : null; }

// ---- Looking for tasks -------------------------------------------------------------------------------------------------------------
export interface Filter { text?: string; person?: string; label?: Color; priority?: Priority; when?: 'late' | 'today' | 'week' | 'none'; /** Finished ones too. */ done?: boolean; /** Only what can be begun: not finished, and waiting for nothing. */ free?: boolean }
const flat = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function fits(t: Task, f: Filter, now = today(), p?: Plan): boolean {
  if (f.free && (t.state === 'done' || (p && waiting(p, t).length))) return false;
  if (f.text && !flat([t.title, t.note, ...t.steps.map((s) => s.text), ...t.people.map((p) => p.name)].join('\n')).includes(flat(f.text.trim()))) return false;
  if (f.person === 'none' ? t.people.length : f.person && !t.people.some((p) => p.id === f.person)) return false; if (f.label && !t.labels.includes(f.label)) return false; if (f.priority !== undefined && t.priority !== f.priority) return false;
  if (f.when === 'late' && !late(t, now)) return false; if (f.when === 'today' && t.due !== now) return false; if (f.when === 'week' && !(t.due && t.due >= now && t.due < addDays(now, 7))) return false; if (f.when === 'none' && t.due) return false; return f.done !== false || t.state !== 'done';
}

/** Tasks from written lines. A line with # begins a list, lines further in are steps, [x] is finished, a day such as 2026-05-31 at the end is when it is due, and ! or !! says how much it matters. */
export function fromText(text: string): { name: string | null; tasks: Omit<Task, 'list'>[] }[] {
  const out: { name: string | null; tasks: Omit<Task, 'list'>[] }[] = [{ name: null, tasks: [] }]; let depth = 0;
  for (const raw of text.replaceAll('\t', '    ').split(/\r?\n/)) {
    if (!raw.trim()) continue; const head = /^\s*#+\s+(.+)$/.exec(raw); if (head) { out.push({ name: head[1]!.trim().slice(0, 100), tasks: [] }); continue; }
    const [, space, box, words] = /^(\s*)(?:[-*•–+]\s+|\d{1,3}[.)]\s+)?(\[[ xX✓]?\]\s*|[☐☑✓✔]\s*)?(.*)$/.exec(raw) as unknown as [string, string, string | undefined, string], done = !!box && /[xX✓✔☑]/.test(box), tasks = out.at(-1)!.tasks, last = tasks.at(-1); let title = words.trim(); if (!title) continue;
    if (last && space.length > depth) { if (last.steps.length < MAX_STEPS) last.steps.push({ id: newId(), text: title.slice(0, 300), done }); continue; } depth = space.length;
    let priority: Priority = 2, due: string | undefined; const day = /\s*[(\[]?(\d{4}-\d\d-\d\d)[)\]]?$/.exec(title); if (day && isDay(day[1])) { due = day[1]; title = title.slice(0, day.index); } const loud = /\s*(!{1,2})$/.exec(title); if (loud) { priority = loud[1] === '!!' ? 0 : 1; title = title.slice(0, loud.index); } if (!title) continue;
    tasks.push({ id: newId(), title: title.slice(0, 300), note: '', priority, state: done ? 'done' : 'new', ...(due ? { due } : {}), people: [], labels: [], steps: [], comments: [], files: [], after: [] });
  }
  return out.filter((l) => l.tasks.length || l.name);
}
/** The words of a plan, for search and for the list of files. */
export const planText = (p: Plan) => [p.about, ...p.lists.flatMap((l) => [l.name, ...p.tasks.filter((t) => t.list === l.id).flatMap((t) => [t.title, t.note, ...t.steps.map((s) => s.text), ...t.comments.map((c) => c.text)])])].filter(Boolean).join('\n');
