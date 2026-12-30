/** What the organisation lends to its members. */
import { DoorOpen, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, messageOf } from '../api.ts';
import { t } from '../i18n.ts';
import { Button, Dialog, Field, IconButton, toast } from '../ui/kit.tsx';

interface Room { id: string; name: string; kind: 'room' | 'thing'; place: string; seats: number | null; note: string }
const EMPTY = (): Room => ({ id: crypto.randomUUID(), name: '', kind: 'room', place: '', seats: null, note: '' });
export default function Rooms() {
  const [all, setAll] = useState<Room[] | null>(null), [problem, setProblem] = useState(''), [edit, setEdit] = useState<{ room: Room; fresh: boolean } | null>(null), [gone, setGone] = useState<Room | null>(null);
  const load = useCallback(async () => { try { setAll((await api<{ rooms: Room[] }>('GET', '/rooms')).rooms); setProblem(''); } catch (e) { setProblem(messageOf(e)); } }, []); useEffect(() => { void load(); }, [load]);
  const remove = async (r: Room) => { setGone(null); try { await api('DELETE', `/rooms/${r.id}`); toast(t('{name} was deleted.', { name: r.name })); } catch (e) { toast(messageOf(e), { error: true }); } await load(); };
  return <section><div className="org-top"><h2>{t('Rooms and things')}</h2><Button look="primary" icon={<Plus />} onClick={() => setEdit({ room: EMPTY(), fresh: true })}>{t('Add a room or a thing')}</Button></div>
    <p>{t('What members can book in the calendar: a hall, a classroom, a projector, a car. Who asks first has it.')}</p>{problem && <p className="error" role="alert">{t(problem)}</p>}
    <ul className="rows" aria-label={t('Rooms and things')}>{all?.map((r) => <li key={r.id}>{r.kind === 'room' ? <DoorOpen /> : <Package />}<span><b>{r.name}</b><small>{[r.place, r.seats && (r.seats === 1 ? t('1 seat') : t('{n} seats', { n: r.seats })), r.note].filter(Boolean).join(' · ')}</small></span><IconButton label={t('Change {name}', { name: r.name })} onClick={() => setEdit({ room: r, fresh: false })}><Pencil /></IconButton><IconButton label={t('Delete {name}', { name: r.name })} onClick={() => setGone(r)}><Trash2 /></IconButton></li>)}</ul>{all && !all.length && <p className="hint">{t('Nothing yet.')}</p>}
    {edit && <Edit {...edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void load(); }} />}
    {gone && <Dialog title={t('Delete {name}?', { name: gone.name })} onClose={() => setGone(null)}><p>{t('Events that have it stay, but it is taken out of them.')}</p><footer><Button onClick={() => setGone(null)}>{t('Cancel')}</Button><Button look="danger" onClick={() => void remove(gone)}>{t('Delete')}</Button></footer></Dialog>}</section>;
}
function Edit({ room, fresh, onClose, onDone }: { room: Room; fresh: boolean; onClose: () => void; onDone: () => void }) {
  const [r, setR] = useState(room), [error, setError] = useState(''), [busy, setBusy] = useState(false), set = (p: Partial<Room>) => { setR({ ...r, ...p }); setError(''); };
  const save = async () => { setBusy(true); try { const { id, ...b } = r; await api('PUT', `/rooms/${id}`, b); onDone(); } catch (e) { setError(messageOf(e)); setBusy(false); } };
  return <Dialog title={fresh ? t('Add a room or a thing') : t('Change {name}', { name: room.name })} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void save(); }}>
    <label className="field">{t('What it is')}<select value={r.kind} onChange={(e) => set({ kind: e.target.value as Room['kind'] })}><option value="room">{t('A room')}</option><option value="thing">{t('A thing, such as a projector or a car')}</option></select></label>
    <Field label={t('Name')} value={r.name} onChange={(e) => set({ name: e.target.value })} required maxLength={80} autoFocus /><Field label={t('Where it is')} value={r.place} onChange={(e) => set({ place: e.target.value })} maxLength={200} />{r.kind === 'room' && <Field label={t('How many seats')} type="number" min={1} max={100000} value={r.seats ?? ''} onChange={(e) => set({ seats: e.target.value ? Number(e.target.value) : null })} />}
    <Field label={t('Good to know')} value={r.note} onChange={(e) => set({ note: e.target.value })} maxLength={500} />{error && <p className="error" role="alert">{t(error)}</p>}<footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary" disabled={busy}>{t('Save')}</Button></footer></form></Dialog>;
}
