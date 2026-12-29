/** Finding a time when everybody is free: the busy times of all people beside each other, and the best times to choose from. */
import './look.css';
import { addDays, daysBetween, localTime, moment, wall } from '@baobab/calendar';
import { findTimes, meets, type Span } from '@baobab/calendar/free';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, messageOf } from '../api.ts';
import { t } from '../i18n.ts';
import { IconButton, toast } from '../ui/kit.tsx';
import { clock, near, shortDay } from './say.ts';
import { here, type CalendarStore, type Guest } from './store.ts';

const HOUR = 3_600_000, DAYS = 30, FIRST = 7, LAST = 20;
export function Free({ store, guests, from, to, not, onPick }: { store: CalendarStore; guests: Guest[]; /** The time that is chosen now. */ from: number; to: number; /** The event itself does not count. */ not: string | null; onPick: (at: number) => void }) {
  const today = localTime(Date.now(), here).slice(0, 10), wanted = localTime(from, here).slice(0, 10), [day, setDay] = useState(wanted), [base, setBase] = useState(wanted > today ? wanted : today), [got, setGot] = useState<{ id: string; shown: boolean; busy: Span[] }[] | null>(null), [error, setError] = useState(''), [weekend, setWeekend] = useState(false), ids = guests.map((g) => g.id).join();
  useEffect(() => setDay(wanted), [wanted]); useEffect(() => { const n = daysBetween(base, day); if (n < 0 || n >= DAYS) setBase(day); }, [day, base]);
  useEffect(() => { let on = true; setError(''); api<{ people: typeof got }>('POST', '/calendars/busy', { people: [store.me.id, ...ids.split(',')], from: moment(base, here), to: moment(addDays(base, DAYS + 1), here), zone: here, not }).then((r) => { if (on) setGot(r.people); }).catch((e) => { if (on) setError(messageOf(e)); }); return () => { on = false; }; }, [store, ids, base, not]);
  const long = Math.max(to - from, 900_000), all = [{ id: store.me.id, name: t('You') }, ...guests].map((p) => ({ ...p, ...(got?.find((g) => g.id === p.id) ?? { shown: false, busy: [] as Span[] }) })), seen = all.filter((p) => p.shown), hidden = all.length - seen.length;
  const best = useMemo(() => (got ? findTimes({ from: Math.max(Date.now(), moment(base, here)), long, people: got.filter((p) => p.shown).map((p) => p.busy), zone: here, hours: [8, 18], days: weekend ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5], ahead: DAYS }) : []), [got, base, long, weekend]);
  const start = moment(wall(day) + FIRST * HOUR, here), end = moment(wall(day) + LAST * HOUR, here), place = ([a, b]: Span) => { const x = Math.max(start, a), y = Math.min(end, b); return { left: `${((x - start) / (end - start)) * 100}%`, width: `${((y - x) / (end - start)) * 100}%` }; }, now: Span = [from, to], inDay = (s: Span) => s[1] > start && s[0] < end;
  const words = (at: number) => { const a = localTime(at, here), n = daysBetween(today, a.slice(0, 10)); return `${n === 0 || n === 1 ? near(a, today) : shortDay(a.slice(0, 10))}, ${clock(a)} – ${clock(localTime(at + long, here))}`; };
  // On a phone it opens below what is in view.
  const box = useRef<HTMLElement>(null), ready = !!got || !!error; useEffect(() => { if (ready) box.current?.scrollIntoView({ block: 'nearest' }); }, [ready]);
  return <section ref={box} className="cal-free" aria-label={t('Find a time')}>
    {error ? <p className="error" role="alert">{t(error)}</p> : !got ? <p className="hint" role="status">{t('Looking at the calendars…')}</p> : <>
      <div className="cal-free-best" role="group" aria-label={t('Good times')}>{best.map((b) => <button type="button" key={b.at} aria-pressed={b.at === from} onClick={() => { onPick(b.at); setDay(localTime(b.at, here).slice(0, 10)); }}><b>{words(b.at)}</b><small data-ok={(!b.missing.length && !hidden) || undefined}>{b.missing.length ? t('Busy: {names}', { names: b.missing.map((i) => all.find((p) => p.id === got.filter((g) => g.shown)[i]?.id)?.name).join(', ') }) : hidden ? t('{n} of {all} are free, of the others it is not known', { n: seen.length, all: all.length }) : t('Everybody is free')}</small></button>)}{!best.length && <p className="hint">{t('Nothing found between 8 and 18 o’clock. Is the event shorter than a working day?')}</p>}</div>
      <header><IconButton label={t('The day before')} disabled={day <= today} onClick={() => setDay(addDays(day, -1))}><ChevronLeft /></IconButton><b aria-live="polite">{near(day, today)}</b><IconButton label={t('The next day')} onClick={() => setDay(addDays(day, 1))}><ChevronRight /></IconButton><label className="check"><input type="checkbox" checked={weekend} onChange={(e) => setWeekend(e.target.checked)} />{t('Also Saturday and Sunday')}</label></header>
      <div className="cal-free-rows"><div aria-hidden="true"><span /><div className="cal-free-hours">{Array.from({ length: LAST - FIRST }, (_, i) => <small key={i}>{i % 2 ? '' : FIRST + i}</small>)}</div></div>
        {all.map((p) => { const busy = p.busy.filter(inDay); return <div key={p.id}><span>{p.name}{p.shown && inDay(now) && meets(p.busy, now) && <em> {t('busy')}</em>}</span>{p.shown ? <div className="cal-free-line" onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(), at = start + Math.floor((((e.clientX - box.left) / box.width) * (end - start)) / 1_800_000) * 1_800_000; onPick(at); }}><span className="sr">{busy.length ? t('Busy: {times}', { times: busy.map(([a, b]) => `${clock(localTime(a, here))} – ${clock(localTime(b, here))}`).join(', ') }) : t('Free all day')}</span>{busy.map((b) => <i key={b[0]} style={place(b)} />)}{inDay(now) && <u style={place(now)} />}</div> : <small className="hint">{t('Does not show when they are busy')}</small>}</div>; })}</div></>}
    <label className="forms-switch"><input type="checkbox" checked={store.showsBusy} onChange={(e) => void store.showBusy(e.target.checked).catch((x) => toast(messageOf(x), { error: true }))} /><span>{t('People in my teams can see when I am busy')}<small>{t('Never with what, where or with whom.')}</small></span></label>
  </section>;
}
