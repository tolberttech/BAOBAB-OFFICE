/** Groups: a name for people who often get the same things, such as the teachers. */
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, messageOf, type Group } from '../api.ts';
import { t } from '../i18n.ts';
import { Avatar, Button, Dialog, Field, IconButton, toast } from '../ui/kit.tsx';

interface Someone { id: string; name: string; email: string }
export default function Groups({ members }: { members: Someone[] }) {
  const [all, setAll] = useState<Group[] | null>(null), [problem, setProblem] = useState(''), [edit, setEdit] = useState<{ group: Group; fresh: boolean } | null>(null), [gone, setGone] = useState<Group | null>(null);
  const load = useCallback(async () => { try { setAll((await api<{ groups: Group[] }>('GET', '/org/groups')).groups); setProblem(''); } catch (e) { setProblem(messageOf(e)); } }, []); useEffect(() => { void load(); }, [load]);
  const remove = async (g: Group) => { setGone(null); try { setAll((await api<{ groups: Group[] }>('DELETE', `/org/groups/${g.id}`)).groups); toast(t('{name} was deleted.', { name: g.name })); } catch (e) { toast(messageOf(e), { error: true }); } };
  const names = (g: Group) => { const l = members.filter((m) => g.people.includes(m.id)).map((m) => m.name); return l.length > 4 ? t('{names} and {n} more', { names: l.slice(0, 3).join(', '), n: l.length - 3 }) : l.join(', ') || t('Nobody yet'); };
  return <section><div className="org-top"><h2>{t('Groups')}</h2><Button look="primary" icon={<Plus />} onClick={() => setEdit({ group: { id: crypto.randomUUID(), name: '', people: [] }, fresh: true })}>{t('New group')}</Button></div>
    <p>{t('Members can share files and folders with a whole group. Who comes into it later sees them too, and who is taken out no longer does.')}</p>{problem && <p className="error" role="alert">{t(problem)}</p>}
    <ul className="rows" aria-label={t('Groups')}>{all?.map((g) => <li key={g.id}><Users /><span><b>{g.name}</b><small>{g.people.length === 1 ? t('1 person') : t('{n} people', { n: g.people.length })} · {names(g)}</small></span><IconButton label={t('Change {name}', { name: g.name })} onClick={() => setEdit({ group: g, fresh: false })}><Pencil /></IconButton><IconButton label={t('Delete {name}', { name: g.name })} onClick={() => setGone(g)}><Trash2 /></IconButton></li>)}</ul>{all && !all.length && <p className="hint">{t('No groups yet. Make one for the teachers, a department or a class.')}</p>}
    {edit && <Edit {...edit} members={members} onClose={() => setEdit(null)} onDone={(l) => { setEdit(null); setAll(l); toast(t('Saved.')); }} />}
    {gone && <Dialog title={t('Delete {name}?', { name: gone.name })} onClose={() => setGone(null)}><p>{t('What was shared with this group is no longer shared with the people in it. The files themselves stay.')}</p><footer><Button onClick={() => setGone(null)}>{t('Cancel')}</Button><Button look="danger" onClick={() => void remove(gone)}>{t('Delete')}</Button></footer></Dialog>}</section>;
}

function Edit({ group, fresh, members, onClose, onDone }: { group: Group; fresh: boolean; members: Someone[]; onClose: () => void; onDone: (l: Group[]) => void }) {
  const [name, setName] = useState(group.name), [people, setPeople] = useState(() => new Set(group.people)), [find, setFind] = useState(''), [only, setOnly] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), q = find.trim().toLowerCase();
  const shown = members.filter((m) => (!only || people.has(m.id)) && `${m.name} ${m.email}`.toLowerCase().includes(q)), every = shown.length > 0 && shown.every((m) => people.has(m.id));
  const flip = (list: Someone[], on: boolean) => { const next = new Set(people); for (const m of list) if (on) next.add(m.id); else next.delete(m.id); setPeople(next); setError(''); };
  const save = async () => { setBusy(true); try { onDone((await api<{ groups: Group[] }>('PUT', `/org/groups/${group.id}`, { name: name.trim(), people: [...people].filter((id) => members.some((m) => m.id === id)) })).groups); } catch (e) { setError(messageOf(e)); setBusy(false); } };
  return <Dialog title={fresh ? t('New group') : t('Change {name}', { name: group.name })} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void save(); }}>
    <Field label={t('Name of the group')} value={name} onChange={(e) => { setName(e.target.value); setError(''); }} required maxLength={100} autoFocus />
    <fieldset className="org-choose"><legend>{t('Who is in it')} <small>{t('{n} chosen', { n: people.size })}</small></legend>
      {members.length > 7 && <div className="line"><input type="search" aria-label={t('Find a person')} placeholder={t('Find a person')} value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} /><label><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />{t('Only the chosen')}</label></div>}
      <ul>{shown.length > 1 && <li><label><input type="checkbox" checked={every} onChange={() => flip(shown, !every)} /><b>{q || only ? t('All shown here') : t('Everyone')}</b></label></li>}{shown.map((m) => <li key={m.id}><label><input type="checkbox" checked={people.has(m.id)} onChange={(e) => flip([m], e.target.checked)} /><Avatar decorative name={m.name} /><span>{m.name}<small>{m.email}</small></span></label></li>)}</ul>{!shown.length && <p className="hint">{t('Nobody here has that name.')}</p>}</fieldset>
    {error && <p className="error" role="alert">{t(error)}</p>}<footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary" disabled={busy}>{t('Save')}</Button></footer></form></Dialog>;
}
