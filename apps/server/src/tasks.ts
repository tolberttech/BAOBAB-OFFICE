/** The tasks of all plans, as rows. They are read from the plan each time it is stored, so they never say anything else than the plan. */
import { waiting, type Plan } from '@baobab/plans';
import type { Db, Queryable } from './db.ts';
import type { Role } from './files.ts';

export interface MyTask { file: string; plan: string; role: Role; id: string; title: string; list: string; start: string | null; due: string | null; doneOn: string | null; priority: number; state: 'new' | 'doing' | 'done'; steps: number; stepsDone: number; /** Others who do it too. */ others: number; mine: boolean; /** How many unfinished tasks stand before it. */ waits: number }
/** What changed for people: who got a task, and whose lists look different now. */
export interface Told { file: string; plan: string; by: string | null; given: { user: string; id: string; title: string }[]; /** What can be begun now, because the last task before it was finished. */ ready: { user: string; id: string; title: string }[]; touched: string[] }

const clean = (s: string) => s.replaceAll('\0', '');
export async function keepTasks(q: Queryable, file: string, p: Plan, by: string | null): Promise<Told> {
  const names = new Map(p.lists.map((l) => [l.id, l.name])), rows = p.tasks.map((t, n) => ({ id: t.id, n, title: clean(t.title), list: clean(names.get(t.list) ?? ''), start_on: t.start ?? null, due_on: t.due ?? null, done_on: t.doneOn ?? null, priority: t.priority, state: t.state, steps: t.steps.length, steps_done: t.steps.filter((s) => s.done).length, people: t.people.map((x) => x.id), waits: waiting(p, t).length }));
  const was = await q.query('SELECT id, people, waits FROM tasks WHERE file_id = $1', [file]), before = new Map(was.map((r) => [r.id as string, new Set(r.people as string[])])), held = new Set(was.filter((r) => r.waits > 0).map((r) => r.id as string));
  await q.query('DELETE FROM tasks t WHERE file_id = $1 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements($2::jsonb) x WHERE x->>\'id\' = t.id)', [file, JSON.stringify(rows.map(({ id }) => ({ id })))]);
  if (rows.length) await q.query(`INSERT INTO tasks (file_id, id, n, title, list, start_on, due_on, done_on, priority, state, steps, steps_done, people, waits) SELECT $1, x.id, x.n, x.title, x.list, x.start_on, x.due_on, x.done_on, x.priority, x.state, x.steps, x.steps_done, ARRAY(SELECT jsonb_array_elements_text(x.people)::uuid), x.waits
    FROM jsonb_to_recordset($2::jsonb) AS x(id text, n integer, title text, list text, start_on date, due_on date, done_on date, priority smallint, state text, steps integer, steps_done integer, people jsonb, waits integer)
    ON CONFLICT (file_id, id) DO UPDATE SET n = excluded.n, title = excluded.title, list = excluded.list, start_on = excluded.start_on, due_on = excluded.due_on, done_on = excluded.done_on, priority = excluded.priority, state = excluded.state, steps = excluded.steps, steps_done = excluded.steps_done, people = excluded.people, waits = excluded.waits
    WHERE (tasks.n, tasks.title, tasks.list, tasks.start_on, tasks.due_on, tasks.done_on, tasks.priority, tasks.state, tasks.steps, tasks.steps_done, tasks.people, tasks.waits) IS DISTINCT FROM (excluded.n, excluded.title, excluded.list, excluded.start_on, excluded.due_on, excluded.done_on, excluded.priority, excluded.state, excluded.steps, excluded.steps_done, excluded.people, excluded.waits)`, [file, JSON.stringify(rows)]);
  const given = p.tasks.filter((t) => t.state !== 'done').flatMap((t) => t.people.filter((x) => x.id !== by && !before.get(t.id)?.has(x.id)).map((x) => ({ user: x.id, id: t.id, title: t.title })));
  const free = new Set(rows.filter((x) => held.has(x.id) && !x.waits && x.state === 'new').map((x) => x.id)), ready = p.tasks.filter((t) => free.has(t.id)).flatMap((t) => t.people.filter((x) => x.id !== by && before.get(t.id)!.has(x.id)).map((x) => ({ user: x.id, id: t.id, title: t.title })));
  return { file, plan: p.meta.title, by, given, ready, touched: [...new Set([...rows.flatMap((r) => r.people), ...[...before.values()].flatMap((x) => [...x])])] };
}

/** Tasks for one person in every plan they can open: those given to them, and those for nobody in their own plans. Finished ones only of the last days. */
export async function myTasks(db: Db, user: string): Promise<MyTask[]> {
  const rows = await db.query(`SELECT t.file_id, t.id, t.title, t.list, t.start_on::text AS start_on, t.due_on::text AS due_on, t.done_on::text AS done_on, t.priority, t.state, t.steps, t.steps_done, t.waits, cardinality(t.people) AS people, $1 = ANY(t.people) AS mine, f.title AS plan, CASE WHEN f.owner_id = $1 THEN 'owner' ELSE least(s.role, d.role) END AS role
    FROM tasks t JOIN files f ON f.id = t.file_id LEFT JOIN shares_of($1) s ON s.file_id = f.id LEFT JOIN folders_of($1) d ON d.id = f.folder_id
    WHERE f.trashed_at IS NULL AND (f.owner_id = $1 OR least(s.role, d.role) IS NOT NULL) AND ($1 = ANY(t.people) OR (f.owner_id = $1 AND t.people = '{}')) AND (t.state <> 'done' OR t.done_on > current_date - 15) ORDER BY t.due_on NULLS LAST, t.priority, f.title, t.n LIMIT 2000`, [user]);
  return rows.map((r) => ({ file: r.file_id, plan: r.plan, role: r.role, id: r.id, title: r.title, list: r.list, start: r.start_on, due: r.due_on, doneOn: r.done_on, priority: r.priority, state: r.state, steps: r.steps, stepsDone: r.steps_done, others: r.people - (r.mine ? 1 : 0), mine: r.mine, waits: r.state === 'done' ? 0 : r.waits }));
}
/** Of those who were given a task, the ones who can open the plan. */
export const canOpen = async (db: Db, file: string, users: string[]): Promise<Set<string>> => new Set(users.length ? (await db.query(`SELECT u.id FROM users u JOIN files f ON f.id = $1 AND f.trashed_at IS NULL WHERE u.id = ANY($2::uuid[]) AND (f.owner_id = u.id OR EXISTS (SELECT 1 FROM shares_of(u.id) s WHERE s.file_id = f.id AND s.role IS NOT NULL) OR EXISTS (SELECT 1 FROM folders_of(u.id) d WHERE d.id = f.folder_id))`, [file, users])).map((r) => r.id as string) : []);
