/** A plan as a spreadsheet. */
import { address, emptySheet, type Cell, type Workbook } from '@baobab/sheets';
import { PRIORITIES, type Plan } from './model.ts';

export const HEADS = ['List', 'Task', 'State', 'Priority', 'Begins', 'Due', 'Finished', 'People', 'Labels', 'Steps', 'Steps done', 'Waits for', 'Notes'] as const;
export const STATES = { new: 'Not started', doing: 'In progress', done: 'Finished' } as const;
const serial = (day: string) => Date.parse(day) / 86_400_000 + 25569;
export function planBook(p: Plan): Workbook {
  const s = emptySheet('Tasks'), names = new Map(p.lists.map((l) => [l.id, l.name])), titles = new Map(p.tasks.map((t) => [t.id, t.title])), day = (d?: string): Cell => (d ? { v: serial(d), s: { nf: 'yyyy-mm-dd' } } : {}); s.rows = Math.max(s.rows, p.tasks.length + 20); s.frozen = { rows: 1, cols: 0 };
  const put = (r: number, cells: Cell[]) => cells.forEach((c, i) => { if (c.v !== undefined && c.v !== '') s.cells[address(r, i)] = c; }); put(0, HEADS.map((v) => ({ v, s: { b: 1, wrap: 1, v: 'middle', fill: '#e7f4ec' } })));
  const sorted = p.lists.flatMap((l) => p.tasks.filter((t) => t.list === l.id)); sorted.forEach((t, i) => put(i + 1, [{ v: names.get(t.list) ?? '' }, { v: t.title, s: { wrap: 1 } }, { v: STATES[t.state] }, { v: PRIORITIES[t.priority] }, day(t.start), day(t.due), day(t.doneOn), { v: t.people.map((x) => x.name).join(', ') }, { v: t.labels.map((c) => p.labels[c] ?? c).join(', ') }, ...(t.steps.length ? [{ v: t.steps.length }, { v: t.steps.filter((x) => x.done).length }] : [{}, {}]), { v: t.after.map((x) => titles.get(x)).filter(Boolean).join(', '), s: { wrap: 1 } }, { v: t.note.slice(0, 30_000), s: { wrap: 1 } }]));
  [120, 260, 100, 90, 96, 96, 96, 160, 130, 60, 60, 200, 320].forEach((size, i) => { s.colInfo[i] = { size }; }); return { meta: { title: p.meta.title }, sheets: [s], names: {} };
}
