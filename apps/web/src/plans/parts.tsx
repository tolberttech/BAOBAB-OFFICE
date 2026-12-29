/** What all views of a plan share: names, days in words, writing a new task, and moving things with a mouse, a finger or the keyboard. */
import './look.css';
import { CalendarDays, Check, ChevronsUp, ChevronUp, Circle, CircleCheck, Contrast, Hourglass, Minus, ArrowDown, Plus } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { late, PRIORITIES, today, waiting, type Color, type LivePlan, type Plan, type Priority, type Repeat, type State, type Task } from '@baobab/plans';
import { readQuick } from '../calendar/quick.ts';
import { near, say } from '../calendar/say.ts';
import { language, t } from '../i18n.ts';
import { messageOf } from '../api.ts';
import { COLOR_NAMES } from '../ui/colors.ts';
import { Avatar, colorOf, toast } from '../ui/kit.tsx';

export interface Someone { id: string; name: string }
/** What a view needs to know and may do. */
export interface Desk { live: LivePlan; plan: Plan; /** Those that pass the filter. */ tasks: Task[]; people: Someone[]; me: Someone; editable: boolean; chosen: string | null; open: (id: string | null) => void }

export const STATE_NAMES: Record<State, string> = { new: 'Not started', doing: 'In progress', done: 'Finished' };
export const STATE_ICONS: Record<State, ReactNode> = { new: <Circle />, doing: <Contrast />, done: <CircleCheck /> };
export const PRIORITY_ICONS: Record<Priority, ReactNode> = { 0: <ChevronsUp />, 1: <ChevronUp />, 2: <Minus />, 3: <ArrowDown /> };
export const listName = (p: Plan, id: string) => p.lists.find((l) => l.id === id)?.name || t('Unnamed list');
export const labelName = (p: Pick<Plan, 'labels'>, c: Color) => p.labels[c] || t(COLOR_NAMES[c]!);
export const shortDue = (d: string, now = today()) => { const n = (Date.parse(d) - Date.parse(now)) / 86_400_000; return Math.abs(n) < 2 ? near(d, now) : say(d, { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== now.slice(0, 4) ? { year: 'numeric' } : {}) }); };
export function repeatWords(r: Repeat): string { const { every: n, unit } = r; return n === 1 ? t({ day: 'Every day', week: 'Every week', month: 'Every month', year: 'Every year' }[unit]) : t({ day: 'Every {n} days', week: 'Every {n} weeks', month: 'Every {n} months', year: 'Every {n} years' }[unit], { n }); }

export function Tick({ task, onState, disabled }: { task: Pick<Task, 'title' | 'state'>; onState: (s: State) => void; disabled?: boolean }) {
  return <button type="button" role="checkbox" aria-checked={task.state === 'done' ? true : task.state === 'doing' ? 'mixed' : false} aria-label={t('Finished: {title}', { title: task.title })} title={task.state === 'done' ? t('Not finished after all') : t('Finish')} className="plan-tick" data-state={task.state} disabled={disabled} onClick={(e) => { e.stopPropagation(); onState(task.state === 'done' ? 'new' : 'done'); }}>{task.state === 'done' && <Check />}</button>;
}
export const Due = ({ task, now = today() }: { task: Pick<Task, 'due' | 'state' | 'start'>; now?: string }) => task.due ? <span className="plan-due" data-late={late(task, now) || undefined} data-today={(task.state !== 'done' && task.due === now) || undefined}><CalendarDays aria-hidden="true" />{late(task, now) && <span className="sr">{t('Late:')} </span>}{shortDue(task.due, now)}</span> : null;
export const Prio = ({ of, words }: { of: Priority; words?: boolean }) => (of === 2 && !words ? null : <span className="plan-prio" data-p={of} title={t(PRIORITIES[of])}>{PRIORITY_ICONS[of]}<span className={words ? '' : 'sr'}>{t(PRIORITIES[of])}</span></span>);
export const Faces = ({ people }: { people: Someone[] }) => people.length ? <span className="plan-faces">{people.slice(0, 3).map((p) => <Avatar key={p.id} name={p.name} color={colorOf(p.id)} />)}{people.length > 3 && <small aria-label={t('{n} more people', { n: people.length - 3 })}>+{people.length - 3}</small>}</span> : null;
/** That something else comes first, and what. */
export const Waits = ({ task, plan }: { task: Task; plan: Plan }) => { const all = waiting(plan, task); return all.length ? <span className="plan-waits" title={`${t('Waits for')}: ${all.map((x) => x.title).join(', ')}`}><Hourglass aria-hidden="true" />{t('Waits for {n}', { n: all.length })}</span> : null; };
export const Labels = ({ task, plan }: { task: Pick<Task, 'labels'>; plan: Pick<Plan, 'labels'> }) => task.labels.length ? <span className="plan-labels">{task.labels.map((c) => <i key={c} data-color={c}>{labelName(plan, c)}</i>)}</span> : null;

/** Reads "Buy seed tomorrow" as a task with a day. What is written stays when a time or a place is in it, because a task has none. */
export function readTask(line: string): Partial<Task> & { title: string } {
  const now = today(), clock = `${now}T${new Date().toTimeString().slice(0, 5)}`, q = readQuick(line, clock, language), work = q?.rule?.days && q.rule.days.length > 1; if (!q || work) return { title: line.trim() };
  const title = q.allDay && !q.place && q.title ? q.title : line.trim(); return { title, due: q.start.slice(0, 10), ...(q.rule ? { repeat: { every: q.rule.step, unit: q.rule.every } } : {}) };
}
/** A line for new tasks. It stays open, so that a whole list can be written in one go. */
export function NewTask({ onAdd, label, wide }: { onAdd: (x: Partial<Task> & { title: string }) => void; label?: string; wide?: boolean }) {
  const [open, setOpen] = useState(!!wide), [text, setText] = useState(''), read = text.trim() ? readTask(text) : null, button = useRef<HTMLButtonElement>(null), name = label ?? t('Add a task');
  const add = () => { if (!read) return; try { onAdd(read); setText(''); } catch (e) { toast(messageOf(e), { error: true }); } }, close = () => { if (!wide) setOpen(false); setText(''); };
  if (!open) return <button ref={button} type="button" className="plan-add" onClick={() => setOpen(true)}><Plus />{name}</button>;
  return <form className="plan-new" onSubmit={(e) => { e.preventDefault(); add(); }}><input autoFocus={!wide} aria-label={name} placeholder={t('What is to be done? You can add “tomorrow”.')} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }} onBlur={() => { if (!text.trim()) close(); }} onPaste={(e) => { const lines = e.clipboardData.getData('text/plain').split(/\r?\n/).map((l) => l.replace(/^\s*[-*•]\s+/, '').trim()).filter(Boolean); if (lines.length < 2) return; e.preventDefault(); try { for (const l of lines.slice(0, 200)) onAdd(readTask(l)); } catch (x) { toast(messageOf(x), { error: true }); } }} />
    <button type="submit" className="button primary" disabled={!read}>{t('Add')}</button>{read?.due && <small role="status">{t('Due: {day}', { day: shortDue(read.due) })}{read.repeat ? ` · ${repeatWords(read.repeat)}` : ''}</small>}</form>;
}

