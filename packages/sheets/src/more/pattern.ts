/**
 * Patterns for REGEXTEST and its sisters. The search inside browsers can take for ever on a pattern such as (a+)+b, and one such cell
 * would freeze the file for everybody who opens it. This one walks through the text once, following all possibilities side by side, so its
 * time only grows with the length of the text times that of the pattern. It has no backreferences and does not look ahead or behind.
 */
type Test = (c: string, i: number, s: string[]) => boolean;
type Step = { do: 'take'; test: Test } | { do: 'check'; test: (i: number, s: string[]) => boolean } | { do: 'fork'; a: number; b: number } | { do: 'go'; a: number } | { do: 'save'; n: number } | { do: 'end' };
type Part = { t: 'char'; test: Test } | { t: 'check'; test: (i: number, s: string[]) => boolean } | { t: 'all'; parts: Part[] } | { t: 'one'; of: Part[] } | { t: 'times'; part: Part; min: number; max: number; lazy: boolean } | { t: 'group'; n: number; part: Part };
export class PatternError extends Error {}
const MOST = 2000, WORK = 20_000_000, word = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_]/u.test(c), CLASSES: Record<string, Test> = { d: (c) => c >= '0' && c <= '9', w: (c) => /[A-Za-z0-9_]/.test(c), s: (c) => /\s/.test(c), D: (c) => !(c >= '0' && c <= '9'), W: (c) => !/[A-Za-z0-9_]/.test(c), S: (c) => !/\s/.test(c) };

export class Pattern {
  readonly groups: number; private steps: Step[] = [];
  constructor(source: string, any = false) {
    let i = 0, groups = 0; const s = [...source], fail = (): never => { throw new PatternError(); }, fold = (c: string) => (any ? c.toLowerCase() : c);
    if (source.startsWith('(?i)')) { any = true; i = 4; }
    const same = (x: string): Test => { const y = fold(x); return (c) => fold(c) === y; };
    const escaped = (inSet: boolean): { test: Test; char?: string } => {
      const c = s[i++] ?? fail(); if (CLASSES[c]) return { test: CLASSES[c]! }; const plain = ({ n: '\n', r: '\r', t: '\t', f: '\f', v: '\v', ...(inSet ? { b: '\b' } : {}) } as Record<string, string>)[c]; if (plain) return { test: same(plain), char: plain };
      if (c === 'x' || c === 'u') { const braces = s[i] === '{', end = braces ? s.indexOf('}', i) : i + (c === 'x' ? 2 : 4), hex = s.slice(braces ? i + 1 : i, end).join(''); if (!/^[0-9a-f]{1,6}$/i.test(hex) || parseInt(hex, 16) > 0x10ffff) fail(); i = braces ? end + 1 : end; const char = String.fromCodePoint(parseInt(hex, 16)); return { test: same(char), char }; }
      if (c === 'p' || c === 'P') { const end = s.indexOf('}', i), name = s.slice(i + 1, end).join(''); if (s[i] !== '{' || !/^(?:L|Lu|Ll|Lt|Lm|Lo|M|N|Nd|P|S|Z)$/.test(name)) fail(); i = end + 1; const r = new RegExp(`${c === 'p' ? '' : '^'}\\p{${name}}`, 'u'), no = new RegExp(`\\p{${name}}`, 'u'); return { test: c === 'p' ? (x) => r.test(x) : (x) => !no.test(x) }; }
      if (/[\p{L}\p{N}]/u.test(c)) fail(); return { test: same(c), char: c };
    };
    const set = (): Test => {
      const not = s[i] === '^'; if (not) i++; const tests: Test[] = []; let first = true;
      for (;;) {
        let c = s[i++] ?? fail(); if (c === ']' && !first) break; first = false; let from: string | undefined = c, test: Test;
        if (c === '[' && s[i] === ':') { const end = s.join('').indexOf(':]', i), name = s.slice(i + 1, end).join(''), r = ({ alpha: /\p{L}/u, digit: /\p{Nd}/u, alnum: /[\p{L}\p{Nd}]/u, space: /\s/, upper: /\p{Lu}/u, lower: /\p{Ll}/u, punct: /[\p{P}\p{S}]/u } as Record<string, RegExp>)[name]; if (!r) fail(); tests.push((x) => r!.test(x)); i = end + 2; continue; }
        if (c === '\\') { const e = escaped(true); from = e.char; test = e.test; } else test = same(c);
        if (from !== undefined && s[i] === '-' && s[i + 1] !== ']' && s[i + 1] !== undefined) { i++; c = s[i++]!; const to = c === '\\' ? escaped(true).char ?? fail() : c, a = from.codePointAt(0)!, b = to.codePointAt(0)!; if (a > b) fail(); const inside = (x: string) => { const n = x.codePointAt(0)!; return n >= a && n <= b; }; test = any ? (x) => inside(x) || inside(x.toLowerCase()) || inside(x.toUpperCase()) : inside; }
        tests.push(test);
      }
      return (c, at, all) => tests.some((f) => f(c, at, all)) !== not;
    };
    const atom = (): Part => {
      const c = s[i++]!;
      if (c === '(') {
        let n = 0; if (s[i] === '?') { if (s[i + 1] === ':') i += 2; else if ((s[i + 1] === '<' || (s[i + 1] === 'P' && s[i + 2] === '<')) && !/[=!]/.test(s[i + (s[i + 1] === 'P' ? 3 : 2)] ?? '=')) { i = s.indexOf('>', i) + 1; if (!i) fail(); n = ++groups; } else fail(); } else n = ++groups;
        const part = either(); if (s[i++] !== ')') fail(); return n ? { t: 'group', n, part } : part;
      }
      if (c === '[') return { t: 'char', test: set() }; if (c === '.') return { t: 'char', test: (x) => x !== '\n' };
      if (c === '^') return { t: 'check', test: (at) => at === 0 }; if (c === '$') return { t: 'check', test: (at, all) => at === all.length || (at === all.length - 1 && all[at] === '\n') };
      if (c === '\\') { if (s[i] === 'b' || s[i] === 'B') { const want = s[i++] === 'b'; return { t: 'check', test: (at, all) => (word(all[at - 1]) !== word(all[at])) === want }; } return { t: 'char', test: escaped(false).test }; }
      if ('*+?)|'.includes(c)) fail(); return { t: 'char', test: same(c) };
    };
    const line = (): Part => {
      const parts: Part[] = [];
      while (i < s.length && s[i] !== '|' && s[i] !== ')') {
        let part = atom(); const rest = s.slice(i, i + 12).join(''), m = /^(?:[*+?]|\{(\d{1,4})(?:(,)(\d{0,4}))?\})/.exec(rest);
        if (m) { i += m[0].length; const lazy = s[i] === '?'; if (lazy) i++; else if (s[i] === '+') fail(); const min = m[0] === '*' || m[0] === '?' ? 0 : m[0] === '+' ? 1 : Number(m[1]), max = m[0] === '?' ? 1 : m[1] === undefined ? Infinity : m[2] ? (m[3] ? Number(m[3]) : Infinity) : min; if (min > max || part.t === 'check') fail(); part = { t: 'times', part, min, max, lazy }; if (/^(?:[*+?]|\{\d)/.test(s.slice(i, i + 2).join(''))) fail(); }
        parts.push(part);
      }
      return { t: 'all', parts };
    };
    let depth = 0; const either = (): Part => { if (++depth > 60) fail(); const of = [line()]; while (s[i] === '|') { i++; of.push(line()); } depth--; return of.length > 1 ? { t: 'one', of } : of[0]!; };
    const root = either(); if (i < s.length) fail(); this.groups = groups;
    const out = this.steps, add = (x: Step) => { if (out.length >= MOST) fail(); return out.push(x) - 1; };
    const write = (p: Part): void => {
      switch (p.t) {
        case 'char': add({ do: 'take', test: p.test }); return; case 'check': add({ do: 'check', test: p.test }); return; case 'all': p.parts.forEach(write); return;
        case 'group': add({ do: 'save', n: p.n * 2 }); write(p.part); add({ do: 'save', n: p.n * 2 + 1 }); return;
        case 'one': { const ends: number[] = []; p.of.forEach((x, k) => { if (k === p.of.length - 1) { write(x); return; } const fork = add({ do: 'fork', a: out.length + 1, b: 0 }); write(x); ends.push(add({ do: 'go', a: 0 })); (out[fork] as { b: number }).b = out.length; }); for (const e of ends) (out[e] as { a: number }).a = out.length; return; }
        case 'times': {
          for (let k = 0; k < p.min; k++) write(p.part); const forks: number[] = [], fork = () => { forks.push(add({ do: 'fork', a: 0, b: 0 })); }, tie = (f: number, on: number, off: number) => { out[f] = p.lazy ? { do: 'fork', a: off, b: on } : { do: 'fork', a: on, b: off }; };
          if (p.max === Infinity) { const top = out.length; fork(); write(p.part); add({ do: 'go', a: top }); tie(forks[0]!, top + 1, out.length); return; }
          for (let k = p.min; k < p.max; k++) { fork(); write(p.part); } for (const f of forks) tie(f, f + 1, out.length);
        }
      }
    };
    write(root); add({ do: 'end' });
  }
  /** Steps taken for one cell. The count is the same on every device, and so is the result. */
  private work = 0;
  /** The first place at or after `from`, as pairs of places in the text split into characters: the whole, then each group (-1 when it took no part). */
  find(s: string[], from = 0, on = false): number[] | null {
    if (!on) this.work = 0;
    const { steps } = this, size = (this.groups + 1) * 2; let found: number[] | null = null, now: { at: number; saved: number[] }[] = [];
    const mark = new Int32Array(steps.length).fill(-1);
    const follow = (list: typeof now, at0: number, saved0: number[], i: number) => {
      const wait: { at: number; saved: number[] }[] = [{ at: at0, saved: saved0 }];
      while (wait.length) { const { at, saved } = wait.pop()!; if (++this.work > WORK) throw new PatternError(); if (mark[at] === i) continue; mark[at] = i; const x = steps[at]!; if (x.do === 'go') wait.push({ at: x.a, saved }); else if (x.do === 'fork') wait.push({ at: x.b, saved }, { at: x.a, saved }); else if (x.do === 'save') { const next = saved.slice(); next[x.n] = i; wait.push({ at: at + 1, saved: next }); } else if (x.do === 'check') { if (x.test(i, s)) wait.push({ at: at + 1, saved }); } else list.push({ at, saved }); }
    };
    for (let i = from; i <= s.length; i++) {
      if (!found) { const saved = Array<number>(size).fill(-1); saved[0] = i; follow(now, 0, saved, i); }
      const next: typeof now = [];
      for (const { at, saved } of now) { const x = steps[at]!; if (x.do === 'end') { found = saved.slice(); found[1] = i; break; } if (i < s.length && x.do === 'take' && x.test(s[i]!, i, s)) follow(next, at + 1, saved, i + 1); }
      now = next; if (found && !now.length) break;
    }
    return found;
  }
  *all(s: string[]): Generator<number[]> { this.work = 0; for (let i = 0; i <= s.length;) { const m = this.find(s, i, true); if (!m) return; yield m; i = m[1]! > m[0]! ? m[1]! : m[1]! + 1; } }
}
