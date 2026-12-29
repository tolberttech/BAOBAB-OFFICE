/** A plan to look at only: for people with a link to the file, and for earlier versions. */
import './look.css';
import type { Plan } from '@baobab/plans';
import { Due, Faces, Labels, listName, Prio, STATE_ICONS } from './parts.tsx';

export default function Look({ content: p }: { content: Plan }) {
  return <div className="plan-look">{p.about && <p>{p.about}</p>}<div className="plan-board">{p.lists.map((l) => <section key={l.id} className="plan-column"><header><h2>{listName(p, l.id)}</h2></header><ul>{p.tasks.filter((x) => x.list === l.id).map((x) => <li key={x.id}><article className="plan-card" data-done={x.state === 'done' || undefined}><Labels task={x} plan={p} /><div className="plan-card-top"><span className="plan-state" data-state={x.state}>{STATE_ICONS[x.state]}</span><b>{x.title}</b></div>{x.note && <p className="plan-note">{x.note}</p>}{x.steps.length > 0 && <ul className="plan-look-steps">{x.steps.map((s) => <li key={s.id} data-done={s.done || undefined}>{s.done ? '☑' : '☐'} {s.text}</li>)}</ul>}<footer><Prio of={x.priority} /><Due task={x} /><Faces people={x.people} /></footer></article></li>)}</ul></section>)}</div></div>;
}
