/** Everything one person has to do, from all plans they can open. */
import './look.css';
import { ArrowLeft, CloudOff, Hourglass, ListTodo } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, late, LivePlan, today, type Task } from '@baobab/plans';
import { PLAN_TEMPLATES } from '@baobab/plans/templates';
import { api, ApiError, messageOf, type User } from '../api.ts';
import { createPlan } from '../documents.ts';
import { inOwnWords, t } from '../i18n.ts';
import { local } from '../local.ts';
import { go } from '../router.ts';
import { DocSession } from '../session.ts';
import { teamStore } from '../teams/store.ts';
import { Button, IconButton, toast } from '../ui/kit.tsx';
import { Due, NewTask, Prio, Tick } from './parts.tsx';

export interface Mine { file: string; plan: string; role: 'owner' | 'editor' | 'viewer'; id: string; title: string; list: string; start: string | null; due: string | null; doneOn: string | null; priority: 0 | 1 | 2 | 3; state: Task['state']; steps: number; stepsDone: number; others: number; mine: boolean; waits?: number }
const KEY = 'tasks', LAST = 'baobab-tasks-plan';

let working = 0; const stay = (e: BeforeUnloadEvent) => e.preventDefault();
/** Opens a plan without showing it, changes it, and waits until the change is kept at least on this device. */
export async function inPlan(file: string, work: (p: LivePlan) => void): Promise<void> {
  if (!working++) addEventListener('beforeunload', stay); const s = new DocSession(file); try {
    await new Promise<void>((yes, no) => { const timer = setTimeout(() => no(new ApiError(0, 'offline', t('This plan is not on this device yet. Open it once while you are online.'))), 9000), look = () => { const { phase } = s.state; if (phase === 'ready') { clearTimeout(timer); stop(); yes(); } else if (phase !== 'loading') { clearTimeout(timer); stop(); no(new ApiError(0, 'gone', t('This plan is not on this device yet. Open it once while you are online.'))); } }, stop = s.subscribe(look); look(); });
    const live = new LivePlan(s.doc); try { work(live); } finally { live.destroy(); } await s.whenSaved(navigator.onLine ? 6000 : 300);
  } finally { s.destroy(); if (!--working) removeEventListener('beforeunload', stay); }
}
export function useMine(user: User) {
  const [list, setList] = useState<Mine[] | null>(null), [offline, setOffline] = useState(false);
  const load = useCallback(async () => { try { const { tasks } = await api<{ tasks: Mine[] }>('GET', '/tasks'); setList(tasks); setOffline(false); } catch (e) { if (e instanceof ApiError && e.offline) { setOffline(true); const kept = await (await local()).get('meta', KEY); setList((was) => was ?? (kept?.value as Mine[] | undefined) ?? []); } } }, []);
  useEffect(() => { void local().then((d) => d.get('meta', KEY)).then((k) => { if (k) setList((was) => was ?? (k.value as Mine[])); }); void load(); const s = teamStore(user), hear = () => void load(); s.tasks.add(hear); addEventListener('online', hear); return () => { s.tasks.delete(hear); removeEventListener('online', hear); }; }, [load, user]);
  // What was added or finished without a connection is still in the list after opening it again.
  useEffect(() => { if (list) void local().then((d) => d.put('meta', { key: KEY, value: list.filter((x) => !fresh(x)) })); }, [list]);
  const finish = async (x: Mine, state: Task['state']) => { const show = (s: Task['state']) => setList((all) => all?.map((y) => (y.file === x.file && y.id === x.id ? { ...y, state: s, doneOn: s === 'done' ? today() : null } : y)) ?? null); show(state); try { await inPlan(x.file, (p) => p.change(x.id, { state })); if (navigator.onLine) await load(); } catch (e) { show(x.state); toast(messageOf(e), { error: true }); } };
  return { list, offline, load, setList, finish };
}
/** A task just written here has this name until its plan has it. */
const fresh = (x: Mine) => x.id.startsWith('new ');
export const MineRow = ({ x, onState }: { x: Mine; onState: (s: Task['state']) => void }) => <li data-done={x.state === 'done' || undefined}><Tick task={x} disabled={x.role === 'viewer' || fresh(x)} onState={onState} /><button type="button" className="plan-open" disabled={fresh(x)} onClick={() => go(`/t/${x.file}/${x.id}`)}>{x.title || t('No name')}</button><Prio of={x.priority} />{x.steps > 0 && <small>{t('{a} of {b} steps', { a: x.stepsDone, b: x.steps })}</small>}{!!x.waits && <small className="plan-waits"><Hourglass aria-hidden="true" />{t('Waits for {n}', { n: x.waits })}</small>}<small className="plan-from">{fresh(x) ? t('Saving…') : x.plan}{x.list && ` › ${x.list}`}</small><Due task={{ due: x.due ?? undefined, start: undefined, state: x.state }} /></li>;

export default function MyTasks({ user }: { user: User }) {
  const { list, offline, load, setList, finish } = useMine(user), now = today(), [into, setInto] = useState(() => localStorage.getItem(LAST) ?? ''); useEffect(() => { document.title = `${t('My tasks')} · Baobab Office`; }, []);
  const [plans, setPlans] = useState<{ id: string; title: string }[]>([]); const read = useCallback(async () => setPlans((await (await local()).getAll('files')).filter((f) => f.kind === 'plan' && f.role !== 'viewer' && !f.trashedAt).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map(({ id, title }) => ({ id, title }))), []); useEffect(() => { void read(); }, [read, list]);
  const open = list?.filter((x) => x.state !== 'done') ?? [], groups = useMemo(() => { const of = (f: (x: Mine) => boolean) => open.filter(f); return [[t('Late'), of((x) => late({ due: x.due ?? undefined, state: x.state }, now))], [t('Today'), of((x) => x.due === now)], [t('Next 7 days'), of((x) => !!x.due && x.due > now && x.due < addDays(now, 8))], [t('Later'), of((x) => !!x.due && x.due >= addDays(now, 8))], [t('Without a day'), of((x) => !x.due)], [t('Finished in the last days'), list?.filter((x) => x.state === 'done') ?? []]] as [string, Mine[]][]; }, [list, now]);
  const add = async (x: Partial<Task> & { title: string }) => { try { let file = plans.find((p) => p.id === into)?.id ?? plans[0]?.id; const mine = { id: user.id, name: user.name };
    if (!file) { const p = await inOwnWords(PLAN_TEMPLATES.find((q) => q.id === 'mine')!.make()); file = await createPlan(p, { owner: user.name }); await read(); } setInto(file); localStorage.setItem(LAST, file); const title = (await (await local()).get('files', file))?.title ?? '';
    setList((all) => [{ file: file!, plan: title, role: 'editor', id: `new ${Math.random()}`, title: x.title, list: '', start: null, due: x.due ?? null, doneOn: null, priority: 2, state: 'new', steps: 0, stepsDone: 0, others: 0, mine: true }, ...(all ?? [])]); let id = ''; await inPlan(file, (p) => { id = p.add({ ...x, list: p.read().lists[0]!.id, people: [mine] }, true) ?? ''; }); if (navigator.onLine) await load(); else setList((all) => all?.map((y) => (fresh(y) ? { ...y, id } : y)) ?? null); } catch (e) { toast(messageOf(e), { error: true }); void load(); } };
  return <div className="plan-mine"><header className="bar"><IconButton label={t('Home')} onClick={() => go('/')}><ArrowLeft /></IconButton><h1>{t('My tasks')}</h1></header><main>
    {offline && <p className="notice"><CloudOff />{t('You are offline. This is the list as it was last seen here.')}</p>}
    <div className="plan-mine-new"><NewTask wide onAdd={(x) => void add(x)} />{plans.length > 0 && <label className="plan-by"><span>{t('Into')}</span><select value={plans.some((p) => p.id === into) ? into : plans[0]!.id} onChange={(e) => { setInto(e.target.value); localStorage.setItem(LAST, e.target.value); }}>{plans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}</div>
    {list && !list.length && <div className="plan-none"><ListTodo /><h2>{t('Nothing to do')}</h2><p>{t('Tasks that you write here, or that others give you in a plan, stand here.')}</p><Button onClick={() => go('/new/plan')}>{t('Make a plan')}</Button></div>}
    {groups.map(([name, all], i) => all.length > 0 && (i === 5 ? <details key={name} className="plan-done"><summary>{name} ({all.length})</summary><ul className="plan-rows">{all.map((x) => <MineRow key={x.file + x.id} x={x} onState={(s) => void finish(x, s)} />)}</ul></details> : <section key={name} data-late={i === 0 || undefined}><h2>{name} <small>{all.length}</small></h2><ul className="plan-rows">{all.map((x) => <MineRow key={x.file + x.id} x={x} onState={(s) => void finish(x, s)} />)}</ul></section>))}</main></div>;
}
/** The few that matter now, on the home page. */
export function MineSoon({ user }: { user: User }) {
  const { list, finish } = useMine(user), now = today(), due = (list ?? []).filter((x) => x.state !== 'done' && x.due && x.due <= addDays(now, 1)); if (!due.length) return null;
  return <section className="plan-soon" aria-label={t('My tasks')}><h2><ListTodo />{t('Tasks for today and tomorrow')}<Button look="quiet" onClick={() => go('/tasks')}>{t('All my tasks')}</Button></h2><ul className="plan-rows">{due.slice(0, 5).map((x) => <MineRow key={x.file + x.id} x={x} onState={(s) => void finish(x, s)} />)}</ul></section>;
}
