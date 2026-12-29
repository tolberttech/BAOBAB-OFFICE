/** Values of a pivot table that people work out themselves, such as [Sales] - [Costs]. A name in brackets is the sum of that column in the group; [Average of Price] and the like work too. */
export type OwnValue = { t: 'number'; v: number } | { t: 'field'; name: string } | { t: 'minus'; a: OwnValue } | { t: 'op'; op: '+' | '-' | '*' | '/' | '^'; a: OwnValue; b: OwnValue };

/** Reads the calculation, or gives null when it cannot be read. */
export function readOwn(text: string): OwnValue | null {
  const t: string[] = []; let rest = text.trim(); if (!rest || rest.length > 500) return null;
  while (rest) { const m = /^(?:\[[^[\]]{1,300}\]|\d+(?:\.\d+)?|\.\d+|[-+*/^()%])/.exec(rest); if (!m) return null; t.push(m[0]); rest = rest.slice(m[0].length).trimStart(); }
  let i = 0, deep = 0; const bad = Symbol();
  const one = (): OwnValue => {
    const x = t[i++]; let out: OwnValue; if (x === undefined || ++deep > 60) throw bad;
    if (x === '-') out = { t: 'minus', a: power() }; else if (x === '+') out = power(); else if (x === '(') { out = sum(); if (t[i++] !== ')') throw bad; } else if (x[0] === '[') out = { t: 'field', name: x.slice(1, -1).trim() }; else if (/^[\d.]/.test(x)) out = { t: 'number', v: Number(x) }; else throw bad;
    while (t[i] === '%') { i++; out = { t: 'op', op: '/', a: out, b: { t: 'number', v: 100 } }; } deep--; return out;
  };
  const chain = (next: () => OwnValue, ops: string) => (): OwnValue => { let a = next(); while (t[i] && ops.includes(t[i]!)) { const op = t[i++] as '+'; a = { t: 'op', op, a, b: next() }; } return a; };
  const power = chain(one, '^'), times = chain(power, '*/'), sum = chain(times, '+-');
  try { const out = sum(); return i === t.length ? out : null; } catch (e) { if (e === bad) return null; throw e; }
}
export function* ownFields(o: OwnValue): Generator<string> { if (o.t === 'field') yield o.name; else if (o.t === 'minus') yield* ownFields(o.a); else if (o.t === 'op') { yield* ownFields(o.a); yield* ownFields(o.b); } }
/** Whether the result is a rate, such as a price for each, and no longer an amount like its columns. */
export const isRate = (o: OwnValue): boolean => (o.t === 'op' ? (o.op !== '+' && o.op !== '-' && [...ownFields(o.b)].length > 0 && (o.op !== '*' || [...ownFields(o.a)].length > 0)) || isRate(o.a) || isRate(o.b) : o.t === 'minus' && isRate(o.a));
/** The result, or null when a number is divided by zero. */
export function workOwn(o: OwnValue, of: (name: string) => number): number | null {
  if (o.t === 'number') return o.v; if (o.t === 'field') return of(o.name); const a = workOwn(o.a, of); if (a === null) return null; if (o.t === 'minus') return -a; const b = workOwn(o.b, of); if (b === null) return null;
  const v = o.op === '+' ? a + b : o.op === '-' ? a - b : o.op === '*' ? a * b : o.op === '/' ? (b ? a / b : NaN) : a ** b; return Number.isFinite(v) ? Number(v.toPrecision(15)) : null;
}
