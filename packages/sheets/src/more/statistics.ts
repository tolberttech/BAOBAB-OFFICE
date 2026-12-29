/** Distributions, tests and measures of how values are spread. Each test/more.test.ts line is compared with LibreOffice. */
import { ANY, combin, co, each, each1, grid, isGrid, maths, mean, normal, normalInv, num, over, pairs, single, sorted, spread, sum, toBool, toNumber, totals, variance, whole, withA, type Arg } from '../functions.ts';
import { ALWAYS, NEVER, WISHES } from '../arrays.ts';
import { err, isError, type Value } from '../values.ts';
import { beta, gamma, gammaP, gammaQ, lnBeta, lnGamma, solve } from './special.ts';

const NUM = () => err('#NUM!'), need = (ok: boolean) => { if (!ok) throw NUM(); }, int = Math.trunc, finite = (n: number) => { if (!Number.isFinite(n)) throw NUM(); return n; };
/** A curve with its height and its area. The last argument says which one is wanted. */
const curve = (name: string, hint: string, n: number, f: (cumulative: boolean, ...p: number[]) => number) => each1(name, `${hint}, cumulative`, n + 1, n + 1, (...v) => finite(f(toBool(v[n]!), ...v.slice(0, n).map((x) => toNumber(x!)))));
const share = (p: number, open = true) => need(open ? p > 0 && p < 1 : p >= 0 && p <= 1);

maths('GAMMA', 'number', (x) => gamma(x!), 1, 1); for (const n of ['GAMMALN', 'GAMMALN.PRECISE']) maths(n, 'number', (x) => (x! <= 0 ? NaN : lnGamma(x!)), 1, 1);
maths('GAUSS', 'number', (z) => normal(z!) - 0.5, 1, 1); maths('PHI', 'number', (z) => Math.exp((-z! * z!) / 2) / Math.sqrt(2 * Math.PI), 1, 1); maths('FISHER', 'number', (x) => (Math.abs(x!) >= 1 ? NaN : Math.atanh(x!)), 1, 1); maths('FISHERINV', 'number', (x) => Math.tanh(x!), 1, 1);

// Beta
const betaShare = (x: number, a: number, b: number, lo: number, hi: number) => { need(a > 0 && b > 0 && lo < hi && x >= lo && x <= hi); return beta((x - lo) / (hi - lo), a, b); };
each1('BETA.DIST', 'x, alpha, beta, cumulative, lowest, highest', 4, 6, (x, a, b, c, lo, hi) => { const [X, A, B, L, H] = [x, a, b, lo ?? 0, hi ?? 1].map((v) => toNumber(v!)) as [number, number, number, number, number]; const p = betaShare(X, A, B, L, H); if (toBool(c!)) return p; const z = (X - L) / (H - L); return finite(Math.exp((A - 1) * Math.log(z) + (B - 1) * Math.log1p(-z) - lnBeta(A, B)) / (H - L)); });
maths('BETADIST', 'x, alpha, beta, lowest, highest', (x, a, b, lo = 0, hi = 1) => betaShare(x!, a!, b!, lo, hi), 3, 5);
const betaInv = (p: number, a: number, b: number, lo = 0, hi = 1) => { need(p > 0 && p <= 1 && a > 0 && b > 0 && lo < hi); return lo + (hi - lo) * solve((x) => beta(x, a, b), p, 0, 1); }; for (const n of ['BETA.INV', 'BETAINV']) maths(n, 'share, alpha, beta, lowest, highest', (p, a, b, lo, hi) => betaInv(p!, a!, b!, lo, hi), 3, 5);

// Counting
const lnChoose = (n: number, k: number) => lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1), binomial = (k: number, n: number, p: number) => (k < 0 || k > n ? 0 : p === 0 ? +(k === 0) : p === 1 ? +(k === n) : n < 1000 ? combin(n, k) * p ** k * (1 - p) ** (n - k) || Math.exp(lnChoose(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p)) : Math.exp(lnChoose(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p)));
const binomialUpTo = (k: number, n: number, p: number) => (k < 0 ? 0 : k >= n ? 1 : beta(1 - p, n - k, k + 1, p));
for (const n of ['BINOM.DIST', 'BINOMDIST']) curve(n, 'successes, tries, chance', 3, (c, k, n_, p) => { const s = int(k!), t = int(n_!); need(s >= 0 && s <= t); share(p!, false); return c ? binomialUpTo(s, t, p!) : binomial(s, t, p!); });
maths('BINOM.DIST.RANGE', 'tries, chance, least, most', (n, p, a, b) => { n = int(n!); a = int(a!); b = b === undefined ? a : int(b); share(p!, false); need(n >= 0 && a >= 0 && a <= n && b >= a && b <= n); return a === b ? binomial(a, n, p!) : binomialUpTo(b, n, p!) - binomialUpTo(a - 1, n, p!); }, 3, 4);
for (const n of ['BINOM.INV', 'CRITBINOM']) maths(n, 'tries, chance, share', (t, p, a) => { t = int(t!); share(p!, false); share(a!, n === 'BINOM.INV'); need(t >= 0 && t < 1e9); let lo = 0, hi = t; while (lo < hi) { const m = Math.floor((lo + hi) / 2); if (binomialUpTo(m, t, p!) >= a! * (1 - 1e-15)) hi = m; else lo = m + 1; } return lo; }, 3, 3);
const failures = (f: number, s: number, p: number) => Math.exp(lnChoose(f + s - 1, s - 1) + s * Math.log(p) + f * Math.log1p(-p)); curve('NEGBINOM.DIST', 'failures, successes, chance', 3, (c, f, s, p) => { f = int(f!); s = int(s!); share(p!); need(f >= 0 && s >= 1); return c ? beta(p!, s, f + 1) : failures(f, s, p!); }); maths('NEGBINOMDIST', 'failures, successes, chance', (f, s, p) => { f = int(f!); s = int(s!); share(p!); need(f >= 0 && s >= 1); return failures(f, s, p!); }, 3, 3);
const drawn = (k: number, n: number, K: number, N: number) => (k < Math.max(0, n + K - N) || k > Math.min(n, K) ? 0 : Math.exp(lnChoose(K, k) + lnChoose(N - K, n - k) - lnChoose(N, n))), checked = (v: (number | undefined)[]) => { const [k, n, K, N] = v.map((x) => int(x!)) as [number, number, number, number]; need(k >= 0 && k <= Math.min(n, K) && n > 0 && n <= N && K > 0 && K <= N && Math.min(n, K) < 1e6); return [k, n, K, N] as const; };
curve('HYPGEOM.DIST', 'successes, drawn, successes_there, all', 4, (c, ...v) => { const [k, n, K, N] = checked(v); if (!c) return drawn(k, n, K, N); let t = 0; for (let i = 0; i <= k; i++) t += drawn(i, n, K, N); return Math.min(1, t); }); maths('HYPGEOMDIST', 'successes, drawn, successes_there, all', (...v) => drawn(...checked(v)), 4, 4);
for (const n of ['POISSON.DIST', 'POISSON']) curve(n, 'events, mean', 2, (c, k, m) => { k = int(k!); need(k >= 0 && m! >= 0); return c ? gammaQ(k + 1, m!) : m === 0 ? +(k === 0) : Math.exp(k * Math.log(m!) - m! - lnGamma(k + 1)); });

// Waiting and growing
for (const n of ['EXPON.DIST', 'EXPONDIST']) curve(n, 'x, rate', 2, (c, x, l) => { need(x! >= 0 && l! > 0); return c ? -Math.expm1(-l! * x!) : l! * Math.exp(-l! * x!); });
for (const n of ['WEIBULL.DIST', 'WEIBULL']) curve(n, 'x, alpha, beta', 3, (c, x, a, b) => { need(x! >= 0 && a! > 0 && b! > 0); const p = (x! / b!) ** a!; return c ? -Math.expm1(-p) : (a! / b!) * (x! / b!) ** (a! - 1) * Math.exp(-p); });
for (const n of ['GAMMA.DIST', 'GAMMADIST']) curve(n, 'x, alpha, beta', 3, (c, x, a, b) => { need(x! >= 0 && a! > 0 && b! > 0); return c ? gammaP(a!, x! / b!) : x === 0 ? (a! < 1 ? NaN : a === 1 ? 1 / b! : 0) : Math.exp((a! - 1) * Math.log(x! / b!) - x! / b! - lnGamma(a!)) / b!; });
for (const n of ['GAMMA.INV', 'GAMMAINV']) maths(n, 'share, alpha, beta', (p, a, b) => { need(p! >= 0 && p! < 1 && a! > 0 && b! > 0); return p ? b! * solve((x) => gammaP(a!, x), p!, 0, Infinity) : 0; }, 3, 3);
curve('LOGNORM.DIST', 'x, mean, deviation', 3, (c, x, m, s) => { need(x! > 0 && s! > 0); const z = (Math.log(x!) - m!) / s!; return c ? normal(z) : Math.exp((-z * z) / 2) / (x! * s! * Math.sqrt(2 * Math.PI)); }); maths('LOGNORMDIST', 'x, mean, deviation', (x, m, s) => { need(x! > 0 && s! > 0); return normal((Math.log(x!) - m!) / s!); }, 3, 3);
for (const n of ['LOGNORM.INV', 'LOGINV']) maths(n, 'share, mean, deviation', (p, m, s) => { need(s! > 0); return Math.exp(m! + s! * normalInv(p!)); }, 3, 3);

// Chi-squared, F and t
const df = (n: number, most = 1e10) => { n = int(n); need(n >= 1 && n <= most); return n; };
curve('CHISQ.DIST', 'x, freedom', 2, (c, x, n) => { const k = df(n!); need(x! >= 0); return c ? gammaP(k / 2, x! / 2) : x === 0 ? (k === 1 ? NaN : k === 2 ? 0.5 : 0) : Math.exp((k / 2 - 1) * Math.log(x! / 2) - x! / 2 - lnGamma(k / 2)) / 2; });
for (const n of ['CHISQ.DIST.RT', 'CHIDIST']) maths(n, 'x, freedom', (x, k) => { need(x! >= 0); return gammaQ(df(k!) / 2, x! / 2); }, 2, 2);
maths('CHISQ.INV', 'share, freedom', (p, k) => { need(p! >= 0 && p! < 1); const d = df(k!) / 2; return p ? 2 * solve((x) => gammaP(d, x), p!, 0, Infinity) : 0; }, 2, 2); for (const n of ['CHISQ.INV.RT', 'CHIINV']) maths(n, 'share, freedom', (p, k) => { need(p! > 0 && p! <= 1); const d = df(k!) / 2; return p === 1 ? 0 : 2 * solve((x) => -gammaQ(d, x), -p!, 0, Infinity); }, 2, 2);
for (const n of ['CHISQ.TEST', 'CHITEST']) { whole(n, 'found, expected', 2, 2, ([a, b]) => { if (!isGrid(a!) || !isGrid(b!) || a.rows !== b.rows || a.cols !== b.cols || a.rows * a.cols < 2) throw err('#N/A'); let x = 0; for (let r = 0; r < a.rows; r++) for (let c = 0; c < a.cols; c++) { const e = toNumber(b.at(r, c)), o = toNumber(a.at(r, c)); if (!e) throw err('#DIV/0!'); need(e > 0); x += (o - e) ** 2 / e; } return gammaQ((a.rows > 1 && a.cols > 1 ? (a.rows - 1) * (a.cols - 1) : a.rows * a.cols - 1) / 2, x / 2); }); NEVER.add(n); }
const fUp = (x: number, a: number, b: number) => (x <= 0 ? 0 : beta((a * x) / (a * x + b), a / 2, b / 2, b / (a * x + b))), fDown = (x: number, a: number, b: number) => (x <= 0 ? 1 : beta(b / (a * x + b), b / 2, a / 2, (a * x) / (a * x + b)));
curve('F.DIST', 'x, freedom1, freedom2', 3, (c, x, p, q) => { const a = df(p!), b = df(q!); need(x! >= 0); return c ? fUp(x!, a, b) : x === 0 ? (a === 1 ? NaN : a === 2 ? 1 : 0) : Math.exp((a / 2) * Math.log(a / b) + (a / 2 - 1) * Math.log(x!) - ((a + b) / 2) * Math.log1p((a * x!) / b) - lnBeta(a / 2, b / 2)); });
for (const n of ['F.DIST.RT', 'FDIST']) maths(n, 'x, freedom1, freedom2', (x, a, b) => { need(x! >= 0); return fDown(x!, df(a!), df(b!)); }, 3, 3);
maths('F.INV', 'share, freedom1, freedom2', (p, a, b) => { need(p! >= 0 && p! < 1); const m = df(a!), n = df(b!); return p ? solve((x) => fUp(x, m, n), p!, 0, Infinity) : 0; }, 3, 3); for (const n of ['F.INV.RT', 'FINV']) maths(n, 'share, freedom1, freedom2', (p, a, b) => { need(p! > 0 && p! <= 1); const m = df(a!), k = df(b!); return p === 1 ? 0 : solve((x) => -fDown(x, m, k), -p!, 0, Infinity); }, 3, 3);
const list = (a: Arg) => [...each(a)].filter((v): v is number => { if (isError(v)) throw v; return typeof v === 'number'; });
for (const n of ['F.TEST', 'FTEST']) { whole(n, 'range1, range2', 2, 2, ([a, b]) => { const x = list(a!), y = list(b!), p = variance(x, 1), q = variance(y, 1); if (!p || !q) throw err('#DIV/0!'); const t = fDown(p / q, x.length - 1, y.length - 1); return 2 * Math.min(t, 1 - t); }); NEVER.add(n); }
/** The area beyond x on one side of the t curve. */
const tTail = (x: number, n: number) => { const half = beta(n / (n + x * x), n / 2, 0.5, (x * x) / (n + x * x)) / 2; return x >= 0 ? half : 1 - half; };
curve('T.DIST', 'x, freedom', 2, (c, x, k) => { const n = df(k!); return c ? tTail(-x!, n) : Math.exp(-lnBeta(n / 2, 0.5) - ((n + 1) / 2) * Math.log1p((x! * x!) / n)) / Math.sqrt(n); }); maths('T.DIST.RT', 'x, freedom', (x, k) => tTail(x!, df(k!)), 2, 2); maths('T.DIST.2T', 'x, freedom', (x, k) => { need(x! >= 0); return 2 * tTail(x!, df(k!)); }, 2, 2);
maths('TDIST', 'x, freedom, sides', (x, k, t) => { t = int(t!); need(x! >= 0 && (t === 1 || t === 2)); return t * tTail(x!, df(k!)); }, 3, 3);
const tInv = (p: number, n: number): number => (p === 0.5 ? 0 : p < 0.5 ? -tInv(1 - p, n) : solve((x) => -tTail(x, n), p - 1, 0, Infinity)), tTwo = (p: number, n: number) => (p === 1 ? 0 : solve((x) => -tTail(x, n), -p / 2, 0, Infinity)); maths('T.INV', 'share, freedom', (p, k) => { share(p!); return p! < 0.5 ? -tTwo(2 * p!, df(k!)) : tInv(p!, df(k!)); }, 2, 2); for (const n of ['T.INV.2T', 'TINV']) maths(n, 'share, freedom', (p, k) => { need(p! > 0 && p! <= 1); return tTwo(p!, df(k!)); }, 2, 2);
for (const n of ['T.TEST', 'TTEST']) { whole(n, 'range1, range2, sides, kind', 4, 4, ([a, b, s, k]) => {
  const sides = int(num(s)), kind = int(num(k)); need((sides === 1 || sides === 2) && kind >= 1 && kind <= 3); let t: number, n_: number;
  if (kind === 1) { if (isGrid(a!) && isGrid(b!) && a.rows * a.cols !== b.rows * b.cols) throw err('#N/A'); const [x, y] = pairs(a!, b!), d = x.map((v, i) => v - y[i]!); n_ = d.length - 1; t = over(mean(d), Math.sqrt(variance(d, 1) / d.length)); }
  else { const x = list(a!), y = list(b!), p = variance(x, 1), q = variance(y, 1), m = x.length, n = y.length; if (kind === 2) { n_ = m + n - 2; t = over(mean(x) - mean(y), Math.sqrt((((m - 1) * p + (n - 1) * q) / n_) * (1 / m + 1 / n))); } else { const u = p / m, v = q / n; n_ = (u + v) ** 2 / (u * u / (m - 1) + v * v / (n - 1)); t = over(mean(x) - mean(y), Math.sqrt(u + v)); } }
  return sides * tTail(Math.abs(t), n_);
}); NEVER.add(n); }
for (const n of ['Z.TEST', 'ZTEST']) { whole(n, 'range, value, deviation', 2, 3, ([a, x, s]) => { const v = list(a!); if (!v.length) throw err('#N/A'); const d = s === undefined ? Math.sqrt(variance(v, 1)) : num(s); need(d > 0 || s === undefined); return normal(-over(mean(v) - num(x), d / Math.sqrt(v.length))); }); NEVER.add(n); }
for (const n of ['CONFIDENCE', 'CONFIDENCE.NORM']) maths(n, 'share, deviation, count', (a, s, k) => { share(a!); k = int(k!); need(s! > 0 && k >= 1); return (-normalInv(a! / 2) * s!) / Math.sqrt(k); }, 3, 3); maths('CONFIDENCE.T', 'share, deviation, count', (a, s, k) => { share(a!); k = int(k!); need(s! > 0 && k >= 1); if (k === 1) throw err('#DIV/0!'); return (tTwo(a!, k - 1) * s!) / Math.sqrt(k); }, 3, 3);

// Describing a list
const moment = (n: number[], k: number, s: number) => { const m = mean(n); return sum(n.map((x) => ((x - m) / s) ** k)); };
totals('SKEW', (n) => { const k = n.length, s = k > 2 ? Math.sqrt(variance(n, 1)) : 0; if (!s) throw err('#DIV/0!'); return (moment(n, 3, s) * k) / ((k - 1) * (k - 2)); }); totals('SKEW.P', (n) => { const s = n.length > 2 ? Math.sqrt(variance(n, 0)) : 0; if (!s) throw err('#DIV/0!'); return moment(n, 3, s) / n.length; });
totals('KURT', (n) => { const k = n.length, s = k > 3 ? Math.sqrt(variance(n, 1)) : 0; if (!s) throw err('#DIV/0!'); return (moment(n, 4, s) * k * (k + 1)) / ((k - 1) * (k - 2) * (k - 3)) - (3 * (k - 1) ** 2) / ((k - 2) * (k - 3)); });
for (const [name, less, root] of [['VARA', 1, false], ['VARPA', 0, false], ['STDEVA', 1, true], ['STDEVPA', 0, true]] as const) { whole(name, 'value1, value2, …', 1, ANY, (a) => { const v = variance(withA(a), less); return root ? Math.sqrt(v) : v; }); NEVER.add(name); }
whole('TRIMMEAN', 'range, share', 2, 2, ([a, p]) => { const n = sorted(list(a!)), q = num(p); need(q >= 0 && q < 1 && n.length > 0); const cut = Math.floor((n.length * q) / 2 + 1e-12); return mean(n.slice(cut, n.length - cut)); });
whole('STEYX', 'known_y, known_x', 2, 2, ([y, x]) => { const [p, q] = pairs(y!, x!); if (p.length < 3) throw err('#DIV/0!'); return Math.sqrt(Math.max(0, (co(p, p) - co(p, q) ** 2 / (co(q, q) || over(1, 0))) / (p.length - 2))); });
for (const [name, f] of [['SUMX2MY2', (x: number, y: number) => x * x - y * y], ['SUMX2PY2', (x: number, y: number) => x * x + y * y], ['SUMXMY2', (x: number, y: number) => (x - y) ** 2]] as const) whole(name, 'range1, range2', 2, 2, ([a, b]) => { const [x, y] = pairs(a!, b!); return sum(x.map((v, i) => f(v, y[i]!))); });
for (const n of ['SKEW', 'SKEW.P', 'KURT', 'TRIMMEAN', 'STEYX', 'SUMX2MY2', 'SUMX2PY2', 'SUMXMY2', 'PROB']) NEVER.add(n);
const standing = (exc: boolean) => ([a, x, s]: Arg[]): Arg => { const n = sorted(list(a!)), digits = s === undefined ? 3 : int(num(s)); need(digits >= 1 && n.length > 0); return spread([x!], (v) => { const at = toNumber(v!), k = n.length; if (at < n[0]! || at > n[k - 1]!) throw err('#N/A'); let i = n.findIndex((y) => y >= at); const part = n[i] === at ? 0 : (at - n[i - 1]!) / (n[i]! - n[i - 1]!); if (n[i] !== at) i--; const p = exc ? (i + 1 + part) / (k + 1) : k === 1 ? 1 : (i + part) / (k - 1), t = 10 ** digits; return Math.floor(Number((p * t).toPrecision(14))) / t; }); };
for (const n of ['PERCENTRANK', 'PERCENTRANK.INC', 'PERCENTRANK.EXC']) { whole(n, 'range, number, digits', 2, 3, standing(n.endsWith('EXC'))); WISHES[n] = (i) => i === 1; }
whole('MODE.MULT', 'number1, number2, …', 1, ANY, (a) => { const seen = new Map<number, number>(); for (const x of a.flatMap(list)) seen.set(x, (seen.get(x) ?? 0) + 1); const best = Math.max(0, ...seen.values()); if (best < 2) throw err('#N/A'); return grid([...seen].filter(([, k]) => k === best).map(([x]) => [x])); }); ALWAYS.add('MODE.MULT');
whole('PROB', 'values, chances, least, most', 3, 4, ([x, p, lo, hi]) => { const [v, w] = pairs(x!, p!), a = num(lo), b = hi === undefined ? a : num(hi); need(w.every((q) => q > 0 && q <= 1) && Math.abs(sum(w) - 1) < 1e-9); return sum(v.map((y, i) => (y >= a && y <= b ? w[i]! : 0))); });

// ---- Lines through points ---------------------------------------------------------------------------------------------

interface Fit { b: number[]; /** Standard errors, beside the constant last. */ se: (number | null)[]; r2: number; sey: number; f: number; free: number; reg: number; rest: number }
/** Ordinary least squares, with columns made perpendicular one after the other. A column that says nothing new gets the factor 0. */
function fit(y: number[], x: number[][], constant: boolean): Fit {
  const n = y.length, all = constant ? [Array<number>(n).fill(1), ...x] : x, q: number[][] = [], r: number[][] = [], kept: number[] = [], dot = (a: number[], b: number[]) => sum(a.map((v, i) => v * b[i]!));
  for (const [j, col] of all.entries()) { let v = [...col]; const line: number[] = kept.map(() => 0), size = Math.sqrt(dot(v, v)); for (let twice = 0; twice < 2; twice++) q.forEach((u, k) => { const d = dot(u, v); line[k]! += d; v = v.map((a, i) => a - d * u[i]!); }); const left = Math.sqrt(dot(v, v)); if (left <= 1e-10 * size || !size) continue; q.push(v.map((a) => a / left)); line.push(left); r.push(line); kept.push(j); }
  const k = kept.length, c = q.map((u) => dot(u, y)), beta_ = Array<number>(k).fill(0), inverse = Array.from({ length: k }, () => Array<number>(k).fill(0));
  for (let i = k - 1; i >= 0; i--) { let v = c[i]!; for (let j = i + 1; j < k; j++) v -= r[j]![i]! * beta_[j]!; beta_[i] = v / r[i]![i]!; }
  for (let m = 0; m < k; m++) for (let i = m; i >= 0; i--) { let v = i === m ? 1 : 0; for (let j = i + 1; j <= m; j++) v -= r[j]![i]! * inverse[j]![m]!; inverse[i]![m] = v / r[i]![i]!; }
  const full = Array<number>(all.length).fill(0), errors = Array<number>(all.length).fill(0), guess = y.map((_, i) => sum(q.map((u, m) => u[i]! * c[m]!))), rest = sum(y.map((v, i) => (v - guess[i]!) ** 2)), free = n - k, m = constant ? mean(y) : 0, total = sum(y.map((v) => (v - m) ** 2)), reg = Math.max(0, total - rest), v2 = free > 0 ? rest / free : 0;
  kept.forEach((j, i) => { full[j] = beta_[i]!; errors[j] = Math.sqrt(v2 * sum(inverse[i]!.map((z) => z * z))); });
  const b = constant ? [...full.slice(1), full[0]!] : [...full, 0], se = constant ? [...errors.slice(1), errors[0]!] : [...errors, null], parts = k - (constant ? 1 : 0);
  return { b, se, r2: total ? reg / total : 1, sey: Math.sqrt(v2), f: parts > 0 && v2 > 0 ? reg / parts / v2 : NaN, free, reg, rest };
}
const strict = (a: Arg): number[][] => { if (!isGrid(a)) return [[toNumber(a)]]; return Array.from({ length: a.rows }, (_, r) => Array.from({ length: a.cols }, (_x, c) => { const v = a.at(r, c); if (isError(v)) throw v; if (typeof v !== 'number') throw err('#VALUE!'); return v; })); };
const turned = (m: number[][]) => m[0]!.map((_, c) => m.map((r) => r[c]!));
/** The columns of x that belong to y. `down` tells in which direction the points follow one another. */
function points(y: Arg, x: Arg | undefined, ln: boolean): { y: number[]; x: number[][]; down: boolean; own: number[][] } {
  const Y = strict(y), rows = Y.length, cols = Y[0]!.length, flat = Y.flat().map((v) => { if (!ln) return v; need(v > 0); return Math.log(v); }), own = x === undefined || x === null ? Y.map((r, i) => r.map((_, j) => i * cols + j + 1)) : strict(x), same = own.length === rows && own[0]!.length === cols;
  if (same) return { y: flat, x: [own.flat()], down: cols === 1, own }; if (cols === 1 && own.length === rows) return { y: flat, x: turned(own), down: true, own }; if (rows === 1 && own[0]!.length === cols) return { y: flat, x: own, down: false, own }; throw err('#REF!');
}
const yes = (a: Arg | undefined, missing: boolean) => (a === undefined || (a === null && missing) ? missing : toBool(single(a)));
for (const [name, ln] of [['LINEST', false], ['LOGEST', true]] as const) { whole(name, 'known_y, known_x, with_constant, more', 1, 4, ([y, x, c, s]) => {
  const p = points(y!, x, ln), f = fit(p.y, p.x, yes(c, true)), back = (v: (number | null)[]) => [...v.slice(0, -1).reverse(), v.at(-1)!], e = (n: number) => (ln ? Math.exp(n) : n), k = p.x.length + 1, na = err('#N/A'), first = back(f.b).map((v) => e(v!)); if (!yes(s, false)) return grid([first]);
  const pad = (v: (Value)[]) => [...v, ...Array<Value>(Math.max(0, k - v.length)).fill(na)]; return grid([first, back(f.se).map((v) => v ?? na), pad([f.r2, f.sey]), pad([Number.isFinite(f.f) ? f.f : err('#NUM!'), f.free]), pad([f.reg, f.rest])]);
}); ALWAYS.add(name); }
for (const [name, ln] of [['TREND', false], ['GROWTH', true]] as const) { whole(name, 'known_y, known_x, new_x, with_constant', 1, 4, ([y, x, nx, c]) => {
  const p = points(y!, x, ln), f = fit(p.y, p.x, yes(c, true)), k = p.x.length, now = nx === undefined || nx === null ? p.own : strict(nx), at = (v: number[]) => { const r = sum(v.map((a, i) => a * f.b[i]!)) + f.b[k]!; return finite(ln ? Math.exp(r) : r); };
  if (k === 1) return grid(now.map((r) => r.map((v) => at([v])))); if (p.down) { if (now[0]!.length !== k) throw err('#REF!'); return grid(now.map((r) => [at(r)])); } if (now.length !== k) throw err('#REF!'); return grid([turned(now).map(at)]);
}); ALWAYS.add(name); }
