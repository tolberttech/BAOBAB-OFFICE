/** The tasks of a chat: the plans that were sent there, to work on without leaving the conversation. */
import './look.css';
import { SquareKanban } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { LivePlan, type State } from '@baobab/plans';
import { PLAN_TEMPLATES } from '@baobab/plans/templates';
import { api, messageOf, type Kind } from '../api.ts';
import { createPlan } from '../documents.ts';
import { inOwnWords, t } from '../i18n.ts';
import { go } from '../router.ts';
import { DocSession } from '../session.ts';
import { Button, toast } from '../ui/kit.tsx';
import { Due, Faces, NewTask, Prio, Tick, Waits } from '../plans/parts.tsx';
import type { Chat, TeamStore } from './store.ts';

interface Sent { id: string; kind: Kind; name: string }
export default function ChatTasks({ store, chat }: { store: TeamStore; chat: Chat }) {
  const [plans, setPlans] = useState<Sent[] | null>(null), [error, setError] = useState(''), [at, setAt] = useState<string | null>(null), [busy, setBusy] = useState(false), last = chat.last?.n;
  useEffect(() => { let on = true; api<Sent[]>('GET', `/chats/${chat.id}/files`).then((l) => { if (on) { setPlans([...new Map(l.filter((f) => f.kind === 'plan').map((f) => [f.id, f])).values()]); setError(''); } }).catch((e) => { if (on) setError(messageOf(e)); }); return () => { on = false; }; }, [chat.id, last, store.online]);
  const make = async () => {
    setBusy(true); try {
      const p = await inOwnWords(PLAN_TEMPLATES[0]!.make()), title = t('Tasks: {name}', { name: chat.kind === 'direct' && !chat.self ? store.peopleOf(chat.id).map((x) => x.name.split(' ')[0]).sort().join(', ') : store.nameOf(chat) }).slice(0, 200), id = await createPlan({ ...p, meta: { title } }, { owner: store.me.name });
      // The others can only be let in once the server has the plan.
      const s = new DocSession(id); try { if (!(await s.whenSaved(9000))) throw new Error(t('This needs a connection.')); } finally { s.destroy(); }
      await store.send(chat.id, { body: t('Here are our tasks. Everyone in this chat can change them.'), replyTo: null, mentions: [], everyone: false, files: [{ id, name: title, kind: 'plan', role: 'editor' }] }); setPlans((l) => [{ id, kind: 'plan', name: title }, ...(l ?? []).filter((x) => x.id !== id)]); setAt(id);
    } catch (e) { toast(messageOf(e), { error: true }); } finally { setBusy(false); }
  };
  if (!plans) return <p className="hint">{error || t('Loading…')}</p>; const shown = plans.find((p) => p.id === at) ?? plans[0], begin = !chat.blocked && <Button icon={<SquareKanban />} disabled={busy || !store.online} onClick={() => void make()}>{plans.length ? t('Another plan') : t('Begin a list of tasks')}</Button>;
  if (!shown) return <><p className="hint">{t('A plan that is sent to this chat stands here, and everyone can tick off what is done.')}</p>{begin}</>;
  return <>{plans.length > 1 && <select aria-label={t('Plan')} value={shown.id} onChange={(e) => setAt(e.target.value)}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}<Opened key={shown.id} file={shown.id} />{begin}</>;
}
function Opened({ file }: { file: string }) {
  const [now, setNow] = useState<{ session: DocSession; live: LivePlan } | null>(null); useEffect(() => { const session = new DocSession(file), live = new LivePlan(session.doc); setNow({ session, live }); return () => { live.destroy(); session.destroy(); }; }, [file]);
  return now ? <List file={file} {...now} /> : null;
}
function List({ file, session, live }: { file: string; session: DocSession; live: LivePlan }) {
  const state = useSyncExternalStore((f) => session.subscribe(f), () => session.state), plan = useSyncExternalStore(live.subscribe, live.read), [into, setInto] = useState(''), [all, setAll] = useState(false), editable = state.role !== 'viewer';
  if (state.phase === 'loading') return <p className="hint">{t('Loading…')}</p>; if (state.phase !== 'ready') return <p className="hint">{t('This plan cannot be opened. It may have been deleted.')}</p>;
  const done = plan.tasks.filter((x) => x.state === 'done'), list = plan.lists.find((l) => l.id === into) ?? plan.lists[0]!, open = `/t/${file}`, tick = (id: string) => (s: State) => live.change(id, { state: s });
  return <div className="chat-tasks"><div className="chat-tasks-head"><b>{state.meta.title}</b><Button onClick={() => go(open)}>{t('Open the plan')}</Button></div>
    {plan.tasks.length > 0 && <><progress value={done.length} max={plan.tasks.length} aria-label={t('Finished tasks')} /><small role="status">{t('{a} of {b} finished', { a: done.length, b: plan.tasks.length })}</small></>}
    {editable && <><NewTask wide onAdd={(x) => live.add({ list: list.id, ...x })} />{plan.lists.length > 1 && <label className="chat-tasks-into"><span>{t('Into')}</span><select value={list.id} onChange={(e) => setInto(e.target.value)}>{plan.lists.map((l) => <option key={l.id} value={l.id}>{l.name || t('Unnamed list')}</option>)}</select></label>}</>}
    {plan.lists.map((l) => { const mine = plan.tasks.filter((x) => x.list === l.id && (all || x.state !== 'done')); return mine.length > 0 && <section key={l.id}><h3>{l.name || t('Unnamed list')} <small>{mine.length}</small></h3><ul>{mine.map((x) => <li key={x.id} data-done={x.state === 'done' || undefined}><Tick task={x} disabled={!editable} onState={tick(x.id)} /><div><button type="button" className="plan-open" onClick={() => go(`${open}/${x.id}`)}>{x.title || t('No name')}</button><footer><Prio of={x.priority} /><Due task={x} /><Waits task={x} plan={plan} /><Faces people={x.people} /></footer></div></li>)}</ul></section>; })}
    {done.length > 0 && <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />{t('Also what is finished')}</label>}</div>;
}
