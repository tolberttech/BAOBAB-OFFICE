/** Finding a time for several people. */
import { localTime, moment, weekday, written, wall } from './index.ts';

export type Span = [from: number, to: number];
/** Joins what overlaps or touches, in order. */
export function join(all: Span[]): Span[] { const out: Span[] = []; for (const [a, b] of all.filter(([a, b]) => b > a).toSorted((x, y) => x[0] - y[0])) { const last = out.at(-1); if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); } return out; }
export const meets = (all: Span[], [from, to]: Span) => all.some(([a, b]) => a < to && b > from);

export interface Search { /** Not before this moment. */ from: number; /** How long it takes, in milliseconds. */ long: number; /** The busy times of each person. */ people: Span[][]; zone: string; /** Between these hours of the day. */ hours: [number, number]; /** Days of the week, 0 is Sunday. */ days: number[]; /** How many days to look ahead. */ ahead: number }
/** The best beginnings: first those that suit everybody, then those with the fewest people missing. At most two on one day, so that there is a choice of days. */
export function findTimes(s: Search, most = 5): { at: number; missing: number[] }[] {
  const found: { at: number; missing: number[] }[] = [], first = localTime(s.from, s.zone).slice(0, 10);
  for (let n = 0; n < s.ahead; n++) {
    const day = written(wall(first) + n * 86_400_000, true); if (!s.days.includes(weekday(day))) continue; const close = moment(wall(day) + s.hours[1] * 3_600_000, s.zone), today: typeof found = [];
    for (let h = s.hours[0] * 2; h < s.hours[1] * 2; h++) { const at = moment(wall(day) + h * 1_800_000, s.zone); if (at < s.from || at + s.long > close) continue; today.push({ at, missing: s.people.flatMap((p, i) => (meets(p, [at, at + s.long]) ? [i] : [])) }); }
    // Two of one day should not be nearly the same.
    today.sort((a, b) => a.missing.length - b.missing.length || a.at - b.at); const one = today[0], two = one && today.find((x) => x.missing.length === one.missing.length && Math.abs(x.at - one.at) >= Math.max(s.long, 7_200_000)); if (one) found.push(one); if (two) found.push(two);
  }
  return found.sort((a, b) => a.missing.length - b.missing.length || a.at - b.at).slice(0, most).sort((a, b) => a.missing.length - b.missing.length || a.at - b.at);
}
