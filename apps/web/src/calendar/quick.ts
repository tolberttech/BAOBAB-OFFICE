/** Reads a line such as "Lunch with Esi tomorrow 12:30 for 2 hours at Mama Ruth". English words only. The result is shown before anything is kept. */
import { addDays, wall, weekday, written, type Rule } from '@baobab/calendar';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const D = '(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?)', M = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)', T = '(\\d{1,2})(?:[:.](\\d\\d))?\\s*(am|pm|a\\.m\\.|p\\.m\\.|h)?';
export interface Quick { title: string; place: string; allDay: boolean; start: string; end: string; rule: Rule | null }
const which = (list: string[], s: string) => list.findIndex((x) => x.startsWith(s.toLowerCase().slice(0, 3)));
const minutes = (h: string, m: string | undefined, half: string | undefined): number | null => { let n = +h; const p = half?.[0]?.toLowerCase(); if (p === 'p' && n < 12) n += 12; if (p === 'a' && n === 12) n = 0; const all = n * 60 + +(m ?? 0); return n > 23 || +(m ?? 0) > 59 || ((p === 'a' || p === 'p') && +h > 12) ? null : all; };

/** `now` is the written time on the clock of this person. */
export function readQuick(line: string, now: string): Quick | null {
  let s = ` ${line.trim()} `; const today = now.slice(0, 10), take = (re: string): RegExpExecArray | null => { const m = new RegExp(`(?<=\\s)${re}(?=[\\s,.;])`, 'i').exec(s); if (m) s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`; return m; }; let day: string | null = null, rule: Rule | null = null, at: number | null = null, long: number | null = null, m;
  if ((m = take(`every\\s+${D}`))) { const d = which(DAYS, m[1]!); day = addDays(today, (d - weekday(today) + 7) % 7); rule = { every: 'week', step: 1, days: [d] }; } else if (take('every\\s+weekday')) { const w = weekday(today); day = addDays(today, w === 6 ? 2 : w === 0 ? 1 : 0); rule = { every: 'week', step: 1, days: [1, 2, 3, 4, 5] }; } else if ((m = take('(?:every\\s+(day|week|month|year)|(daily|weekly|monthly|yearly))'))) { const w = (m[1] ?? m[2])!.toLowerCase(), every = w.startsWith('da') ? 'day' : w.startsWith('w') ? 'week' : w.startsWith('m') ? 'month' : 'year'; rule = { every, step: 1 }; }
  if ((m = take('(\\d{4}-\\d\\d-\\d\\d)')) && written(wall(m[1]!), true) === m[1]) day = m[1]!;
  else if ((m = take(`(?:on\\s+)?(?:(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${M}|${M}\\s+(\\d{1,2})(?:st|nd|rd|th)?)(?:,?\\s+(\\d{4}))?`))) { const month = which(MONTHS, (m[2] ?? m[3])!), n = +(m[1] ?? m[4])!, on = (y: number) => written(Date.UTC(y, month, n), true), y = +(m[5] ?? today.slice(0, 4)), d = on(y); if (+d.slice(8) !== n) return null; day = !m[5] && d < today ? on(y + 1) : d; }
  else if (take('(?:the\\s+)?day\\s+after\\s+tomorrow')) day = addDays(today, 2); else if (take('tomorrow')) day = addDays(today, 1); else if (take('today')) day = today; else if ((m = take('in\\s+(\\d{1,3})\\s+(days?|weeks?)'))) day = addDays(today, +m[1]! * (m[2]![0]!.toLowerCase() === 'w' ? 7 : 1));
  else if (!rule?.days && (m = take(`(?:(next|this|on)\\s+)?${D}`))) { const n = (which(DAYS, m[2]!) - weekday(today) + 7) % 7; day = addDays(today, n || (m[1]?.toLowerCase() === 'this' ? 0 : 7)); }
  if ((m = take('for\\s+(\\d{1,3}(?:[.,]\\d)?|an?|half\\s+an)\\s*(hours?|hrs?|h|minutes?|mins?|m)'))) { const n = /half/i.test(m[1]!) ? 0.5 : /^a/i.test(m[1]!) ? 1 : +m[1]!.replace(',', '.'); long = Math.round(n * (/^h/i.test(m[2]!) ? 60 : 1)); }
  const night = take('tonight'); if (night) day ??= today;
  if ((m = take(`(?:from\\s+|at\\s+)?${T}\\s*(?:-|–|to|until|till)\\s*${T}`)) && (m[2] || m[3] || m[5] || m[6])) { const b = minutes(m[4]!, m[5], m[6]), a = minutes(m[1]!, m[2], m[3] ?? (m[6] && +m[1]! < 12 && +m[1]! <= +m[4]! && +m[4]! !== 12 ? m[6] : undefined)); if (a === null || b === null) return null; at = a; long = b > a ? b - a : b - a + 1440; }
  else if (take('(?:at\\s+)?noon')) at = 720; else if (take('(?:at\\s+)?midnight')) at = 0;
  else if ((m = take('at\\s+(\\d{1,2})(?:[:.](\\d\\d))?\\s*(am|pm|a\\.m\\.|p\\.m\\.|h)?')) ?? (m = take('(\\d{1,2}):(\\d\\d)\\s*(am|pm)?')) ?? (m = take('(\\d{1,2})()\\s*(am|pm)'))) { at = minutes(m[1]!, m[2] || undefined, m[3]); if (at === null) return null; if (!m[2] && !m[3] && ((at >= 60 && at < 420) || (night && at < 720))) at += 720; }
  if (day === null && at === null && !rule) return null; if (night && at === null) at = 1140;
  // A time that is over today means tomorrow.
  day ??= at !== null && at <= Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16)) ? addDays(today, 1) : today; let place = ''; if ((m = /\s(?:at|in)\s+([A-Z0-9].*?)\s*$/.exec(s))) { place = m[1]!; s = s.slice(0, m.index); }
  const title = s.replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1').replace(/^[\s,.;-]+|[\s,;-]+$/g, '').replace(/\s+(on|at|from|the)$/i, ''); if (at === null) return { title, place, allDay: true, start: day, end: addDays(day, 1), rule }; const start = wall(day) + at * 60_000; return { title, place, allDay: false, start: written(start), end: written(start + (long ?? 60) * 60_000), rule };
}
