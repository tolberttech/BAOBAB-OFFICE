/** Times and rules in words. Written times are formatted as they stand, so no zone can move them. */
import { addDays, daysBetween, offset, wall, weekday, type Fields, type Rule } from '@baobab/calendar';
import { locale, t } from '../i18n.ts';

const made = new Map<string, Intl.DateTimeFormat>();
export function say(local: string, o: Intl.DateTimeFormatOptions): string { const key = JSON.stringify(o); let f = made.get(key); if (!f) made.set(key, (f = new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' }))); return f.format(wall(local)); }
export const dayWords = (d: string, year = false) => say(d, { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
export const shortDay = (d: string) => say(d, { weekday: 'short', day: 'numeric', month: 'short' });
export const clock = (local: string) => say(local, { hour: 'numeric', minute: '2-digit' });
export const hour = (local: string) => (local.endsWith(':00') ? say(local, { hour: 'numeric' }) : clock(local));
export const dayName = (n: number, long = false) => say(addDays('2027-01-03', n), { weekday: long ? 'long' : 'short' });
/** "Today", "Tomorrow" or the day. */
export const near = (d: string, today: string) => { const n = daysBetween(today, d); return n === 0 ? t('Today') : n === 1 ? t('Tomorrow') : n === -1 ? t('Yesterday') : dayWords(d, d.slice(0, 4) !== today.slice(0, 4)); };
export function timeWords(o: { start: string; end: string; allDay: boolean }): string {
  const a = o.start.slice(0, 10), b = o.allDay ? addDays(o.end, -1) : o.end.slice(0, 10); if (o.allDay) return a === b ? dayWords(a, true) : `${shortDay(a)} – ${shortDay(b)}`;
  return a === b ? (o.start === o.end ? `${dayWords(a, true)}, ${clock(o.start)}` : `${dayWords(a, true)}, ${clock(o.start)} – ${clock(o.end)}`) : `${shortDay(a)}, ${clock(o.start)} – ${shortDay(b)}, ${clock(o.end)}`;
}
const nth = (n: number, day: string) => (n === 1 ? t('the first {day}', { day }) : n === 2 ? t('the second {day}', { day }) : n === 3 ? t('the third {day}', { day }) : n === 4 ? t('the fourth {day}', { day }) : t('the last {day}', { day }));
export function ruleWords(r: Rule, start: string): string {
  const wd = weekday(start), days = [...new Set([...(r.days ?? []), wd])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)), work = days.join() === '1,2,3,4,5', date = say(start, { day: 'numeric', month: 'long' }); let s: string;
  if (r.every === 'day') s = r.step === 1 ? t('Every day') : t('Every {n} days', { n: r.step }); else if (r.every === 'week') { const on = days.length === 7 ? '' : work ? t('Monday to Friday') : days.map((d) => dayName(d, days.length < 3)).join(', '); s = r.step === 1 ? (days.length === 7 ? t('Every day') : work ? t('Every weekday, Monday to Friday') : t('Every week on {days}', { days: on })) : t('Every {n} weeks on {days}', { n: r.step, days: on || t('all days') }); }
  else if (r.every === 'month') { const on = r.nth ? nth(r.nth, dayName(wd, true)) : t('day {n}', { n: Number(start.slice(8, 10)) }); s = r.step === 1 ? t('Every month on {on}', { on }) : r.step === 12 ? t('Every year on {on} of {month}', { on, month: say(start, { month: 'long' }) }) : t('Every {n} months on {on}', { n: r.step, on }); } else s = r.step === 1 ? t('Every year on {date}', { date }) : t('Every {n} years on {date}', { n: r.step, date });
  return r.count ? `${s}, ${r.count === 1 ? t('once') : t('{n} times', { n: r.count })}` : r.until ? `${s}, ${t('until {day}', { day: say(r.until, { day: 'numeric', month: 'long', year: 'numeric' }) })}` : s;
}
/** Which of its kind in the month a day is: the first to fourth, or the last. */
export const nthOf = (d: string): number => { const n = Math.ceil(Number(d.slice(8, 10)) / 7); return n > 4 ? -1 : n; };
export const lastOf = (d: string): boolean => addDays(d, 7).slice(5, 7) !== d.slice(5, 7);
export function remindWords(m: number, allDay: boolean): string {
  if (allDay) { const at = -m, day = Math.floor(at / 1440), time = clock(`2027-01-01T${String(Math.floor((at - day * 1440) / 60)).padStart(2, '0')}:${String((at - day * 1440) % 60).padStart(2, '0')}`); return day === 0 ? t('On the day at {time}', { time }) : day === -1 ? t('The day before at {time}', { time }) : t('{n} days before at {time}', { n: -day, time }); }
  return m <= 0 ? t('When it begins') : m % 10080 === 0 ? (m === 10080 ? t('1 week before') : t('{n} weeks before', { n: m / 10080 })) : m % 1440 === 0 ? (m === 1440 ? t('1 day before') : t('{n} days before', { n: m / 1440 })) : m % 60 === 0 ? (m === 60 ? t('1 hour before') : t('{n} hours before', { n: m / 60 })) : t('{n} minutes before', { n: m });
}
/** How long until it begins, for a reminder. */
export const untilWords = (ms: number) => { const m = Math.round(ms / 60_000); return m < -1 ? t('Began {n} minutes ago', { n: -m }) : m < 1 ? t('Begins now') : m === 1 ? t('In 1 minute') : m < 60 ? t('In {n} minutes', { n: m }) : m < 1440 ? (Math.round(m / 60) === 1 ? t('In 1 hour') : t('In {n} hours', { n: Math.round(m / 60) })) : Math.round(m / 1440) === 1 ? t('In 1 day') : t('In {n} days', { n: Math.round(m / 1440) }); };
export const zoneName = (z: string) => z.split('/').at(-1)!.replaceAll('_', ' ');
export const zoneWords = (z: string, at = Date.now()) => { const m = offset(at, z) / 60_000, a = Math.abs(m); return `${zoneName(z)} (GMT${m < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, '0')}` : ''})`; };
export const blank = (start: string, end: string, allDay: boolean, zone: string): Fields => ({ title: '', place: '', notes: '', allDay, start, end, zone, rule: null, changes: {}, remind: allDay ? [] : [10], busy: !allDay, chat: null });
