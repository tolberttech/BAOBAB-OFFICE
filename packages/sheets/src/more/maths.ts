/** Arithmetic, bits, number systems, complex numbers, units and words that came after the first functions. */
import { ANY, combin, each, each1, FUNCTIONS, grid, isGrid, maths, near, num, PLACES, single, sum, table, toNumber, toText, whole, type Arg, type Grid } from '../functions.ts';
import { ALWAYS, NEVER } from '../arrays.ts';
import { textOf, written } from '../texts.ts';
import { err, isError, numberText, valueText, type Value } from '../values.ts';
import { gammaP, gammaQ } from './special.ts';
import { Pattern, PatternError } from './pattern.ts';

const bad = () => { throw err('#NUM!'); }, tidy = (n: number) => Number(n.toPrecision(15)), over = (n: number) => { if (!n) throw err('#DIV/0!'); return 1 / n; };
maths('ACOSH', 'number', Math.acosh, 1, 1); maths('ASINH', 'number', Math.asinh, 1, 1); maths('ATANH', 'number', Math.atanh, 1, 1); maths('ACOT', 'number', (n) => Math.PI / 2 - Math.atan(n!), 1, 1); maths('ACOTH', 'number', (n) => (Math.abs(n!) <= 1 ? NaN : Math.atanh(1 / n!)), 1, 1);
maths('COT', 'number', (n) => over(Math.tan(n!)), 1, 1); maths('COTH', 'number', (n) => over(Math.tanh(n!)), 1, 1); maths('CSC', 'number', (n) => over(Math.sin(n!)), 1, 1); maths('CSCH', 'number', (n) => over(Math.sinh(n!)), 1, 1); maths('SEC', 'number', (n) => 1 / Math.cos(n!), 1, 1); maths('SECH', 'number', (n) => 1 / Math.cosh(n!), 1, 1);
for (const [name, f] of [['CEILING.PRECISE', Math.ceil], ['ISO.CEILING', Math.ceil], ['FLOOR.PRECISE', Math.floor]] as const) maths(name, 'number, step', (n, s = 1) => tidy(near(n!, Math.abs(s), f)), 1, 2);
maths('SQRTPI', 'number', (n) => Math.sqrt(n! * Math.PI), 1, 1); maths('COMBINA', 'number, chosen', (n, k) => { n = Math.trunc(n!); k = Math.trunc(k!); return n < 0 || k < 0 || (!n && k) ? NaN : n ? combin(n + k - 1, k) : 1; }, 2, 2); maths('PERMUTATIONA', 'number, chosen', (n, k) => { n = Math.trunc(n!); k = Math.trunc(k!); return n < 0 || k < 0 ? NaN : n ** k; }, 2, 2);
maths('FACTDOUBLE', 'number', (n) => { n = Math.trunc(n!); if (n < -1 || n > 300) return NaN; let f = 1; for (let i = n; i > 1; i -= 2) f *= i; return f; }, 1, 1);
maths('DELTA', 'number1, number2', (a, b = 0) => (a === b ? 1 : 0), 1, 2); maths('GESTEP', 'number, step', (a, b = 0) => (a! >= b ? 1 : 0), 1, 2);
const erf = (x: number) => (x < 0 ? -gammaP(0.5, x * x) : gammaP(0.5, x * x)), erfc = (x: number) => (x < 0 ? 1 + gammaP(0.5, x * x) : gammaQ(0.5, x * x));
maths('ERF', 'from, to', (a, b) => (b === undefined ? erf(a!) : erf(b) - erf(a!)), 1, 2); maths('ERF.PRECISE', 'number', (a) => erf(a!), 1, 1); maths('ERFC', 'number', (a) => erfc(a!), 1, 1); maths('ERFC.PRECISE', 'number', (a) => erfc(a!), 1, 1);
const flat = (a: Arg[]) => a.flatMap((x) => [...each(x)]).filter((v) => v !== null).map(toNumber);
whole('MULTINOMIAL', 'number1, number2, …', 1, ANY, (a) => { const n = flat(a).map((x) => (x < 0 ? bad()! : Math.trunc(x))); let r = 1, so = 0; for (const k of n) { so += k; r *= combin(so, k); } return Number.isFinite(r) ? r : err('#NUM!'); }); NEVER.add('MULTINOMIAL');
whole('SERIESSUM', 'x, first_power, step, numbers', 4, 4, ([x, n, m, c]) => { const X = num(x), N = num(n), M = num(m), v = sum([...each(c!)].map((k, i) => toNumber(k) * X ** (N + i * M))); return Number.isFinite(v) ? v : err('#NUM!'); }); NEVER.add('SERIESSUM');

// Bits
const B48 = 2 ** 48, bits = (n: number) => { if (n < 0 || n >= B48 || !Number.isInteger(n)) bad(); return BigInt(n); };
for (const [name, f] of [['BITAND', (a: bigint, b: bigint) => a & b], ['BITOR', (a: bigint, b: bigint) => a | b], ['BITXOR', (a: bigint, b: bigint) => a ^ b]] as const) maths(name, 'number1, number2', (a, b) => Number(f(bits(a!), bits(b!))), 2, 2);
const shift = (a: number, k: number) => { k = Math.trunc(k); if (Math.abs(k) > 53) bad(); const n = Number(k >= 0 ? bits(a) << BigInt(k) : bits(a) >> BigInt(-k)); return n >= B48 ? NaN : n; }; maths('BITLSHIFT', 'number, places', (a, k) => shift(a!, k!), 2, 2); maths('BITRSHIFT', 'number, places', (a, k) => shift(a!, -k!), 2, 2);

// Number systems. Ten digits, of which the first one tells a negative number.
const BASES = { BIN: 2, OCT: 8, DEC: 10, HEX: 16 } as const;
for (const [from, a] of Object.entries(BASES)) for (const [to, b] of Object.entries(BASES)) if (from !== to) each1(`${from}2${to}`, b === 10 ? 'number' : 'number, digits', 1, b === 10 ? 1 : 2, (v, places) => {
  if (typeof v === 'boolean') throw err('#VALUE!'); let n: number; if (a === 10) n = Math.trunc(toNumber(v!)); else { const s = toText(v!).trim().toUpperCase(); if (s.length > 10 || !({ 2: /^[01]*$/, 8: /^[0-7]*$/, 16: /^[0-9A-F]*$/ })[a].test(s)) throw err('#NUM!'); n = s ? parseInt(s, a) : 0; if (n >= a ** 10 / 2) n -= a ** 10; }
  if (b === 10) return n; const top = b ** 10; if (n < -top / 2 || n >= top / 2) throw err('#NUM!'); if (n < 0) return (n + top).toString(b).toUpperCase();
  const s = n.toString(b).toUpperCase(); if (places === undefined || places === null) return s; const k = Math.trunc(toNumber(places)); if (k < s.length || k > 10) throw err('#NUM!'); return s.padStart(k, '0');
});
each1('BASE', 'number, base, digits', 2, 3, (v, b, l) => { const n = Math.trunc(toNumber(v!)), r = Math.trunc(toNumber(b!)), k = l === undefined ? 0 : Math.trunc(toNumber(l)); if (n < 0 || n >= 2 ** 53 || r < 2 || r > 36 || k < 0 || k > 255) throw err('#NUM!'); return n.toString(r).toUpperCase().padStart(k, '0'); });
each1('DECIMAL', 'text, base', 2, 2, (v, b) => { const s = toText(v!).trim().toUpperCase(), r = Math.trunc(toNumber(b!)); if (r < 2 || r > 36 || s.length > 255) throw err('#NUM!'); const digits = r === 16 ? s.replace(/^0?X|H$/, '') : s; let n = 0; for (const c of digits) { const d = parseInt(c, 36); if (!(d < r)) throw err('#NUM!'); n = n * r + d; } if (!Number.isFinite(n)) throw err('#NUM!'); return n; });
each1('ARABIC', 'text', 1, 1, (v) => { const s = toText(v!).trim().toUpperCase(), minus = s.startsWith('-'), VALUES: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }, d = [...minus ? s.slice(1) : s].map((c) => VALUES[c] ?? 0); if (d.includes(0) || s.length > 255) throw err('#VALUE!'); const n = d.reduce((t, x, i) => t + (x < (d[i + 1] ?? 0) ? -x : x), 0); return minus ? -n : n; });

// Complex numbers, complexText as 3+4i
type Complex = [re: number, im: number, unit: string];
const complex = (v: Value): Complex => {
  if (typeof v === 'number' || v === null) return [v ?? 0, 0, '']; if (isError(v)) throw v; if (typeof v === 'boolean') throw err('#VALUE!');
  const s = v.trim(), N = String.raw`\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?`, m = new RegExp(`^([+-]?(?:${N}))?(?:([+-]?(?:${N})?)([ij]))?$`).exec(s); if (!s || !m || (m[1] && m[3] && !/^[+-]/.test(m[2]!))) { const only = new RegExp(`^([+-]?(?:${N})?)([ij])$`).exec(s); if (!only) throw err('#NUM!'); return [0, side(only[1]!), only[2]!]; }
  return m[3] && m[1] && m[2] === '' ? [0, Number(m[1]), m[3]] : [Number(m[1] ?? 0), m[3] ? side(m[2]!) : 0, m[3] ?? ''];
};
const side = (s: string) => (s === '' || s === '+' ? 1 : s === '-' ? -1 : Number(s));
const complexText = (re: number, im: number, unit = 'i'): string | number => { if (!Number.isFinite(re) || !Number.isFinite(im)) throw err('#NUM!'); re = tidy(re); im = tidy(im); if (!im) return numberText(re); const i = im === 1 ? '' : im === -1 ? '-' : numberText(im); return re ? `${numberText(re)}${im > 0 ? '+' : ''}${i}${unit}` : `${i}${unit}`; };
const one = (name: string, f: (re: number, im: number, unit: string) => Value) => each1(name, 'complex_number', 1, 1, (v) => { const [a, b, u] = complex(v!), r = f(a, b, u || 'i'); return typeof r === 'number' && !Number.isFinite(r) ? err('#NUM!') : r; });
const angle = (a: number, b: number) => { if (!a && !b) throw err('#DIV/0!'); return Math.atan2(b, a); }, unitOf = (a: string, b: string) => { if (a && b && a !== b) throw err('#VALUE!'); return a || b || 'i'; };
const times = (a: number, b: number, c: number, d: number): [number, number] => [a * c - b * d, a * d + b * c], divided = (a: number, b: number, c: number, d: number): [number, number] => { const n = c * c + d * d; if (!n) throw err('#NUM!'); return [(a * c + b * d) / n, (b * c - a * d) / n]; };
each1('COMPLEX', 'real, imaginary, letter', 2, 3, (a, b, u) => { const unit = u === undefined ? 'i' : toText(u); if (unit !== 'i' && unit !== 'j') throw err('#VALUE!'); return complexText(toNumber(a!), toNumber(b!), unit); });
one('IMREAL', (a) => a); one('IMAGINARY', (_, b) => b); one('IMABS', (a, b) => Math.hypot(a, b)); one('IMARGUMENT', angle); one('IMCONJUGATE', (a, b, u) => complexText(a, -b, u));
one('IMSQRT', (a, b, u) => { if (!a && !b) return '0'; const r = Math.sqrt(Math.hypot(a, b)), t = angle(a, b) / 2; return complexText(r * Math.cos(t), r * Math.sin(t), u); }); one('IMEXP', (a, b, u) => complexText(Math.exp(a) * Math.cos(b), Math.exp(a) * Math.sin(b), u));
for (const [name, by] of [['IMLN', 1], ['IMLOG10', Math.LN10], ['IMLOG2', Math.LN2]] as const) one(name, (a, b, u) => { if (!a && !b) throw err('#NUM!'); return complexText(Math.log(Math.hypot(a, b)) / by, angle(a, b) / by, u); });
const sine = (a: number, b: number): [number, number] => [Math.sin(a) * Math.cosh(b), Math.cos(a) * Math.sinh(b)], cosine = (a: number, b: number): [number, number] => [Math.cos(a) * Math.cosh(b), -Math.sin(a) * Math.sinh(b)], sineH = (a: number, b: number): [number, number] => [Math.sinh(a) * Math.cos(b), Math.cosh(a) * Math.sin(b)], cosineH = (a: number, b: number): [number, number] => [Math.cosh(a) * Math.cos(b), Math.sinh(a) * Math.sin(b)];
one('IMSIN', (a, b, u) => complexText(...sine(a, b), u)); one('IMCOS', (a, b, u) => complexText(...cosine(a, b), u)); one('IMTAN', (a, b, u) => complexText(...divided(...sine(a, b), ...cosine(a, b)), u)); one('IMSINH', (a, b, u) => complexText(...sineH(a, b), u)); one('IMCOSH', (a, b, u) => complexText(...cosineH(a, b), u));
one('IMSEC', (a, b, u) => complexText(...divided(1, 0, ...cosine(a, b)), u)); one('IMCSC', (a, b, u) => complexText(...divided(1, 0, ...sine(a, b)), u)); one('IMCOT', (a, b, u) => complexText(...divided(...cosine(a, b), ...sine(a, b)), u)); one('IMSECH', (a, b, u) => complexText(...divided(1, 0, ...cosineH(a, b)), u)); one('IMCSCH', (a, b, u) => complexText(...divided(1, 0, ...sineH(a, b)), u));
each1('IMPOWER', 'complex_number, power', 2, 2, (v, p) => { const [a, b, u] = complex(v!), n = toNumber(p!); if (!a && !b) { if (n > 0) return '0'; throw err('#NUM!'); } const r = Math.hypot(a, b) ** n, t = angle(a, b) * n; return complexText(r * Math.cos(t), r * Math.sin(t), u || 'i'); });
each1('IMDIV', 'complex1, complex2', 2, 2, (v, w) => { const [a, b, u] = complex(v!), [c, d, x] = complex(w!); return complexText(...divided(a, b, c, d), unitOf(u, x)); }); each1('IMSUB', 'complex1, complex2', 2, 2, (v, w) => { const [a, b, u] = complex(v!), [c, d, x] = complex(w!); return complexText(a - c, b - d, unitOf(u, x)); });
for (const [name, start, f] of [['IMSUM', [0, 0], (a: number, b: number, c: number, d: number): [number, number] => [a + c, b + d]], ['IMPRODUCT', [1, 0], times]] as const) { whole(name, 'complex1, complex2, …', 1, ANY, (args) => { let at: [number, number] = [start[0], start[1]], u = ''; for (const x of args) for (const v of each(x)) { if (v === null) continue; const [c, d, w] = complex(v); u = u && w ? unitOf(u, w) : u || w; at = f(at[0], at[1], c, d); } return complexText(at[0], at[1], u || 'i'); }); NEVER.add(name); }

// Bessel functions, by their integrals: the trapezoid rule is nearly exact for whole periods and for tails that fall off quickly.
const order = (n: number) => { n = Math.trunc(n); if (n < 0 || n > 1000) bad(); return n; }, around = (f: (t: number) => number) => { const N = 400; let s = (f(0) + f(Math.PI)) / 2; for (let k = 1; k < N; k++) s += f((k * Math.PI) / N); return s / N; };
maths('BESSELJ', 'x, order', (x, n) => { const k = order(n!); return around((t) => Math.cos(k * t - x! * Math.sin(t))); }, 2, 2); maths('BESSELI', 'x, order', (x, n) => { const k = order(n!); return around((t) => Math.exp(x! * Math.cos(t)) * Math.cos(k * t)); }, 2, 2);
const tail = (f: (t: number) => number) => { const h = 1 / 256; let s = f(0) / 2; for (let k = 1; k < 20_000; k++) { const v = f(k * h); s += v; if (Math.abs(v) <= 1e-18 * Math.abs(s) && k > 256) break; } return s * h; };
maths('BESSELK', 'x, order', (x, n) => { const k = order(n!); if (x! <= 0) return NaN; return tail((t) => Math.exp(-x! * Math.cosh(t)) * Math.cosh(k * t)); }, 2, 2);
maths('BESSELY', 'x, order', (x, n) => {
  const k = order(n!); if (x! <= 0) return NaN;
  // Y0 and Y1 by series near zero and by integrals further out, and from there upwards.
  const low = (m: 0 | 1): number => { const N = 6000, h = Math.PI / N; let a = 0; const f = (t: number) => Math.sin(x! * Math.sin(t) - m * t); for (let i = 0; i < N; i += 2) a += f(i * h) + 4 * f((i + 1) * h) + f((i + 2) * h); a *= h / 3; const H = 1 / 2000, g = (t: number) => (Math.exp(m * t) + (m ? -1 : 1) * Math.exp(-m * t)) * Math.exp(-x! * Math.sinh(t)); let b = 0; for (let i = 0; i < 60_000; i += 2) { const v = g(i * H) + 4 * g((i + 1) * H) + g((i + 2) * H); b += v; if (Math.abs(v) < 1e-18 * Math.abs(b)) break; } return (a - (b * H) / 3) / Math.PI; };
  let a = low(0); if (!k) return a; let b = low(1); for (let i = 1; i < k; i++) [a, b] = [b, (2 * i * b) / x! - a]; return b;
}, 2, 2);

// Units
const UNITS: Record<string, [kind: string, factor: number, small?: 1 | 2]> = {
  g: ['mass', 1, 1], sg: ['mass', 14593.9029372064], lbm: ['mass', 453.59237], u: ['mass', 1.66053100460465e-24, 1], ozm: ['mass', 28.349523125], grain: ['mass', 0.06479891], cwt: ['mass', 45359.237], shweight: ['mass', 45359.237], uk_cwt: ['mass', 50802.34544], lcwt: ['mass', 50802.34544], hweight: ['mass', 50802.34544], stone: ['mass', 6350.29318], ton: ['mass', 907184.74], uk_ton: ['mass', 1016046.9088], LTON: ['mass', 1016046.9088], brton: ['mass', 1016046.9088],
  m: ['length', 1, 1], mi: ['length', 1609.344], Nmi: ['length', 1852], in: ['length', 0.0254], ft: ['length', 0.3048], yd: ['length', 0.9144], ang: ['length', 1e-10, 1], ell: ['length', 1.143], ly: ['length', 9460730472580800, 1], parsec: ['length', 30856775812815500, 1], pc: ['length', 30856775812815500, 1], Picapt: ['length', 0.0254 / 72], Pica: ['length', 0.0254 / 72], pica: ['length', 0.0254 / 6], survey_mi: ['length', 1609.34721869444],
  yr: ['time', 31557600], day: ['time', 86400], d: ['time', 86400], hr: ['time', 3600], mn: ['time', 60], min: ['time', 60], sec: ['time', 1, 1], s: ['time', 1, 1],
  Pa: ['pressure', 1, 1], p: ['pressure', 1, 1], atm: ['pressure', 101325, 1], at: ['pressure', 101325, 1], mmHg: ['pressure', 133.322, 1], psi: ['pressure', 6894.75729316836], Torr: ['pressure', 133.322368421053],
  N: ['force', 1, 1], dyn: ['force', 1e-5, 1], dy: ['force', 1e-5, 1], lbf: ['force', 4.4482216152605], pond: ['force', 0.00980665, 1],
  J: ['energy', 1, 1], e: ['energy', 1e-7, 1], c: ['energy', 4.184, 1], cal: ['energy', 4.1868, 1], eV: ['energy', 1.60217648740000e-19, 1], ev: ['energy', 1.60217648740000e-19, 1], HPh: ['energy', 2684519.53769617], hh: ['energy', 2684519.53769617], Wh: ['energy', 3600, 1], wh: ['energy', 3600, 1], flb: ['energy', 1.3558179483314], BTU: ['energy', 1055.05585262], btu: ['energy', 1055.05585262],
  HP: ['power', 745.69987158227], h: ['power', 745.69987158227], PS: ['power', 735.49875], W: ['power', 1, 1], w: ['power', 1, 1], T: ['magnetism', 1, 1], ga: ['magnetism', 1e-4, 1],
  tsp: ['volume', 4.92892159375e-6], tspm: ['volume', 5e-6], tbs: ['volume', 1.478676478125e-5], oz: ['volume', 2.95735295625e-5], cup: ['volume', 2.365882365e-4], pt: ['volume', 4.73176473e-4], us_pt: ['volume', 4.73176473e-4], uk_pt: ['volume', 5.6826125e-4], qt: ['volume', 9.46352946e-4], uk_qt: ['volume', 1.1365225e-3], gal: ['volume', 3.785411784e-3], uk_gal: ['volume', 4.54609e-3], l: ['volume', 1e-3, 1], L: ['volume', 1e-3, 1], lt: ['volume', 1e-3, 1], barrel: ['volume', 0.158987294928], bushel: ['volume', 0.03523907016688], MTON: ['volume', 1.13267386368], GRT: ['volume', 2.8316846592], regton: ['volume', 2.8316846592],
  ha: ['area', 1e4], us_acre: ['area', 4046.87260987425], uk_acre: ['area', 4046.8564224], ar: ['area', 100, 1], Morgen: ['area', 2500], bit: ['data', 1, 2], byte: ['data', 8, 2], mph: ['speed', 0.44704], kn: ['speed', 1852 / 3600], admkn: ['speed', 0.514773333333333], 'm/s': ['speed', 1, 1], 'm/sec': ['speed', 1, 1], 'm/h': ['speed', 1 / 3600, 1], 'm/hr': ['speed', 1 / 3600, 1],
};
for (const [u, f] of [['ang', 1e-10], ['ft', 0.3048], ['in', 0.0254], ['ly', 9460730472580800], ['m', 1], ['mi', 1609.344], ['Nmi', 1852], ['Pica', 0.0254 / 72], ['Picapt', 0.0254 / 72], ['yd', 0.9144]] as const) for (const [p, kind] of [[2, 'area'], [3, 'volume']] as const) UNITS[`${u}^${p}`] = UNITS[`${u}${p}`] = [kind, f ** p];
const SMALL: Record<string, number> = { Y: 1e24, Z: 1e21, E: 1e18, P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, h: 1e2, da: 10, e: 10, d: 0.1, c: 0.01, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18, z: 1e-21, y: 1e-24 }, DATA: Record<string, number> = { Yi: 2 ** 80, Zi: 2 ** 70, Ei: 2 ** 60, Pi: 2 ** 50, Ti: 2 ** 40, Gi: 2 ** 30, Mi: 2 ** 20, ki: 2 ** 10 }, HEAT: Record<string, [number, number]> = { C: [1, 273.15], cel: [1, 273.15], F: [5 / 9, 459.67], fah: [5 / 9, 459.67], K: [1, 0], kel: [1, 0], Rank: [5 / 9, 0], Reau: [1.25, 218.52] };
const unit = (s: string): [string, number] => {
  const u = Object.hasOwn(UNITS, s) ? UNITS[s] : undefined; if (u) return [u[0], u[1]]; const power = /\^?([23])$/.exec(s);
  for (const [list, need] of [[DATA, 2], [SMALL, 1]] as const) for (const [p, f] of Object.entries(list)) if (s.startsWith(p)) { const rest = s.slice(p.length), x = Object.hasOwn(UNITS, rest) ? UNITS[rest] : undefined; if (x?.[2] === need || (x?.[2] && need === 1)) return [x![0], x![1] * f]; if (x && power && /^(?:m|ly|ang)\^?[23]$/.test(rest) && need === 1) return [x[0], x[1] * f ** Number(power[1])]; }
  throw err('#N/A');
};
each1('CONVERT', 'number, from_unit, to_unit', 3, 3, (v, a, b) => { const n = toNumber(v!), x = toText(a!), y = toText(b!); if (Object.hasOwn(HEAT, x) && Object.hasOwn(HEAT, y)) { if (x === y) return n; const p = HEAT[x]!, q = HEAT[y]!; return tidy(((n + p[1]) * p[0]) / q[0] - q[1]); } const [k, f] = unit(x), [l, g] = unit(y); if (k !== l) throw err('#N/A'); return x === y ? n : tidy((n * f) / g); });

// Words
const quoted = (v: Value) => (typeof v === 'string' ? `"${v.replaceAll('"', '""')}"` : valueText(v)), strict = (a: Arg | undefined) => { const n = num(a); if (n !== 0 && n !== 1) throw err('#VALUE!'); return n === 1; };
FUNCTIONS.VALUETOTEXT = { min: 1, max: 2, hint: 'value, strict', run: (a) => { const exact = strict(a[1]?.()); let v: Arg; try { v = a[0]!(); } catch (e) { if (!isError(e)) throw e; v = e; } const say = (x: Value) => (exact ? quoted(x) : textOf(x)); return isGrid(v) ? grid(Array.from({ length: v.rows }, (_, r) => Array.from({ length: (v as Grid).cols }, (_x, c) => say((v as Grid).at(r, c))))) : say(v); } };
whole('ARRAYTOTEXT', 'range, strict', 1, 2, ([a, k]) => { const g = table(a), exact = strict(k), rows = Array.from({ length: g.rows }, (_, r) => Array.from({ length: g.cols }, (_x, c) => (exact ? quoted(g.at(r, c)) : textOf(g.at(r, c))))), s = exact ? `{${rows.map((r) => r.join(',')).join(';')}}` : rows.flat().join(', '); if (s.length > 32_767) throw err('#VALUE!'); return s; }); NEVER.add('ARRAYTOTEXT');
each1('DOLLAR', 'number, decimals', 1, 2, (v, d) => { const p = d === undefined ? 2 : Math.trunc(toNumber(d)), n = toNumber((FUNCTIONS.ROUND!.run([() => toNumber(v!), () => p], undefined as never)) as Value), s = `$${written(Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: Math.max(0, p), maximumFractionDigits: Math.max(0, p) }))}`; return n < 0 ? `(${s})` : s; });
each1('ENCODEURL', 'text', 1, 1, (v) => { try { return encodeURIComponent(toText(v!)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`); } catch { throw err('#VALUE!'); } });
const patterns = new Map<string, Pattern>(), pattern = (p: Value, any: Value | undefined) => { const s = toText(p), i = any !== undefined && toNumber(any) === 1, key = `${i}${s}`; let x = patterns.get(key); if (!x) { try { x = new Pattern(s, i); } catch (e) { if (e instanceof PatternError) throw err('#VALUE!'); throw e; } if (patterns.size > 100) patterns.clear(); patterns.set(key, x); } return x; };
const tried = <T>(f: () => T): T => { try { return f(); } catch (e) { if (e instanceof PatternError) throw err('#VALUE!'); throw e; } };
each1('REGEXTEST', 'text, pattern, ignore_capitals', 2, 3, (v, p, any) => tried(() => pattern(p!, any).find([...toText(v!)]) !== null));
FUNCTIONS.REGEXEXTRACT = { min: 2, max: 4, hint: 'text, pattern, 0 first 1 all 2 groups, ignore_capitals', run: (a) => {
  const mode = num(a[2]?.()), any = a[3] ? single(a[3]()) : undefined, p = single(a[1]!()), text = a[0]!(), x = pattern(p, any); if (mode < 0 || mode > 2) throw err('#VALUE!');
  const first = (v: Value) => { const s = [...toText(v)], m = tried(() => x.find(s)); if (!m) return err('#N/A'); return s.slice(m[0], m[1]).join(''); };
  if (mode === 0) return isGrid(text) ? grid(Array.from({ length: text.rows }, (_, r) => Array.from({ length: text.cols }, (_x, c) => { const v = text.at(r, c); return isError(v) ? v : first(v); }))) : first(text);
  const s = [...toText(single(text))]; if (mode === 1) { const all = tried(() => [...x.all(s)]).map((m) => [s.slice(m[0], m[1]).join('')]); if (!all.length) throw err('#N/A'); return grid(all); }
  const m = tried(() => x.find(s)); if (!m) throw err('#N/A'); return x.groups ? grid([Array.from({ length: x.groups }, (_, i) => (m[i * 2 + 2]! < 0 ? '' : s.slice(m[i * 2 + 2], m[i * 2 + 3]).join('')))]) : s.slice(m[0], m[1]).join('');
} }; ALWAYS.add('REGEXEXTRACT');
each1('REGEXREPLACE', 'text, pattern, new, which, ignore_capitals', 3, 5, (v, p, n, k, any) => {
  const s = [...toText(v!)], x = pattern(p!, any), to = toText(n!), which = k === undefined ? 0 : Math.trunc(toNumber(k)), all = tried(() => [...x.all(s)]), chosen = which === 0 ? all : all.at(which > 0 ? which - 1 : which) ? [all.at(which > 0 ? which - 1 : which)!] : []; let out = '', at = 0;
  for (const m of chosen) { out += s.slice(at, m[0]).join('') + to.replace(/\$(?:\{(\d+)\}|(\d)|\$)/g, (_all, a?: string, b?: string) => { const g = a ?? b; if (g === undefined) return '$'; const i = Number(g); if (i > x.groups) throw err('#VALUE!'); return m[i * 2]! < 0 ? '' : s.slice(m[i * 2], m[i * 2 + 1]).join(''); }); at = m[1]!; }
  out += s.slice(at).join(''); if (out.length > 32_767) throw err('#VALUE!'); return out;
});

// Places
whole('FORMULATEXT', 'cell', 1, 1, ([a], ctx) => { if (!isGrid(a) || !a.on) throw err('#VALUE!'); return ctx.formulaAt(a.on.sheet, a.on.q.r1, a.on.q.c1) ?? err('#N/A'); });
whole('SHEET', 'place', 0, 1, ([a], ctx) => { const id = a === undefined ? ctx.sheet : isGrid(a) && a.on ? a.on.sheet : ctx.sheetId(toText(single(a))); const i = id === undefined ? -1 : ctx.sheets().indexOf(id); return i < 0 ? err('#N/A') : i + 1; }); whole('SHEETS', '', 0, 1, (_, ctx) => ctx.sheets().length);
whole('ISREF', 'value', 1, 1, ([a]) => isGrid(a) && !!a.on); whole('AREAS', 'range', 1, 1, ([a]) => (isGrid(a) && a.on ? 1 : err('#VALUE!'))); for (const n of ['FORMULATEXT', 'SHEET', 'SHEETS', 'ISREF', 'AREAS', 'CELL', 'AGGREGATE', 'PERCENTOF', 'TRIMRANGE']) { PLACES.add(n); if (n !== 'TRIMRANGE') NEVER.add(n); }
FUNCTIONS.ISREF!.run = (a, ctx) => { let v: Arg; try { v = a[0]!(); } catch (e) { if (isError(e)) return false; throw e; } void ctx; return isGrid(v) && !!v.on; };
whole('CELL', 'what, cell', 1, 2, ([k, a], ctx) => {
  const g = a ?? ctx.range(ctx.sheet, { r1: ctx.r, c1: ctx.c, r2: ctx.r, c2: ctx.c }); if (!isGrid(g) || !g.on) throw err('#VALUE!'); const { q, sheet } = g.on, v = g.at(0, 0);
  switch (toText(single(k!)).toLowerCase()) { case 'row': return q.r1 + 1; case 'col': return q.c1 + 1; case 'contents': return v ?? 0; case 'type': return v === null ? 'b' : typeof v === 'string' ? 'l' : 'v'; case 'address': { const p = FUNCTIONS.ADDRESS!.run([() => q.r1 + 1, () => q.c1 + 1], ctx); return sheet === ctx.sheet ? p : `${/^[\p{L}_][\p{L}\p{N}_]*$/u.test(ctx.sheetName(sheet)) ? ctx.sheetName(sheet) : `'${ctx.sheetName(sheet).replaceAll("'", "''")}'`}!${toText(single(p))}`; } default: throw err('#VALUE!'); }
});
whole('AGGREGATE', 'kind, skip, range, position', 3, ANY, ([k, o, ...rest], ctx) => {
  const code = Math.trunc(num(k)), skip = Math.trunc(num(o)), name = ['AVERAGE', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'PRODUCT', 'STDEV.S', 'STDEV.P', 'SUM', 'VAR.S', 'VAR.P', 'MEDIAN', 'MODE.SNGL', 'LARGE', 'SMALL', 'PERCENTILE.INC', 'QUARTILE.INC', 'PERCENTILE.EXC', 'QUARTILE.EXC'][code - 1]; if (!name || skip < 0 || skip > 7) throw err('#VALUE!');
  const nested = skip < 4, rows = skip % 2 === 1, wrong = [2, 3, 6, 7].includes(skip), kept: Value[] = [], two = code >= 14, places = two ? rest.slice(0, 1) : rest; if (two && rest.length < 2) throw err('#VALUE!');
  for (const a of places) { const g = table(a); if (!g.on && !two) throw err('#VALUE!'); for (let r = 0; r < g.rows; r++) { if (rows && g.on && ctx.hidden(g.on.sheet, g.on.q.r1 + r)) continue; for (let c = 0; c < g.cols; c++) { if (nested && g.on && ctx.isSubtotal(g.on.sheet, g.on.q.r1 + r, g.on.q.c1 + c)) continue; const v = g.at(r, c); if (!(wrong && isError(v))) kept.push(v); } } }
  return FUNCTIONS[name]!.run([() => grid([kept.length ? kept : [null]]), ...(two ? [() => rest[1]!] : [])], ctx);
});
whole('PERCENTOF', 'part, whole', 2, 2, ([a, b]) => { const add = (x: Arg) => sum([...each(x)].filter((v): v is number => { if (isError(v)) throw v; return typeof v === 'number'; })), all = add(b!); if (!all) throw err('#DIV/0!'); return add(a!) / all; });
whole('TRIMRANGE', 'range, rows, columns', 1, 3, ([a, x, y]) => {
  const g = table(a), rows = num(x, 3), cols = num(y, 3), empty = (r1: number, r2: number, c1: number, c2: number) => { for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (g.at(r, c) !== null) return false; return true; }; let r1 = 0, r2 = g.rows - 1, c1 = 0, c2 = g.cols - 1;
  while (rows & 2 && r2 > r1 && empty(r2, r2, c1, c2)) r2--; while (rows & 1 && r1 < r2 && empty(r1, r1, c1, c2)) r1++; while (cols & 2 && c2 > c1 && empty(r1, r2, c2, c2)) c2--; while (cols & 1 && c1 < c2 && empty(r1, r2, c1, c1)) c1++;
  if (empty(r1, r2, c1, c2)) throw err('#REF!'); return { rows: r2 - r1 + 1, cols: c2 - c1 + 1, at: (r, c) => g.at(r1 + r, c1 + c), from: (r, c) => (g.from ? g.from(r1 + r, c1 + c) : g.on ? { sheet: g.on.sheet, r: g.on.q.r1 + r1 + r, c: g.on.q.c1 + c1 + c } : undefined) } as Grid;
}); ALWAYS.add('TRIMRANGE');
