/** Rooms and things of the organisation: choosing them for an event, and a day of all of them beside each other. */
import './look.css';
import { addDays, localTime, moment, wall, wrong, type Fields } from '@baobab/calendar';
import { ChevronLeft, ChevronRight, DoorOpen, Package, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, messageOf } from '../api.ts';
import { t } from '../i18n.ts';
import { Button, Dialog, IconButton } from '../ui/kit.tsx';
import { clock, dayWords, near } from './say.ts';
import { here, today, type Booked } from './store.ts';

interface Room { id: string; name: string; kind: 'room' | 'thing'; place: string; seats: number | null; note: string }
type Free = Room & { days: number; missing: string[]; who: string | null };
const HOUR = 3_600_000, FIRST = 7, LAST = 20;
export const RoomIcon = ({ kind }: { kind: Room['kind'] }) => (kind === 'room' ? <DoorOpen /> : <Package />);
const facts = (r: Room) => [r.place, r.seats && (r.seats === 1 ? t('1 seat') : t('{n} seats', { n: r.seats })), r.note].filter(Boolean).join(' · ');
const nobody = () => t('somebody');
/** What is wrong with a room at the time of an event, or nothing. */
export function trouble(r: { days: number; missing: string[]; who?: string | null }): string | null {
  if (!r.missing.length) return null; if (r.days === 1) return r.who === undefined ? t('Taken at this time') : t('Taken by {name}', { name: r.who ?? nobody() });
  const day = dayWords(r.missing[0]!.slice(0, 10)); return r.missing.length >= r.days ? t('Taken on all days') : r.missing.length === 1 ? t('Taken on {day}', { day }) : t('Taken on {n} days, first on {day}', { n: r.missing.length, day });
}

/** Asks which rooms are free whenever the time of the event changes. */
export function useFree(f: Fields, not: string | null, on: boolean): { rooms: Free[] | null; error: string } {
  const [rooms, setRooms] = useState<Free[] | null>(null), [error, setError] = useState(''), { title: _t, place: _p, notes: _n, ...rest } = f, key = JSON.stringify(rest);
  useEffect(() => {
    if (!on || wrong(f)) return; let live = true; const timer = setTimeout(() => { api<{ rooms: Free[] }>('POST', '/rooms/free', { ...rest, title: '', place: '', notes: '', not }).then((r) => { if (live) { setRooms(r.rooms); setError(''); } }).catch((e) => { if (live) { setRooms(null); setError(messageOf(e)); } }); }, 250); return () => { live = false; clearTimeout(timer); };
  }, [key, not, on]); return { rooms, error };
}
export function RoomPick({ look, chosen, people, onChange }: { look: ReturnType<typeof useFree>; chosen: Booked[]; /** How many must fit in. */ people: number; onChange: (all: Booked[]) => void }) {
  const [q, setQ] = useState(''), box = useRef<HTMLElement>(null), { rooms, error } = look, ready = !!rooms || !!error; useEffect(() => { if (ready) box.current?.scrollIntoView({ block: 'nearest' }); }, [ready]);
  // What is free and large enough comes first, the smallest of these before the others.
  const rank = (r: Free) => (r.missing.length >= r.days ? 2e9 : r.missing.length ? 1e9 : 0) + (r.seats === null ? 5e5 : r.seats < people ? 1e6 - r.seats : r.seats), list = useMemo(() => (rooms ?? []).filter((r) => `${r.name} ${r.place} ${r.note}`.toLowerCase().includes(q.trim().toLowerCase())).toSorted((a, b) => (a.kind === b.kind ? rank(a) - rank(b) : a.kind === 'room' ? -1 : 1)), [rooms, q, people]);
  return <section ref={box} className="cal-free cal-rooms" aria-label={t('Rooms and things')}>
    {error ? <p className="error" role="alert">{t(error)}</p> : !rooms ? <p className="hint" role="status">{t('Looking at the rooms…')}</p> : <>
      {rooms.length > 8 && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Find a room')} placeholder={t('Find a room')} />}
      <ul>{list.map((r) => { const has = chosen.some((c) => c.id === r.id), bad = trouble(r), full = r.missing.length >= r.days; return <li key={r.id}><label data-off={(full && !has) || undefined}><input type="checkbox" checked={has} disabled={full && !has} onChange={(e) => onChange(e.target.checked ? [...chosen, { id: r.id, name: r.name, kind: r.kind, missing: [] }] : chosen.filter((c) => c.id !== r.id))} /><RoomIcon kind={r.kind} /><span><b>{r.name}</b><small>{facts(r)}</small></span><em data-ok={!bad || undefined}>{bad ?? (r.seats !== null && r.seats < people ? t('Free, but small for {n} people', { n: people }) : t('Free'))}</em></label></li>; })}</ul>{!list.length && <p className="hint">{t('Nothing has these words.')}</p>}</>}
  </section>;
}
/** The rooms of an event that is being written. */
export function Chosen({ look, chosen, onChange }: { look: ReturnType<typeof useFree>; chosen: Booked[]; onChange: (all: Booked[]) => void }) {
  return <ul className="cal-chosen" aria-label={t('Booked')}>{chosen.map((c) => { const now = look.rooms?.find((r) => r.id === c.id), bad = now && trouble(now); return <li key={c.id} data-bad={!!bad || undefined}><RoomIcon kind={c.kind} /><span>{c.name}{bad && <small>{bad}</small>}</span><IconButton label={t('Take {name} away', { name: c.name })} onClick={() => onChange(chosen.filter((x) => x.id !== c.id))}><X /></IconButton></li>; })}</ul>;
}

/** All rooms on one day. A press on a free time begins an event there. */
export function RoomDay({ day: first, onClose, onPick }: { day: string; onClose: () => void; onPick: (start: string, room: Booked) => void }) {
  const now = today(), [day, setDay] = useState(first < now ? now : first), [got, setGot] = useState<{ day: string; rooms: (Room & { taken: { from: number; to: number; who: string | null; mine: boolean }[] })[] } | null>(null), [error, setError] = useState('');
  useEffect(() => { let on = true; setError(''); api<{ rooms: NonNullable<typeof got>['rooms'] }>('GET', `/rooms/times?from=${moment(day, here)}&to=${moment(addDays(day, 1), here)}`).then((r) => { if (on) setGot({ day, rooms: r.rooms }); }).catch((e) => { if (on) setError(messageOf(e)); }); return () => { on = false; }; }, [day]);
  const start = moment(wall(day) + FIRST * HOUR, here), end = moment(wall(day) + LAST * HOUR, here), at = (x: number) => clock(localTime(x, here)), long = (b: { from: number; to: number }) => (b.from <= moment(day, here) && b.to >= moment(addDays(day, 1), here) ? t('all day') : `${at(b.from)} – ${at(b.to)}`), rooms = got?.day === day ? got.rooms : null;
  /** The first whole or half hour from now on, or from 8 o'clock, at which the room is free for an hour. */
  const next = (taken: { from: number; to: number }[]) => { const least = Math.max(moment(wall(day) + 8 * HOUR, here), Math.ceil(Date.now() / 1_800_000) * 1_800_000); for (let x = least; x < end; x += 1_800_000) if (!taken.some((b) => b.from < x + HOUR && b.to > x)) return x; return least; };
  const pick = (r: Room, x: number) => onPick(localTime(x, here), { id: r.id, name: r.name, kind: r.kind, missing: [] });
  return <Dialog title={t('Rooms and things')} onClose={onClose} wide><div className="cal-free cal-roomday"><header><IconButton label={t('The day before')} disabled={day <= now} onClick={() => setDay(addDays(day, -1))}><ChevronLeft /></IconButton><b aria-live="polite">{near(day, now)}</b><IconButton label={t('The next day')} onClick={() => setDay(addDays(day, 1))}><ChevronRight /></IconButton><label className="field"><span className="sr">{t('Go to a day')}</span><input type="date" value={day} min={now} onChange={(e) => { if (e.target.value >= now) setDay(e.target.value); }} /></label></header>
    {error ? <p className="error" role="alert">{t(error)}</p> : !rooms ? <p className="hint" role="status">{t('Looking at the rooms…')}</p> : <div className="cal-free-rows"><div aria-hidden="true"><span /><div className="cal-free-hours">{Array.from({ length: LAST - FIRST }, (_, i) => <small key={i}>{i % 2 ? '' : FIRST + i}</small>)}</div><span /></div>
      {rooms.map((r) => <div key={r.id} role="group" aria-label={r.name}><span title={facts(r) || undefined}><b>{r.name}</b>{facts(r) && <small>{facts(r)}</small>}</span><div className="cal-free-line" onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(), x = start + Math.floor((((e.clientX - box.left) / box.width) * (end - start)) / 1_800_000) * 1_800_000; if (!r.taken.some((b) => b.from < x + 1_800_000 && b.to > x)) pick(r, x); }}>
        <span className="sr">{r.taken.length ? r.taken.map((b) => `${long(b)}: ${b.mine ? t('you') : b.who ?? nobody()}`).join(', ') : t('Free all day')}</span>{r.taken.filter((b) => b.to > start && b.from < end).map((b) => { const x = Math.max(start, b.from), y = Math.min(end, b.to), who = b.mine ? t('You') : b.who ?? nobody(); return <i key={b.from} data-mine={b.mine || undefined} aria-hidden="true" title={`${who}, ${long(b)}`} style={{ left: `${((x - start) / (end - start)) * 100}%`, width: `${((y - x) / (end - start)) * 100}%` }}>{who}</i>; })}</div>
        <Button icon={<Plus />} onClick={() => pick(r, next(r.taken))}>{t('Reserve')}<span className="sr"> {r.name}</span></Button></div>)}</div>}
    <p className="hint">{t('Press a free time to book it. Others see that you have the room, not what for.')}</p></div></Dialog>;
}
