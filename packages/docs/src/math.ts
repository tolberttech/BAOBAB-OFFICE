/**
 * Equations. They are kept as short text in the widely known LaTeX form, such as `x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`.
 * Here that text becomes a small tree and back, and the tree becomes MathML, which browsers draw and screen readers read.
 * Reading never fails: what is not understood is shown as it was typed, and named in `unknown`.
 */
export type Env = 'matrix' | 'pmatrix' | 'bmatrix' | 'vmatrix' | 'cases' | 'aligned';
export type M =
  | { t: 'row'; c: M[] } | { t: 'i' | 'n' | 'o' | 'text' | 'fn' | 'sp'; v: string }
  | { t: 'frac'; a: M; b: M; bare?: boolean } | { t: 'root'; a: M; n?: M }
  | { t: 'script'; a: M; sub?: M; sup?: M } | { t: 'stack'; a: M; over?: M; under?: M }
  | { t: 'fence'; l: string; r: string; c: M } | { t: 'mark'; v: string; a: M } | { t: 'grid'; env: Env; rows: M[][] };

const pairs = (s: string) => new Map(s.trim().split(/\s+/).map((x): [string, string] => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; }));
const LETTERS = pairs('alpha=α beta=β gamma=γ delta=δ epsilon=ϵ varepsilon=ε zeta=ζ eta=η theta=θ vartheta=ϑ iota=ι kappa=κ lambda=λ mu=μ nu=ν xi=ξ pi=π varpi=ϖ rho=ρ varrho=ϱ sigma=σ varsigma=ς tau=τ upsilon=υ phi=ϕ varphi=φ chi=χ psi=ψ omega=ω Gamma=Γ Delta=Δ Theta=Θ Lambda=Λ Xi=Ξ Pi=Π Sigma=Σ Upsilon=Υ Phi=Φ Psi=Ψ Omega=Ω infty=∞ partial=∂ nabla=∇ hbar=ℏ ell=ℓ Re=ℜ Im=ℑ aleph=ℵ emptyset=∅ angle=∠ degree=° dots=… cdots=⋯ vdots=⋮ ddots=⋱ prime=′');
const SIGNS = pairs('times=× div=÷ cdot=⋅ pm=± mp=∓ ast=∗ star=⋆ circ=∘ bullet=∙ oplus=⊕ ominus=⊖ otimes=⊗ leq=≤ geq=≥ neq=≠ equiv=≡ approx=≈ sim=∼ simeq=≃ cong=≅ propto=∝ ll=≪ gg=≫ in=∈ notin=∉ ni=∋ subset=⊂ supset=⊃ subseteq=⊆ supseteq=⊇ cup=∪ cap=∩ setminus=∖ land=∧ lor=∨ neg=¬ forall=∀ exists=∃ nexists=∄ therefore=∴ because=∵ perp=⊥ parallel=∥ mid=∣ to=→ gets=← leftrightarrow=↔ Rightarrow=⇒ Leftarrow=⇐ Leftrightarrow=⇔ mapsto=↦ uparrow=↑ downarrow=↓ rightleftharpoons=⇌ longrightarrow=⟶ colon=:');
const BIG = pairs('sum=∑ prod=∏ coprod=∐ bigcup=⋃ bigcap=⋂ bigvee=⋁ bigwedge=⋀ int=∫ iint=∬ iiint=∭ oint=∮');
const SAME = pairs('le=≤ ge=≥ ne=≠ rightarrow=→ leftarrow=← ldots=… iff=⇔ implies=⇒ varnothing=∅ wedge=∧ vee=∨ lnot=¬');
const MARKS = pairs('hat=^ widehat=^ bar=¯ overline=¯ vec=→ tilde=~ widetilde=~ dot=˙ ddot=¨ underline=_ overbrace=⏞ underbrace=⏟');
const SPACES = new Map([[',', '\u2009'], [':', '\u2005'], [';', '\u2004'], ['quad', '\u2003'], ['qquad', '\u2003\u2003']]);
const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}', '⟨': '⟩', '⌊': '⌋', '⌈': '⌉' }, FENCES = pairs('langle=⟨ rangle=⟩ lfloor=⌊ rfloor=⌋ lceil=⌈ rceil=⌉ lbrace={ rbrace=} lvert=| rvert=| vert=| lVert=‖ rVert=‖ Vert=‖ |=‖');
export const FUNCTIONS = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'lim', 'limsup', 'liminf', 'max', 'min', 'sup', 'inf', 'det', 'dim', 'ker', 'gcd', 'deg', 'arg', 'Pr'];
const LIMITS = new Set(['lim', 'limsup', 'liminf', 'max', 'min', 'sup', 'inf', 'det', 'gcd', 'Pr']), ENVS: Env[] = ['matrix', 'pmatrix', 'bmatrix', 'vmatrix', 'cases', 'aligned'], SUMS = new Set('∑∏∐⋃⋂⋁⋀'), INTEGRALS = new Set('∫∬∭∮');
export const isBig = (v: string) => SUMS.has(v) || INTEGRALS.has(v);
/** Bold letters and those with a double line have characters of their own. */
const ODD: Record<string, string> = { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' };
export function styled(c: string, how: 'mathbf' | 'mathbb'): string {
  const k = c.charCodeAt(0), at = (a: number, b: number, d: number) => (c.length !== 1 ? c : k >= 65 && k <= 90 ? String.fromCodePoint(a + k - 65) : k >= 97 && k <= 122 ? String.fromCodePoint(b + k - 97) : k >= 48 && k <= 57 ? String.fromCodePoint(d + k - 48) : c);
  return how === 'mathbb' ? ODD[c] ?? at(0x1d538, 0x1d552, 0x1d7d8) : at(0x1d400, 0x1d41a, 0x1d7ce);
}
const NAMES = new Map<string, string>(), ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'];
for (const m of [LETTERS, SIGNS, BIG, FENCES]) for (const [n, c] of m) if (!NAMES.has(c) && !/^[ -~]$/.test(c)) NAMES.set(c, `\\${n}`);
for (const how of ['mathbf', 'mathbb'] as const) for (const c of ALPHABET) NAMES.set(styled(c, how), `\\${how}{${c}}`);
/** Older and nicer forms of the same signs. */
const PLAIN: Record<string, string> = { '-': '−', '*': '∗', "'": '′', '·': '⋅', '\u2212': '−', '≧': '≥', '≦': '≤' };
const LETTER = /^[\p{L}\p{M}∞∂∇∅∠°…⋯⋮⋱′ℏℓℜℑℵ]$/u;
const MAX = 5000, DEEP = 40;

export const row = (c: M[]): M => (c.length === 1 ? c[0]! : { t: 'row', c });
export const parts = (m: M | undefined): M[] => (!m ? [] : m.t === 'row' ? m.c : [m]);
/** Words that are not in the LaTeX form, such as those in a Word file, as letters, numbers and signs. */
export function atoms(text: string, upright = false): M[] {
  const out: M[] = []; if (upright && FUNCTIONS.includes(text.trim())) return [{ t: 'fn', v: text.trim() }];
  if (upright && /^\p{L}[\p{L} ]+$/u.test(text)) return [{ t: 'text', v: text }];
  for (const x of text.match(/\d+(?:[.,]\d+)*|[^]/gu) ?? []) { const v = PLAIN[x] ?? x; if (/^\d/.test(v)) out.push({ t: 'n', v }); else if ([...SPACES.values()].includes(v)) out.push({ t: 'sp', v }); else if (/\s/.test(v)) continue; else out.push({ t: LETTER.test(v) ? 'i' : 'o', v }); }
  return out;
}

export function parseMath(source: string): { tree: M; unknown: string[] } {
  const src = source.slice(0, MAX), unknown = new Set<string>(), tok = src.match(/\\[a-zA-Z]+\*?|\\[^]|\d+(?:[.,]\d+)*|\s+|[^]/gu) ?? [];
  // Words inside \text{…} keep their spaces; elsewhere spaces mean nothing.
  const word = (i: number): [string, number] => { if (tok[i] !== '{') return [tok[i] ?? '', i + 1]; let n = 0, out = ''; for (let k = i; k < tok.length; k++) { if (tok[k] === '{') { if (n++) out += '{'; } else if (tok[k] === '}') { if (!--n) return [out, k + 1]; out += '}'; } else out += tok[k]!.replace(/^\\([{}$%&_#\\])$/, '$1'); } return [out, tok.length]; };
  const skip = (i: number) => { while (i < tok.length && /^\s/.test(tok[i]!)) i++; return i; };
  const bracket = (x: string | undefined) => (x === undefined ? '' : x === '\\{' ? '{' : x === '\\}' ? '}' : x.startsWith('\\') ? FENCES.get(x.slice(1)) ?? '' : x === '{' || x === '}' ? '' : x === '<' ? '⟨' : x === '>' ? '⟩' : x);
  // Brackets that belong together are found first, in one go. Those without a partner stay signs.
  const mate = new Map<number, number>(); { const open: { v: string; i: number }[] = []; const drop = () => { while (open.length && open.at(-1)!.v) open.pop(); }; for (let i = 0; i < tok.length; i++) { const x = tok[i]!; if (x === '{' || x === '\\left' || x === '\\begin') { open.push({ v: '', i }); if (x !== '{') i++; } else if (x === '}' || x === '\\right' || x === '\\end') { drop(); open.pop(); if (x !== '}') i++; } else if (x === '&' || x === '\\\\') drop(); else { const v = bracket(x); if (OPEN[v]) open.push({ v, i }); else if (v && open.length && OPEN[open.at(-1)!.v] === v) mate.set(open.pop()!.i, i); } } }
  // Bars are the same on both sides. An even number of them in one place makes pairs, as in |a| + |b|; one alone, as in P(A|B), is a sign.
  { let bars: number[] = []; const levels: number[][] = [], pair = () => { if (bars.length % 2 === 0) for (let k = 0; k < bars.length; k += 2) if (bars[k + 1]! - bars[k]! > 1) mate.set(bars[k]!, bars[k + 1]!); bars = []; }, down = () => { levels.push(bars); bars = []; }, up = () => { pair(); bars = levels.pop() ?? []; }, ends = new Set(mate.values()); for (let i = 0; i < tok.length; i++) { const x = tok[i]!; if (x === '{' || x === '\\left' || x === '\\begin' || mate.has(i)) { down(); if (x.length > 3) i++; } else if (x === '}' || x === '\\right' || x === '\\end' || ends.has(i)) { up(); if (x === '\\right') i++; } else if (x === '&' || x === '\\\\') pair(); else if (x === '|') bars.push(i); } pair(); }
  let at = 0;
  const arg = (deep: number): M => {
    at = skip(at); const x = tok[at]; if (x === undefined || x === '}' || x === '&' || x === '\\\\') return { t: 'row', c: [] };
    if (x === '{') { at++; const r = list(deep + 1, () => tok[at] === '}'); at++; return r; }
    // Without braces only the next sign counts: 1/2 in \frac12.
    if (/^\d\d/.test(x)) { tok[at] = x.slice(1); return { t: 'n', v: x[0]! }; }
    const one = atom(deep + 1); return one ? row(one) : { t: 'row', c: [] };
  };
  const grid = (env: Env, deep: number): M => {
    const rows: M[][] = [[]], stop = () => tok[at] === '&' || tok[at] === '\\\\' || tok[at] === '\\end';
    for (;;) { rows.at(-1)!.push(list(deep + 1, stop)); const x = tok[at]; if (x === '&') { at++; continue; } if (x === '\\\\' && rows.length < 100) { at++; if (tok[skip(at)] === '\\end') { at = skip(at); break; } rows.push([]); continue; } break; }
    if (tok[at] === '\\end') at = word(skip(at + 1))[1]; else at = tok.length; return { t: 'grid', env, rows };
  };
  /** One thing, without what is written above and below it. */
  const atom = (deep: number): M[] | null => {
    const x = tok[at++]!; if (deep > DEEP) return [{ t: 'text', v: x }];
    if (x === '{') { const r = list(deep + 1, () => tok[at] === '}'); at++; return [r]; }
    const end = mate.get(at - 1), open = bracket(x); if (end !== undefined) { const c = list(deep + 1, () => at >= end); at = end + 1; return [{ t: 'fence', l: open, r: OPEN[open] ?? open, c }]; }
    if (!x.startsWith('\\')) return x === '~' ? [{ t: 'sp', v: '\u2005' }] : x === '}' || x === '$' ? null : atoms(x);
    const n = x.slice(1).replace(/\*$/, ''), sp = SPACES.get(n), sign = SIGNS.get(n) ?? BIG.get(n) ?? SAME.get(n), letter = LETTERS.get(n);
    if (n === ' ') return [{ t: 'sp', v: '\u2005' }]; if (sp) return [{ t: 'sp', v: sp }]; if (n === '!' || n === 'displaystyle' || n === 'limits' || n === 'nolimits' || n === 'nonumber') return null;
    if (letter || (sign && LETTER.test(sign))) return [{ t: 'i', v: letter ?? sign! }]; if (sign) return [{ t: 'o', v: sign }];
    if (/^[{}$%&_#]$/.test(n)) return [{ t: 'o', v: n }]; if (open) return [{ t: 'o', v: open }];
    if (FUNCTIONS.includes(n)) return [{ t: 'fn', v: n }];
    if (['frac', 'dfrac', 'tfrac'].includes(n)) { const a = arg(deep); return [{ t: 'frac', a, b: arg(deep) }]; }
    if (n === 'binom') { const a = arg(deep); return [{ t: 'fence', l: '(', r: ')', c: { t: 'frac', a, b: arg(deep), bare: true } }]; }
    if (n === 'sqrt') { at = skip(at); let k: M | undefined; const to = tok[at] === '[' ? mate.get(at) : undefined; if (to !== undefined) { at++; k = list(deep + 1, () => at >= to); at = to + 1; } return [{ t: 'root', a: arg(deep), ...(k ? { n: k } : {}) }]; }
    const mark = MARKS.get(n); if (mark) return [{ t: 'mark', v: mark, a: arg(deep) }];
    if (n === 'overset' || n === 'stackrel') { const over = arg(deep); return [{ t: 'stack', over, a: arg(deep) }]; } if (n === 'underset') { const under = arg(deep); return [{ t: 'stack', under, a: arg(deep) }]; }
    if (['text', 'mathrm', 'textrm', 'mbox', 'operatorname'].includes(n)) { const [v, next] = word(skip(at)); at = next; return v ? [FUNCTIONS.includes(v) && n !== 'text' ? { t: 'fn', v } : { t: 'text', v }] : null; }
    if (n === 'mathbf' || n === 'mathbb' || n === 'boldsymbol') { const [v, next] = word(skip(at)); at = next; return [...v.replace(/\s/g, '')].flatMap((c): M[] => { const s = styled(c, n === 'mathbb' ? 'mathbb' : 'mathbf'); return s === c ? atoms(c) : [{ t: 'i', v: s }]; }); }
    if (n === 'left') { at = skip(at); const l = bracket(tok[at++]), c = list(deep + 1, () => tok[at] === '\\right'); if (tok[at] !== '\\right') return [...(l && l !== '.' ? [{ t: 'o', v: l } as M] : []), ...parts(c)]; at = skip(at + 1); const r = bracket(tok[at++]); return [{ t: 'fence', l: l === '.' ? '' : l, r: r === '.' ? '' : r, c }]; }
    if (n === 'begin') { const [name, next] = word(skip(at)); at = next; const env = ENVS.find((e) => e === name.replace(/\*$/, '')) ?? (/^(align|gather|split)/.test(name) ? 'aligned' : null); if (!env) unknown.add(`\\begin{${name}}`); return [grid(env ?? 'matrix', deep)]; }
    unknown.add(x); return [{ t: 'text', v: x }];
  };
  const list = (deep: number, stop: () => boolean): M => {
    const out: M[] = [];
    while (at < tok.length && !stop()) {
      const x = tok[at]!; if (/^\s/.test(x)) { at++; continue; } if (x === '&' || x === '\\\\' || x === '\\end' || x === '\\right') { if (deep) break; at++; continue; }
      if (x === '^' || x === '_') {
        at++; const key = x === '^' ? 'sup' : 'sub', a = arg(deep), last = out.pop() ?? { t: 'row', c: [] } as M;
        if (last.t === 'mark' && (last.v === '⏞' || last.v === '⏟') && key === (last.v === '⏞' ? 'sup' : 'sub')) out.push({ t: 'stack', a: last, [key === 'sup' ? 'over' : 'under']: a }); else if (last.t === 'script' && !last[key]) out.push({ ...last, [key]: a }); else out.push({ t: 'script', a: last, [key]: a }); continue;
      }
      const got = atom(deep); if (!got) continue;
      // A tick is a small sign at the top right: f'(x).
      if (got.length === 1 && got[0]!.t === 'i' && got[0]!.v === '′' && x === "'") { const last = out.pop() ?? { t: 'row', c: [] } as M; if (last.t === 'script' && last.sup && parts(last.sup).every((p) => p.t === 'i' && p.v === '′')) out.push({ ...last, sup: row([...parts(last.sup), got[0]!]) }); else if (last.t === 'script' && !last.sup) out.push({ ...last, sup: got[0]! }); else out.push({ t: 'script', a: last, sup: got[0]! }); continue; }
      out.push(...got);
    }
    return row(out);
  };
  const all: M[] = []; while (at < tok.length) { const from = at; all.push(...parts(list(0, () => false))); if (at === from) at++; }
  return { tree: row(all), unknown: [...unknown] };
}

/** The tree as text again. Reading that text gives the same tree. */
export function mathSource(m: M): string {
  const g = (x: M) => `{${mathSource(x)}}`, one = (x: M) => { const s = mathSource(x); return /^(?:[^\\{}]|\\[a-zA-Z]+)$/u.test(s) ? s : `{${s}}`; }, edge = (v: string) => (!v ? '.' : v === '{' || v === '}' ? `\\${v}` : NAMES.get(v) ?? v);
  switch (m.t) {
    case 'row': { let out = ''; for (const [n, c] of m.c.entries()) { let s = c.t === 'row' ? g(c) : mathSource(c); if (c.t === 'o' && /^(?:[=<>+−∓±×÷≤≥≠≈≡∼→⇒⇔⇌∈∪∩])$/u.test(c.v)) s = unary(m.c, n) ? s : ` ${s} `; else if (/\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z]/.test(s)) s = ` ${s}`; else if (/\d$/.test(out) && /^\d/.test(s)) s = ` ${s}`; out = `${out}${s}`.replace(/ {2,}/g, ' '); } return out.trim(); }
    case 'i': return m.v === '′' ? '\\prime' : NAMES.get(m.v) ?? m.v; case 'n': return m.v; case 'fn': return `\\${m.v}`; case 'sp': return `\\${[...SPACES].find(([, v]) => v === m.v)?.[0] ?? ','}`.replace(/([a-z])$/, '$1 ');
    case 'o': return m.v === '−' ? '-' : /^[{}$%&_#]$/.test(m.v) ? `\\${m.v}` : m.v === '∗' ? '*' : NAMES.get(m.v) ?? m.v;
    case 'text': return m.v.startsWith('\\') ? m.v : `\\text{${m.v.replace(/[{}\\]/g, '')}}`;
    case 'frac': return `\\frac${g(m.a)}${g(m.b)}`; case 'root': return `\\sqrt${m.n ? `[${mathSource(m.n)}]` : ''}${g(m.a)}`;
    case 'script': { const base = m.a.t === 'row' || m.a.t === 'script' ? g(m.a) : mathSource(m.a), tick = m.sup && parts(m.sup).every((p) => p.t === 'i' && p.v === '′') ? "'".repeat(parts(m.sup).length) : ''; return `${base}${tick}${m.sub ? `_${one(m.sub)}` : ''}${m.sup && !tick ? `^${one(m.sup)}` : ''}`; }
    case 'stack': if (m.a.t === 'mark' && ((m.a.v === '⏞' && m.over) || (m.a.v === '⏟' && m.under))) return `${mathSource(m.a)}${m.over ? '^' : '_'}${g((m.over ?? m.under)!)}`; return m.over && m.under ? `\\overset${g(m.over)}{\\underset${g(m.under)}${g(m.a)}}` : m.over ? `\\overset${g(m.over)}${g(m.a)}` : `\\underset${g(m.under ?? { t: 'row', c: [] })}${g(m.a)}`;
    case 'fence': if (m.l === '(' && m.r === ')' && m.c.t === 'frac' && m.c.bare) return `\\binom${g(m.c.a)}${g(m.c.b)}`; return OPEN[m.l] === m.r ? `${edge(m.l)}${gap(edge(m.l), mathSource(m.c))}${edge(m.r)}` : `\\left${edge(m.l)}${gap(edge(m.l), mathSource(m.c))}\\right${edge(m.r)}`;
    case 'mark': return `\\${{ '^': 'hat', '¯': 'overline', '→': 'vec', '~': 'tilde', '˙': 'dot', '¨': 'ddot', _: 'underline', '⏞': 'overbrace', '⏟': 'underbrace' }[m.v] ?? 'hat'}${g(m.a)}`;
    case 'grid': return `\\begin{${m.env}} ${m.rows.map((r) => r.map(mathSource).join(' & ')).join(' \\\\ ')} \\end{${m.env}}`;
  }
}
/** A minus at the start, or right after another sign, belongs to what follows. */
const unary = (c: M[], n: number) => { const x = c[n]!, b = c[n - 1]; return x.t === 'o' && /[+−±∓]/.test(x.v) && (!b || (b.t === 'o' && !/[!%]/.test(b.v))); };
const gap = (before: string, after: string) => (/[a-zA-Z]$/.test(before) && /^[a-zA-Z]/.test(after) ? ` ${after}` : after);

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const limited = (a: M) => (a.t === 'o' && SUMS.has(a.v)) || (a.t === 'fn' && LIMITS.has(a.v));
/** What browsers draw. Every word in it is made harmless first. */
export function mathML(m: M, block = false): string {
  const w = (x: M | undefined): string => (!x ? '<mrow></mrow>' : draw(x));
  const draw = (x: M): string => {
    switch (x.t) {
      case 'row': return `<mrow>${x.c.map((c, i) => (c.t === 'o' && unary(x.c, i) ? `<mo form="prefix" lspace="0" rspace="0">${esc(c.v)}</mo>` : c.t === 'fn' && x.c[i + 1] && x.c[i + 1]!.t !== 'fence' && x.c[i + 1]!.t !== 'o' ? `${draw(c)}<mspace width="0.17em"></mspace>` : c.t === 'script' && c.a.t === 'fn' && !limited(c.a) && x.c[i + 1] && x.c[i + 1]!.t !== 'fence' ? `${draw(c)}<mspace width="0.17em"></mspace>` : draw(c))).join('')}</mrow>`;
      case 'i': return `<mi${/^[\p{Lu}]$/u.test(x.v) && /[Α-Ω]/.test(x.v) || /[∞∂∇∅∠°…⋯⋮⋱′]/.test(x.v) ? ' mathvariant="normal"' : ''}>${esc(x.v)}</mi>`; case 'n': return `<mn>${esc(x.v)}</mn>`;
      case 'o': return x.v === '|' || x.v === '/' ? `<mo stretchy="false"${x.v === '/' ? ' lspace="0" rspace="0"' : ''}>${x.v}</mo>` : `<mo>${esc(x.v)}</mo>`; case 'fn': return LIMITS.has(x.v) ? `<mo movablelimits="true" lspace="0" rspace="0.17em">${x.v}</mo>` : `<mi>${x.v}</mi>`;
      case 'text': return `<mtext>${esc(x.v).replace(/^ | $/g, '\u00a0')}</mtext>`; case 'sp': return `<mspace width="${{ '\u2009': 0.17, '\u2005': 0.25, '\u2004': 0.33, '\u2003': 1 }[x.v] ?? 2}em"></mspace>`;
      case 'frac': return `<mfrac${x.bare ? ' linethickness="0"' : ''}>${group(x.a)}${group(x.b)}</mfrac>`; case 'root': return x.n ? `<mroot>${group(x.a)}${group(x.n)}</mroot>` : `<msqrt>${draw(x.a)}</msqrt>`;
      case 'script': { const [a, b, c] = limited(x.a) ? ['munderover', 'munder', 'mover'] : ['msubsup', 'msub', 'msup']; return x.sub && x.sup ? `<${a}>${group(x.a)}${group(x.sub)}${group(x.sup)}</${a}>` : x.sub ? `<${b}>${group(x.a)}${group(x.sub)}</${b}>` : `<${c}>${group(x.a)}${group(x.sup)}</${c}>`; }
      case 'stack': return x.over && x.under ? `<munderover>${group(x.a)}${group(x.under)}${group(x.over)}</munderover>` : x.over ? `<mover>${group(x.a)}${group(x.over)}</mover>` : `<munder>${group(x.a)}${group(x.under)}</munder>`;
      case 'fence': return `<mrow>${x.l ? `<mo fence="true" stretchy="true" form="prefix">${esc(x.l)}</mo>` : ''}${w(x.c)}${x.r ? `<mo fence="true" stretchy="true" form="postfix">${esc(x.r)}</mo>` : ''}</mrow>`;
      case 'mark': return x.v === '_' || x.v === '⏟' ? `<munder>${group(x.a)}<mo stretchy="true">${x.v === '_' ? '‾' : x.v}</mo></munder>` : `<mover${x.v === '⏞' ? '' : ' accent="true"'}>${group(x.a)}<mo stretchy="${/[¯⏞]/.test(x.v) || (x.v === '→' && parts(x.a).length > 1)}">${x.v}</mo></mover>`;
      case 'grid': {
        const [l, r] = { matrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], vmatrix: ['|', '|'], cases: ['{', ''], aligned: ['', ''] }[x.env] as [string, string], side = (k: number) => (x.env === 'cases' ? 'left' : x.env === 'aligned' ? (k % 2 ? 'left' : 'right') : 'center');
        const table = `<mtable${x.env === 'aligned' ? ' displaystyle="true"' : ''}>${x.rows.map((q) => `<mtr>${q.map((c, k) => `<mtd style="text-align:${side(k)};padding:0.25em ${x.env === 'aligned' ? '0.1em' : '0.4em'}">${draw(c)}</mtd>`).join('')}</mtr>`).join('')}</mtable>`;
        return l || r ? `<mrow>${l ? `<mo fence="true" stretchy="true" form="prefix">${l}</mo>` : ''}${table}${r ? `<mo fence="true" stretchy="true" form="postfix">${r}</mo>` : ''}</mrow>` : table;
      }
    }
  };
  const group = (x: M | undefined): string => (x && x.t !== 'row' ? draw(x) : `<mrow>${parts(x).map(draw).join('')}</mrow>`);
  return `<math xmlns="http://www.w3.org/1998/Math/MathML"${block ? ' display="block"' : ''}>${draw(m)}</math>`;
}

/** An equation in one line of ordinary words, for searching and for places that cannot draw. */
export function mathText(m: M): string {
  const one = (x: M | undefined) => { const s = x ? mathText(x) : ''; return /^(?:\p{L}|[\p{N}.,]*)$/u.test(s) ? s : `(${s})`; };
  switch (m.t) {
    case 'row': return m.c.map((c, n) => (c.t === 'o' && !unary(m.c, n) && /[=<>+−±×÷≤≥≠≈≡→⇒⇔∈]/.test(c.v) ? ` ${c.v} ` : c.t === 'fn' ? `${c.v} ` : mathText(c))).join('').replace(/ +/g, ' ').trim();
    case 'i': case 'n': case 'o': case 'text': case 'fn': return m.v; case 'sp': return ' ';
    case 'frac': return `${one(m.a)}/${one(m.b)}`; case 'root': return `${m.n ? `${mathText(m.n)}` : ''}√${one(m.a)}`;
    case 'script': return `${mathText(m.a)}${m.sub ? `_${one(m.sub)}` : ''}${m.sup ? (parts(m.sup).every((p) => p.t === 'i' && p.v === '′') ? mathText(m.sup) : `^${one(m.sup)}`) : ''}`;
    case 'stack': return `${mathText(m.a)}${m.under ? `_${one(m.under)}` : ''}${m.over ? `^${one(m.over)}` : ''}`; case 'fence': return `${m.l}${mathText(m.c)}${m.r}`; case 'mark': return mathText(m.a);
    case 'grid': return `[${m.rows.map((r) => r.map(mathText).join(', ')).join('; ')}]`;
  }
}
export const equationText = (source: unknown) => mathText(parseMath(typeof source === 'string' ? source : '').tree);
