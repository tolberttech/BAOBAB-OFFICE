/** The curves behind the statistical functions: gamma, beta, and turning a share back into the value it belongs to. */
import { err } from '../values.ts';

const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
/** The logarithm of the gamma function, for positive numbers. */
export function lnGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x);
  // From about ten on, this short series is exact to the last digit.
  if (x >= 10) { const z = 1 / (x * x); return (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + (1 / x) * (1 / 12 - z * (1 / 360 - z * (1 / 1260 - z * (1 / 1680 - z * (1 / 1188 - z * (691 / 360360)))))); }
  let a = LANCZOS[0]!; const t = x + 6.5; for (let i = 1; i < 9; i++) a += LANCZOS[i]! / (x - 1 + i); return 0.5 * Math.log(2 * Math.PI) + (x - 0.5) * Math.log(t) - t + Math.log(a);
}
export function gamma(x: number): number {
  if (x === Math.floor(x)) { if (x <= 0 || x > 171) return NaN; let f = 1; for (let i = 2; i < x; i++) f *= i; return f; }
  return x < 0.5 ? Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x)) : Math.exp(lnGamma(x));
}
const TINY = 1e-300;
/** The share of the gamma curve of shape `a` up to `x`, and what is left above it. Each is worked out by the way that is exact there. */
export function gammaP(a: number, x: number): number { return x <= 0 ? 0 : x < a + 1 ? series(a, x) : 1 - fraction(a, x); }
export function gammaQ(a: number, x: number): number { return x <= 0 ? 1 : x < a + 1 ? 1 - series(a, x) : fraction(a, x); }
function series(a: number, x: number): number { let term = 1 / a, total = term; for (let k = 1; k < 100_000; k++) { term *= x / (a + k); total += term; if (Math.abs(term) < Math.abs(total) * 1e-17) break; } return Math.min(1, total * Math.exp(-x + a * Math.log(x) - lnGamma(a))); }
function fraction(a: number, x: number): number { let b = x + 1 - a, c = 1 / TINY, d = 1 / b, h = d; for (let i = 1; i < 100_000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < TINY) d = TINY; c = b + an / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d; const by = d * c; h *= by; if (Math.abs(by - 1) < 1e-16) break; } return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h; }

export const lnBeta = (a: number, b: number) => lnGamma(a) + lnGamma(b) - lnGamma(a + b);
/** The share of the beta curve up to `x`. `y` is 1 - x, given when it is known more exactly. */
export function beta(x: number, a: number, b: number, y = 1 - x): number {
  if (x <= 0) return 0; if (y <= 0) return 1; if (x > (a + 1) / (a + b + 2)) return 1 - beta(y, b, a, x);
  let c = 1, d = 1 - ((a + b) * x) / (a + 1); if (Math.abs(d) < TINY) d = TINY; d = 1 / d; let h = d;
  for (let m = 1; m < 100_000; m++) { let n = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)); d = 1 + n * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + n / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d; h *= d * c; n = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)); d = 1 + n * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + n / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d; const by = d * c; h *= by; if (Math.abs(by - 1) < 1e-16) break; }
  return (Math.exp(a * Math.log(x) + b * Math.log(y) - lnBeta(a, b)) * h) / a;
}

/** The place where a rising curve reaches `want`, between two borders. An endless border is looked for first. */
export function solve(rising: (x: number) => number, want: number, lo: number, hi: number): number {
  if (hi === Infinity) { hi = Math.max(1, lo + 1); let n = 0; while (rising(hi) < want) { lo = hi; hi *= 2; if (++n > 1100) throw err('#NUM!'); } }
  if (lo === -Infinity) { lo = Math.min(-1, hi - 1); let n = 0; while (rising(lo) > want) { hi = lo; lo *= 2; if (++n > 1100) throw err('#NUM!'); } }
  for (let i = 0; i < 1200; i++) { const m = lo + (hi - lo) / 2; if (m <= lo || m >= hi) break; if (rising(m) < want) lo = m; else hi = m; if (hi - lo <= 1e-16 * Math.abs(hi)) break; }
  return lo + (hi - lo) / 2;
}
