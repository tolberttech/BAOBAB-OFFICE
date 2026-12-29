/** Looks ahead along a line that has a level, a slope and seasons (exponential smoothing, "AAA"), and other functions that came late. */
import { each, FUNCTIONS, normalInv, num, PLACES, single, toNumber, toText, whole, each1, type Arg } from '../functions.ts';
import { NEVER } from '../arrays.ts';
import { err, fromSerial, isError, serial } from '../values.ts';

const need = (ok: boolean) => { if (!ok) throw err('#NUM!'); };
interface Series { /** The time so many steps after the first point. */ timeOf: (n: number) => number; y: number[]; /** The time as a count of steps from the first point. */ stepOf: (t: number) => number; step: number }

/** Puts the points in order, one for each step of time. */
function series(values: Arg, times: Arg, fill: number, how: number): Series {
  const v = [...each(values)], t = [...each(times)]; if (v.length !== t.length) throw err('#N/A'); need((fill === 0 || fill === 1) && how >= 1 && how <= 7);
  const at = new Map<number, number[]>(); v.forEach((x, i) => { const w = t[i]!; if (isError(x)) throw x; if (isError(w)) throw w; if (w === null && x === null) return; const n = toNumber(w!), y = x === null || x === '' ? null : toNumber(x); const l = at.get(n) ?? []; if (y !== null) l.push(y); at.set(n, l); });
  const days = [...at.keys()].sort((a, b) => a - b); need(days.length > 1);
  const one = (l: number[]): number => { if (!l.length) return NaN; const s = [...l].sort((a, b) => a - b), all = l.reduce((a, b) => a + b, 0), m = s.length >> 1; return how === 1 ? all / l.length : how === 2 || how === 3 ? l.length : how === 4 ? s.at(-1)! : how === 5 ? (s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) : how === 6 ? s[0]! : all; };
  // Dates on the same day of every month, or every quarter or year, are a month apart although months are not equally long.
  const whole_ = days.every((d) => Number.isInteger(d) && d >= 1 && d < 2_958_466), dates = whole_ ? days.map(fromSerial) : [], near = days.slice(1).reduce((m, d, i) => Math.min(m, d - days[i]!), Infinity), ends = dates.every((d) => fromSerial(serial(d.y, d.m, d.d) + 1).d === 1), monthly = whole_ && near >= 28 && (ends || dates.every((d) => d.d === dates[0]!.d));
  const month = (n: number) => { const d = fromSerial(Math.floor(n)), last = fromSerial(serial(d.y + (d.m === 12 ? 1 : 0), (d.m % 12) + 1, 1) - 1).d; return d.y * 12 + d.m + (ends ? (d.d === last ? 0 : d.d / last - 1) : (d.d - dates[0]!.d) / last); };
  const place = monthly ? month : (n: number) => n, from = place(days[0]!), step = days.slice(1).reduce((m, d, i) => Math.min(m, place(d) - place(days[i]!)), Infinity), stepOf = (n: number) => (place(n) - from) / step, spots = days.map(stepOf);
  need(spots.every((s) => Math.abs(s - Math.round(s)) < 0.01 * Math.max(1, s / 10)) || !monthly); const length = Math.round(spots.at(-1)!) + 1; need(length <= 20_000); const y = new Array<number>(length).fill(NaN); days.forEach((d, i) => { y[Math.round(spots[i]!)] = one(at.get(d)!); });
  const gaps = y.filter(Number.isNaN).length; need(gaps <= length * 0.3); if (gaps) { let last = -1; for (let i = 0; i < length; i++) if (!Number.isNaN(y[i]!)) { for (let k = last + 1; k < i; k++) y[k] = !fill ? 0 : last < 0 ? y[i]! : y[last]! + ((y[i]! - y[last]!) * (k - last)) / (i - last); last = i; } for (let k = last + 1; k < length; k++) y[k] = fill ? y[last]! : 0; }
  const timeOf = (n: number) => {
    if (!monthly) return days[0]! + n * step;
    const first = dates[0]!, k = first.y * 12 + first.m - 1 + Math.round(n * step), year = Math.floor(k / 12), m = (k % 12) + 1, last = fromSerial(serial(m === 12 ? year + 1 : year, (m % 12) + 1, 1) - 1).d; return serial(year, m, ends ? last : Math.min(first.d, last));
  };
  return { y, stepOf, step, timeOf };
}
/** How many points a season lasts, found from how much the line is like itself later on; 1 when it has none. */
function seasonOf(y: number[]): number {
  const n = y.length; if (n < 6) return 1; const mx = (n - 1) / 2, my = y.reduce((a, b) => a + b, 0) / n; let xy = 0, xx = 0; for (let i = 0; i < n; i++) { xy += (i - mx) * (y[i]! - my); xx += (i - mx) ** 2; } const slope = xy / xx, rest = y.map((v, i) => v - my - slope * (i - mx)), power = rest.reduce((a, b) => a + b * b, 0);
  if (power <= 1e-18 * n * (1 + my * my)) return 1; const like: number[] = [1]; for (let k = 1; k <= Math.min(n >> 1, 8760); k++) { let s = 0; for (let i = k; i < n; i++) s += rest[i]! * rest[i - k]!; like.push((s / power) * (n / (n - k))); }
  const tops: number[] = []; for (let k = 2; k < like.length; k++) if (like[k]! > like[k - 1]! && like[k]! >= (like[k + 1] ?? -1)) tops.push(k); const best = tops.reduce((m, k) => Math.max(m, like[k]!), 0); if (best < Math.max(0.3, 2 / Math.sqrt(n))) return 1; return tops.find((k) => like[k]! >= best * 0.9) ?? 1;
}
interface Fit { alpha: number; beta: number; gamma: number; level: number; slope: number; season: number[]; m: number; n: number; errors: number[] }
function run(y: number[], m: number, a: number, b: number, g: number): Fit {
  const n = y.length, cycles = Math.floor(n / m), mean = (k: number) => y.slice(k * m, (k + 1) * m).reduce((p, q) => p + q, 0) / m, season = new Array<number>(m).fill(0); let slope: number, level: number;
  if (m > 1) { slope = (mean(cycles - 1) - mean(0)) / ((cycles - 1) * m); for (let k = 0; k < cycles; k++) { const c = mean(k); for (let i = 0; i < m; i++) season[i]! += (y[k * m + i]! - c - slope * (i - (m - 1) / 2)) / cycles; } level = mean(0) - slope * ((m + 1) / 2); }
  else { const k = Math.min(n, 10), mx = (k - 1) / 2, my = y.slice(0, k).reduce((p, q) => p + q, 0) / k; let xy = 0, xx = 0; for (let i = 0; i < k; i++) { xy += (i - mx) * (y[i]! - my); xx += (i - mx) ** 2; } slope = xy / xx; level = my - slope * (mx + 1); }
  const errors: number[] = []; for (let i = 0; i < n; i++) { const s = season[i % m]!, e = y[i]! - level - slope - s; errors.push(e); level += slope + a * e; slope += a * b * e; season[i % m] = s + (m > 1 ? g * (1 - a) * e : 0); }
  return { alpha: a, beta: b, gamma: m > 1 ? g : 0, level, slope, season, m, n, errors };
}
/** A forecast sheet asks about the same points again and again, so the last answers are kept. */
const known: { y: number[]; m: number; fit: Fit }[] = [];
function fit(y: number[], m: number): Fit {
  const old = known.find((k) => k.m === m && k.y.length === y.length && k.y.every((v, i) => v === y[i])); if (old) return old.fit;
  const f = search(y, m); known.unshift({ y, m, fit: f }); known.length = Math.min(known.length, 8); return f;
}
/** The three weights that miss the known points by the least. */
function search(y: number[], m: number): Fit {
  const cost = (p: number[]) => run(y, m, p[0]!, p[1]!, p[2]!).errors.reduce((s, e) => s + e * e, 0), marks = y.length > 3000 ? [0.1, 0.5] : [0.001, 0.1, 0.3, 0.6, 0.9]; let best = [0.1, 0.1, 0.1], least = Infinity;
  for (const a of marks) for (const b of marks) for (const g of m > 1 ? marks : [0]) { const c = cost([a, b, g]); if (c < least * (1 - 1e-12)) { least = c; best = [a, b, g]; } }
  for (let by = 0.1; by > 5e-4; ) { let moved = false; for (let i = 0; i < (m > 1 ? 3 : 2); i++) for (const d of [by, -by]) { const p = [...best]; p[i] = Math.min(0.999, Math.max(0.001, p[i]! + d)); const c = cost(p); if (c < least * (1 - 1e-9)) { least = c; best = p; moved = true; } } if (!moved) by /= 2; }
  return run(y, m, best[0]!, best[1]!, best[2]!);
}
const seasonFor = (y: number[], wish: number): number => { need(wish >= 0 && wish <= 8760); wish = Math.trunc(wish); if (wish === 0) return 1; const m = wish === 1 ? seasonOf(y) : wish; if (m > 1 && y.length < 2 * m) { need(wish === 1); return 1; } return m; };
/** The times that come next. */
export const goingOn = (values: Arg, times: Arg, steps: number): number[] => { const s = series(values, times, 1, 1); return Array.from({ length: steps }, (_, i) => s.timeOf(s.y.length + i)); };
const optional = (a: Arg | undefined, usual: number) => (a === undefined || a === null ? usual : Math.trunc(num(a)));
const ahead = (s: Series, target: number) => { const h = s.stepOf(target) - (s.y.length - 1); need(h > -s.y.length); return h; };
/** What is expected so many steps after the last point. Between two steps it is on the line between them. */
const expected = (f: Fit, h: number): number => { const at = (k: number) => f.level + f.slope * k + f.season[(f.n - 1 + k) % f.m]!, low = Math.floor(h), part = h - low; return part < 1e-6 ? at(low) : at(low) * (1 - part) + at(low + 1) * part; };
whole('FORECAST.ETS', 'target_time, values, times, season, fill_gaps, same_time', 3, 6, ([t, v, w, m, c, a]) => {
  const s = series(v!, w!, optional(c, 1), optional(a, 1)), h = ahead(s, num(t)), k = seasonFor(s.y, optional(m, 1)); if (h > 0.001) return expected(fit(s.y, k), h);
  // A time that is already known: what the line up to there would have said.
  const at = Math.max(0, Math.min(s.y.length - 1, Math.round(h + s.y.length - 1))), f = fit(s.y, k); return s.y[at]! - f.errors[at]!;
});
whole('FORECAST.ETS.CONFINT', 'target_time, values, times, sure, season, fill_gaps, same_time', 3, 7, ([t, v, w, p, m, c, a]) => {
  const sure = p === undefined || p === null ? 0.95 : num(p); need(sure > 0 && sure < 1); const s = series(v!, w!, optional(c, 1), optional(a, 1)), h = ahead(s, num(t)); need(h > 0); const f = fit(s.y, seasonFor(s.y, optional(m, 1))), error = f.errors.reduce((x, e) => x + e * e, 0) / Math.max(1, f.n - 1);
  let grown = 1; for (let j = 1; j < Math.ceil(h - 1e-6); j++) grown += (f.alpha * (1 + j * f.beta) + (f.m > 1 && j % f.m === 0 ? f.gamma * (1 - f.alpha) : 0)) ** 2; return normalInv((1 + sure) / 2) * Math.sqrt(error * grown);
});
whole('FORECAST.ETS.SEASONALITY', 'values, times, fill_gaps, same_time', 2, 4, ([v, w, c, a]) => seasonFor(series(v!, w!, optional(c, 1), optional(a, 1)).y, 1));
whole('FORECAST.ETS.STAT', 'values, times, what, season, fill_gaps, same_time', 3, 6, ([v, w, k, m, c, a]) => {
  const s = series(v!, w!, optional(c, 1), optional(a, 1)), f = fit(s.y, seasonFor(s.y, optional(m, 1))), mean = (n: number[]) => n.reduce((x, e) => x + e, 0) / n.length, far = mean(f.errors.map(Math.abs));
  switch (Math.trunc(num(k))) { case 1: return f.alpha; case 2: return f.beta; case 3: return f.gamma; case 4: { const plain = mean(s.y.slice(f.m).map((y, i) => Math.abs(y - s.y[i]!))); if (!plain) throw err('#DIV/0!'); return far / plain; } case 5: return mean(f.errors.map((e, i) => { const y = Math.abs(s.y[i]!) + Math.abs(s.y[i]! - e); return y ? (2 * Math.abs(e)) / y : 0; })); case 6: return far; case 7: return Math.sqrt(mean(f.errors.map((e) => e * e))); case 8: return s.step; default: throw err('#NUM!'); }
});
for (const n of ['FORECAST.ETS', 'FORECAST.ETS.CONFINT', 'FORECAST.ETS.SEASONALITY', 'FORECAST.ETS.STAT']) NEVER.add(n);

// Letters
const HALF = 'ｧｱｨｲｩｳｪｴｫｵｶｶﾞｷｷﾞｸｸﾞｹｹﾞｺｺﾞｻｻﾞｼｼﾞｽｽﾞｾｾﾞｿｿﾞﾀﾀﾞﾁﾁﾞｯﾂﾂﾞﾃﾃﾞﾄﾄﾞﾅﾆﾇﾈﾉﾊﾊﾞﾊﾟﾋﾋﾞﾋﾟﾌﾌﾞﾌﾟﾍﾍﾞﾍﾟﾎﾎﾞﾎﾟﾏﾐﾑﾒﾓｬﾔｭﾕｮﾖﾗﾘﾙﾚﾛヮﾜヰヱｦﾝｳﾞ'.match(/.[ﾞﾟ]?/gu)!, SIGNS: Record<string, string> = { '　': ' ', '。': '｡', '「': '｢', '」': '｣', '、': '､', '・': '･', 'ー': 'ｰ', '゛': 'ﾞ', '゜': 'ﾟ', '￥': '\\', '’': "'", '”': '"' };
each1('ASC', 'text', 1, 1, (v) => [...toText(v!)].map((ch) => { const c = ch.codePointAt(0)!; return SIGNS[ch] ?? (c >= 0xff01 && c <= 0xff5e ? String.fromCharCode(c - 0xfee0) : c >= 0x30a1 && c <= 0x30f4 ? HALF[c - 0x30a1]! : ch); }).join(''));
const WIDE = new Map([...Object.entries(SIGNS).filter(([w]) => !'’”￥'.includes(w)).map(([w, h]) => [h, w] as const), ...HALF.map((h, i) => [h, String.fromCharCode(0x30a1 + i)] as const).filter(([h]) => !/[ヮヰヱ]/.test(h))]);
for (const n of ['DBCS', 'JIS']) each1(n, 'text', 1, 1, (v) => (toText(v!).match(/.[ﾞﾟ]|./gsu) ?? []).flatMap((x) => (x.length > 1 && !WIDE.has(x) ? [...x] : [x])).map((x) => WIDE.get(x) ?? (x.length === 1 && x >= '!' && x <= '~' ? String.fromCharCode(x.charCodeAt(0) + 0xfee0) : x)).join(''));
const DIGITS = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'], TENS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
const thai = (n: string): string => { n = n.replace(/^0+/, ''); if (n.length > 6) return `${thai(n.slice(0, -6))}ล้าน${thai(n.slice(-6))}`; return [...n].map((d, i) => { const p = n.length - 1 - i; return d === '0' ? '' : p === 1 ? `${d === '1' ? '' : d === '2' ? 'ยี่' : DIGITS[Number(d)]}สิบ` : p === 0 && d === '1' && n.length > 1 ? 'เอ็ด' : DIGITS[Number(d)]! + TENS[p]!; }).join(''); };
each1('BAHTTEXT', 'number', 1, 1, (v) => { const n = toNumber(v!); need(Math.abs(n) < 1e15); const [baht, satang] = (Math.round(Math.abs(n) * 100 + 1e-9) / 100).toFixed(2).split('.') as [string, string], some = Number(satang) > 0, whole_ = Number(baht) > 0; return `${n < 0 && (whole_ || some) ? 'ลบ' : ''}${whole_ ? `${thai(baht)}บาท` : some ? '' : 'ศูนย์บาท'}${some ? `${thai(satang)}สตางค์` : 'ถ้วน'}`; });
whole('INFO', 'what', 1, 1, ([k], ctx) => { switch (toText(single(k!)).toLowerCase()) { case 'numfile': return ctx.sheets().length; case 'recalc': return 'Automatic'; case 'system': return 'web'; case 'osversion': return 'Baobab Sheets'; case 'release': return '1.0'; case 'origin': return '$A:$A$1'; case 'directory': case 'memavail': case 'memused': case 'totmem': return err('#N/A'); default: return err('#VALUE!'); } }); NEVER.add('INFO');
// Worked out in calc.ts, because it reads the formula of the pivot table and not only what it shows.
FUNCTIONS.GETPIVOTDATA = { min: 2, max: 254, hint: 'value, pivot_table, field, item, …', run: () => err('#REF!') }; PLACES.add('GETPIVOTDATA'); NEVER.add('GETPIVOTDATA');
