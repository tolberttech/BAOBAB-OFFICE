/** Bonds, bills, and what machines lose in value. Days are counted in the five ways banks use: 0 30/360, 1 the real days, 2 real/360, 3 real/365, 4 30/360 as in Europe. */
import { days360, each, finite, FUNCTIONS, lastDay, maths, num, sum, toNumber, whole } from '../functions.ts';
import { NEVER } from '../arrays.ts';
import { err, fromSerial, serial } from '../values.ts';
import { solve } from './special.ts';

const need = (ok: boolean) => { if (!ok) throw err('#NUM!'); }, int = Math.trunc, day = (n: number) => { if (!(n >= 1 && n < 2_958_466)) throw err('#NUM!'); return Math.floor(n); }, basis = (b: number | undefined) => { b = int(b ?? 0); need(b >= 0 && b <= 4); return b; };
const years = (a: number, b: number, k: number): number => FUNCTIONS.YEARFRAC!.run([() => a, () => b, () => k], undefined as never) as number;
/** Days between two dates as this way of counting sees them. */
const days = (a: number, b: number, k: number) => (k === 0 || k === 4 ? days360(a, b, k === 4) : b - a);
const money = (name: string, hint: string, least: number, most: number, f: (...n: number[]) => number) => maths(name, hint, f as (...n: number[]) => number, least, most);

// Coupons
const back = (end: number, months: number) => { const { y, m, d } = fromSerial(end), last = d === lastDay(y, m), t = y * 12 + m - 1 - months, Y = Math.floor(t / 12), M = (((t % 12) + 12) % 12) + 1; return serial(Y, M, last ? lastDay(Y, M) : Math.min(d, lastDay(Y, M))); };
interface Coupons { before: number; after: number; count: number; /** Days in the period, gone by, and still to come. */ E: number; A: number; D: number }
function coupons(settle: number, end: number, f: number, k: number): Coupons {
  settle = day(settle); end = day(end); f = int(f); need(settle < end && [1, 2, 4].includes(f)); let n = 0; while (back(end, ((n + 1) * 12) / f) > settle) n++;
  const after = back(end, (n * 12) / f), before = back(end, ((n + 1) * 12) / f), E = k === 1 ? after - before : k === 3 ? 365 / f : 360 / f, A = days(before, settle, k); return { before, after, count: n + 1, E, A, D: k === 0 || k === 4 ? E - A : after - settle };
}
for (const [name, get] of [['COUPNUM', (c: Coupons) => c.count], ['COUPPCD', (c: Coupons) => c.before], ['COUPNCD', (c: Coupons) => c.after], ['COUPDAYS', (c: Coupons) => c.E], ['COUPDAYBS', (c: Coupons) => c.A], ['COUPDAYSNC', (c: Coupons) => c.D]] as const) money(name, 'settlement, maturity, per_year, basis', 3, 4, (s, m, f, b) => get(coupons(s!, m!, f!, basis(b))));
function price(c: Coupons, rate: number, y: number, back_: number, f: number): number {
  const pay = (100 * rate) / f, gone = (pay * c.A) / c.E, part = c.D / c.E; if (c.count === 1) return (pay + back_) / (1 + (part * y) / f) - gone;
  let p = back_ / (1 + y / f) ** (c.count - 1 + part); for (let k = 0; k < c.count; k++) p += pay / (1 + y / f) ** (k + part); return p - gone;
}
money('PRICE', 'settlement, maturity, rate, yield, redemption, per_year, basis', 6, 7, (s, m, r, y, red, f, b) => { need(r! >= 0 && y! >= 0 && red! > 0); f = int(f!); return price(coupons(s!, m!, f, basis(b)), r!, y!, red!, f); });
money('YIELD', 'settlement, maturity, rate, price, redemption, per_year, basis', 6, 7, (s, m, r, p, red, f, b) => { need(r! >= 0 && p! > 0 && red! > 0); f = int(f!); const c = coupons(s!, m!, f, basis(b)); return solve((y) => -price(c, r!, y, red!, f), -p!, -0.999999 * f, Infinity); });
const duration = (s: number, m: number, r: number, y: number, f: number, b: number) => { need(r >= 0 && y >= 0); const c = coupons(s, m, f, b), pay = (100 * r) / f, part = c.D / c.E; let top = 0, all = 0; for (let k = 0; k < c.count; k++) { const t = k + part, v = (pay + (k === c.count - 1 ? 100 : 0)) / (1 + y / f) ** t; top += t * v; all += v; } return top / all / f; };
money('DURATION', 'settlement, maturity, rate, yield, per_year, basis', 5, 6, (s, m, r, y, f, b) => duration(s!, m!, r!, y!, int(f!), basis(b))); money('MDURATION', 'settlement, maturity, rate, yield, per_year, basis', 5, 6, (s, m, r, y, f, b) => duration(s!, m!, r!, y!, int(f!), basis(b)) / (1 + y! / int(f!)));

// Paid once
const term = (a: number, b: number, k: number | undefined) => { a = day(a); b = day(b); need(a < b); return years(a, b, basis(k)); };
money('DISC', 'settlement, maturity, price, redemption, basis', 4, 5, (s, m, p, r, b) => { need(p! > 0 && r! > 0); return (r! - p!) / r! / term(s!, m!, b); }); money('INTRATE', 'settlement, maturity, invested, redemption, basis', 4, 5, (s, m, i, r, b) => { need(i! > 0 && r! > 0); return (r! - i!) / i! / term(s!, m!, b); });
money('RECEIVED', 'settlement, maturity, invested, discount, basis', 4, 5, (s, m, i, d, b) => { need(i! > 0 && d! > 0); return i! / (1 - d! * term(s!, m!, b)); }); money('PRICEDISC', 'settlement, maturity, discount, redemption, basis', 4, 5, (s, m, d, r, b) => { need(d! > 0 && r! > 0); return r! - d! * r! * term(s!, m!, b); });
money('YIELDDISC', 'settlement, maturity, price, redemption, basis', 4, 5, (s, m, p, r, b) => { need(p! > 0 && r! > 0); return (r! - p!) / p! / term(s!, m!, b); });
money('PRICEMAT', 'settlement, maturity, issue, rate, yield, basis', 5, 6, (s, m, i, r, y, b) => { need(r! >= 0 && y! >= 0); const all = term(i!, m!, b), gone = years(day(i!), day(s!), basis(b)), left = term(s!, m!, b); return (100 + all * r! * 100) / (1 + left * y!) - gone * r! * 100; });
money('YIELDMAT', 'settlement, maturity, issue, rate, price, basis', 5, 6, (s, m, i, r, p, b) => { need(r! >= 0 && p! > 0); const all = term(i!, m!, b), gone = years(day(i!), day(s!), basis(b)), left = term(s!, m!, b), paid = p! / 100 + gone * r!; return (1 + all * r! - paid) / paid / left; });
money('ACCRINTM', 'issue, settlement, rate, par, basis', 3, 5, (i, s, r, par = 1000, b) => { need(r! > 0 && par > 0); return par * r! * term(i!, s!, b); });
money('ACCRINT', 'issue, first_interest, settlement, rate, par, per_year, basis, from_issue', 6, 8, (i, first, s, r, par, f, b, from = 1) => {
  i = day(i!); s = day(s!); first = day(first!); f = int(f!); const k = basis(b); need(r! > 0 && par! > 0 && [1, 2, 4].includes(f) && i < s); const start = !from && s > first ? first : i;
  // The periods run from the day of the first interest, forwards and backwards.
  const step = 12 / f; let n = 0; while (back(first, n * step) > start) n++; while (back(first, (n - 1) * step) <= start) n--; let t = 0; for (; back(first, n * step) < s; n--) { const a = back(first, n * step), e = back(first, (n - 1) * step), E = k === 1 ? e - a : k === 3 ? 365 / f : 360 / f, x = Math.max(a, start), y = Math.min(e, s); t += (x === a && y === e ? E : days(x, y, k)) / E; } return (par! * r! * t) / f;
});
for (const [name, get] of [['ODDLPRICE', (a: number, all: number, left: number, r: number, y: number, red: number, f: number) => (red + (all * 100 * r) / f) / ((left * y) / f + 1) - (a * 100 * r) / f], ['ODDLYIELD', (a: number, all: number, left: number, r: number, p: number, red: number, f: number) => (((red + (all * 100 * r) / f) / (p + (a * 100 * r) / f) - 1) * f) / left]] as const) money(name, `settlement, maturity, last_interest, rate, ${name === 'ODDLPRICE' ? 'yield' : 'price'}, redemption, per_year, basis`, 7, 8, (s, m, l, r, x, red, f, b) => { f = int(f!); need(r! >= 0 && x! >= 0 && red! > 0 && [1, 2, 4].includes(f) && l! < s!); return get(term(l!, s!, b) * f, term(l!, m!, b) * f, term(s!, m!, b) * f, r!, x!, red!, f); });
const bill = (s: number, m: number) => { s = day(s); m = day(m); const { y, m: mm, d } = fromSerial(s); need(s < m && m <= serial(y + 1, mm, d)); return m - s; };
money('TBILLPRICE', 'settlement, maturity, discount', 3, 3, (s, m, d) => { need(d! > 0); const p = 100 * (1 - (d! * bill(s!, m!)) / 360); need(p >= 0); return p; }); money('TBILLYIELD', 'settlement, maturity, price', 3, 3, (s, m, p) => { need(p! > 0); return (((100 - p!) / p!) * 360) / bill(s!, m!); });
money('TBILLEQ', 'settlement, maturity, discount', 3, 3, (s, m, d) => { need(d! > 0); const n = bill(s!, m!); if (n <= 182) return (365 * d!) / (360 - d! * n); const p = 1 - (d! * n) / 360, t = n / (n === 366 ? 366 : 365); need(p > 0); return (-2 * t + 2 * Math.sqrt(t * t - (2 * t - 1) * (1 - 1 / p))) / (2 * t - 1); });

// Growing and shrinking
money('ISPMT', 'rate, period, periods, present', 4, 4, (r, p, n, v) => { if (!n) throw err('#DIV/0!'); return v! * r! * (p! / n - 1); }); money('PDURATION', 'rate, present, future', 3, 3, (r, a, b) => { need(r! > 0 && a! > 0 && b! > 0); return Math.log(b! / a!) / Math.log1p(r!); }); money('RRI', 'periods, present, future', 3, 3, (n, a, b) => { need(n! > 0 && a !== 0); return (b! / a!) ** (1 / n!) - 1; });
const fraction = (f: number) => { f = int(f); need(f >= 0); if (f < 1) throw err('#DIV/0!'); return [f, 10 ** Math.ceil(Math.log10(f))] as const; }; money('DOLLARDE', 'price, fraction', 2, 2, (n, f) => { const [k, t] = fraction(f!), w = int(n!); return w + ((n! - w) * t) / k; }); money('DOLLARFR', 'price, fraction', 2, 2, (n, f) => { const [k, t] = fraction(f!), w = int(n!); return w + ((n! - w) * k) / t; });
whole('FVSCHEDULE', 'principal, rates', 2, 2, ([p, r]) => { let v = num(p); for (const x of each(r!)) v *= 1 + (x === null ? 0 : toNumber(x)); return finite(v); }); NEVER.add('FVSCHEDULE');
whole('MIRR', 'values, finance_rate, reinvest_rate', 3, 3, ([v, a, b]) => { const n = [...each(v!)].filter((x): x is number => typeof x === 'number'), f = num(a), r = num(b), k = n.length, out = sum(n.map((x, i) => (x < 0 ? x / (1 + f) ** i : 0))), into = sum(n.map((x, i) => (x > 0 ? x * (1 + r) ** (k - 1 - i) : 0))); if (!out || !into) throw err('#DIV/0!'); return finite((-into / out) ** (1 / (k - 1)) - 1); }); NEVER.add('MIRR');
money('VDB', 'cost, left_over, life, from, to, factor, stay', 5, 7, (cost, left, life, from, to, factor = 2, stay = 0) => {
  need(cost! >= 0 && left! >= 0 && life! > 0 && from! >= 0 && to! >= from! && to! <= life! && factor > 0 && to! <= 100_000); let value = cost!, total = 0, even: number | null = null;
  for (let p = 0; p < to!; p++) { const fast = Math.min((value * factor) / life!, Math.max(0, value - left!)), slow = Math.max(0, value - left!) / (life! - p); if (!stay && even === null && slow > fast) even = slow; const lost = even === null ? fast : Math.min(even, Math.max(0, value - left!)); total += lost * Math.max(0, Math.min(p + 1, to!) - Math.max(p, from!)); value -= lost; } return total;
});
const wearing = (b: number | undefined) => { const k = basis(b); need(k !== 2); return k; };
money('AMORLINC', 'cost, bought, first_period_end, left_over, period, rate, basis', 6, 7, (cost, bought, first, left, per, rate, b) => { const each_ = cost! * rate!, start = each_ * years(day(bought!), day(first!), wearing(b)), full = int((cost! - left! - start) / each_); need(cost! > 0 && rate! > 0 && left! >= 0 && per! >= 0); per = int(per!); return per === 0 ? start : per <= full ? each_ : per === full + 1 ? cost! - left! - each_ * full - start : 0; });
money('AMORDEGRC', 'cost, bought, first_period_end, left_over, period, rate, basis', 6, 7, (cost, bought, first, left, per, rate, b) => {
  need(cost! > 0 && rate! > 0 && left! >= 0 && per! >= 0); per = int(per!); const life = 1 / rate!, r = rate! * (life < 3 ? 1 : life < 5 ? 1.5 : life <= 6 ? 2 : 2.5), near = (n: number) => Math.floor(n + 0.5); let value = cost!, lost = near(years(day(bought!), day(first!), wearing(b)) * r * value); value -= lost; let rest = value - left!;
  for (let n = 0; n < per; n++) { lost = near(r * value); rest -= lost; if (!lost) return 0; if (rest < 0) return per - n <= 1 ? near(value * 0.5) : 0; value -= lost; } return lost;
});

/** A bond whose first period is shorter or longer than the others. The periods are counted back from the first interest. */
function oddFirst(settle: number, end: number, issue: number, first: number, r: number, red: number, f: number, k: number): (y: number) => number {
  settle = day(settle); end = day(end); issue = day(issue); first = day(first); f = int(f); need([1, 2, 4].includes(f) && issue < settle && settle < first && first < end && r >= 0 && red > 0); const step = 12 / f, pay = (100 * r) / f;
  let whole_ = 0, share = 0, gone = 0, part = 0; for (let n = 0; back(first, n * step) > issue; n++) {
    const e = back(first, n * step), a = back(first, (n + 1) * step), E = k === 1 ? e - a : k === 3 ? 365 / f : 360 / f, held = (x: number, y: number) => (x <= a && y >= e ? 1 : x < y ? days(x, y, k) / E : 0);
    share += held(Math.max(a, issue), e); gone += held(Math.max(a, issue), Math.min(e, settle)); if (settle <= a) whole_++; else if (settle < e) part = settle === a ? 1 : k === 0 || k === 4 ? (E - days(a, settle, k)) / E : days(settle, e, k) / E;
  }
  let later = 0; while (back(end, later * step) > first) later++; const t = whole_ + part;
  return (y) => { const q = 1 + y / f; let p = (red + (later ? pay : 0)) / q ** (t + later) + (pay * share) / q ** t; for (let n = 1; n < later; n++) p += pay / q ** (t + n); return p - pay * gone; };
}
money('ODDFPRICE', 'settlement, maturity, issue, first_interest, rate, yield, redemption, per_year, basis', 8, 9, (s, m, i, c, r, y, red, f, b) => { need(y! >= 0); return oddFirst(s!, m!, i!, c!, r!, red!, f!, basis(b))(y!); });
money('ODDFYIELD', 'settlement, maturity, issue, first_interest, rate, price, redemption, per_year, basis', 8, 9, (s, m, i, c, r, p, red, f, b) => { need(p! > 0); const at = oddFirst(s!, m!, i!, c!, r!, red!, f!, basis(b)); return solve((y) => -at(y), -p!, -0.999999 * int(f!), Infinity); });
