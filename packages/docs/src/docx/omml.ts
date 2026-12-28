/** Equations in Office files (OMML), to and from the tree in math.ts. PowerPoint and Word write them the same way. */
import { atoms, FUNCTIONS, isBig, parts, row, styled, type Env, type M } from '../math.ts';
import { all, child, textOf, val, type El } from './xml.ts';

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>', run = (v: string, look = '') => `<m:r>${look ? `<m:rPr>${look}</m:rPr>` : ''}${FONT}<m:t xml:space="preserve">${esc(v)}</m:t></m:r>`;
const ACCENTS: Record<string, string> = { '^': '\u0302', '→': '\u20d7', '~': '\u0303', '˙': '\u0307', '¨': '\u0308' }, UP = '<m:sty m:val="p"/>';
/** A sum or integral holds what comes after it, up to the next equals sign or the like. */
const ENDS = /^[=<>≤≥≠≈≡→⇒⇔,;]$/;

/** `simple` avoids what LibreOffice, which makes our PDF files, does not understand: lines lined up at a sign, and an equals sign with nothing beside it. */
export function omml(m: M, simple = false): string {
  const e = (tag: string, x: M | undefined) => (parts(x).length ? `<m:${tag}>${list(parts(x))}</m:${tag}>` : `<m:${tag}/>`);
  const fence = (l: string, r: string, inner: string) => `<m:d><m:dPr><m:begChr m:val="${esc(l)}"/><m:endChr m:val="${esc(r)}"/></m:dPr><m:e>${inner}</m:e></m:d>`;
  const lone = (x: M | undefined) => simple && x?.t === 'o' && /[=<>≤≥≠≈≡→⇒⇔∈]/.test(x.v), nothing = run('\u200b', '<m:nor/>');
  const list = (c: M[]): string => {
    let out = lone(c[0]) ? nothing : '';
    for (let i = 0; i < c.length; i++) {
      const x = c[i]!, big = x.t === 'script' ? x.a : x;
      if (big.t === 'o' && isBig(big.v)) {
        let end = i + 1; while (end < c.length && !(c[end]!.t === 'o' && ENDS.test((c[end] as { v: string }).v))) end++;
        const sub = x.t === 'script' ? x.sub : undefined, sup = x.t === 'script' ? x.sup : undefined;
        out += `<m:nary><m:naryPr><m:chr m:val="${big.v}"/><m:limLoc m:val="${/[∫∬∭∮]/.test(big.v) ? 'subSup' : 'undOvr'}"/>${sub ? '' : '<m:subHide m:val="1"/>'}${sup ? '' : '<m:supHide m:val="1"/>'}</m:naryPr>${e('sub', sub)}${e('sup', sup)}<m:e>${list(c.slice(i + 1, end))}</m:e></m:nary>`; i = end - 1; continue;
      }
      // A function holds what it is of: the next thing, and for a limit all up to the next plus, minus or equals sign.
      if (big.t === 'fn' && i + 1 < c.length && c[i + 1]!.t !== 'o') { const wide = x.t === 'script' && x.sub && !x.sup; let end = i + 2; if (wide) while (end < c.length && !(c[end]!.t === 'o' && /^[+−±]$|[=<>≤≥≠≈≡→⇒⇔,;]/.test((c[end] as { v: string }).v))) end++; out += `<m:func><m:fName>${one(x)}</m:fName><m:e>${list(c.slice(i + 1, end))}</m:e></m:func>`; i = end - 1; continue; }
      out += one(x);
    }
    return lone(c.at(-1)) ? out + nothing : out;
  };
  const one = (x: M): string => {
    switch (x.t) {
      case 'row': return list(x.c); case 'i': return run(x.v, /[^a-zA-Zα-ωϕϑϵ]/.test(x.v) ? UP : ''); case 'n': case 'o': return run(x.v, UP); case 'sp': return run(x.v); case 'fn': return run(x.v, UP); case 'text': return run(x.v, '<m:nor/>');
      case 'frac': return `<m:f>${x.bare ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ''}${e('num', x.a)}${e('den', x.b)}</m:f>`;
      case 'root': return `<m:rad>${x.n ? '' : '<m:radPr><m:degHide m:val="1"/></m:radPr>'}${e('deg', x.n)}${e('e', x.a)}</m:rad>`;
      case 'script': { if (x.a.t === 'fn' && x.sub && !x.sup && /^(lim|limsup|liminf|max|min|sup|inf|det|gcd|Pr)$/.test(x.a.v)) return `<m:limLow>${e('e', x.a)}${e('lim', x.sub)}</m:limLow>`; const tag = x.sub && x.sup ? 'sSubSup' : x.sub ? 'sSub' : 'sSup'; return `<m:${tag}>${e('e', x.a)}${x.sub ? e('sub', x.sub) : ''}${x.sup ? e('sup', x.sup) : ''}</m:${tag}>`; }
      case 'stack': { const low = x.under ? `<m:limLow>${e('e', x.a)}${e('lim', x.under)}</m:limLow>` : ''; return x.over ? `<m:limUpp>${low ? `<m:e>${low}</m:e>` : e('e', x.a)}${e('lim', x.over)}</m:limUpp>` : low; }
      case 'fence': return fence(x.l, x.r, list(parts(x.c)));
      case 'mark': return x.v === '¯' || x.v === '_' ? `<m:bar><m:barPr><m:pos m:val="${x.v === '_' ? 'bot' : 'top'}"/></m:barPr>${e('e', x.a)}</m:bar>` : x.v === '⏞' || x.v === '⏟' ? `<m:groupChr><m:groupChrPr><m:chr m:val="${x.v}"/><m:pos m:val="${x.v === '⏞' ? 'top' : 'bot'}"/><m:vertJc m:val="${x.v === '⏞' ? 'bot' : 'top'}"/></m:groupChrPr>${e('e', x.a)}</m:groupChr>` : `<m:acc><m:accPr><m:chr m:val="${ACCENTS[x.v] ?? ACCENTS['^']}"/></m:accPr>${e('e', x.a)}</m:acc>`;
      case 'grid': {
        // Lines that stand under each other are lined up at a sign that is not shown.
        if (x.env === 'aligned' && !simple) return `<m:eqArr>${x.rows.map((r) => `<m:e>${r.map((q) => list(parts(q))).join(run('&'))}</m:e>`).join('')}</m:eqArr>`;
        const wide = Math.max(1, ...x.rows.map((r) => r.length)), side = (k: number) => (x.env === 'cases' ? 'left' : x.env === 'aligned' ? (k % 2 ? 'left' : 'right') : 'center');
        const table = `<m:m><m:mPr><m:mcs>${Array.from({ length: wide }, (_, k) => `<m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="${side(k)}"/></m:mcPr></m:mc>`).join('')}</m:mcs></m:mPr>${x.rows.map((r) => `<m:mr>${Array.from({ length: wide }, (_, k) => e('e', r[k])).join('')}</m:mr>`).join('')}</m:m>`;
        const [l, r] = { matrix: null, aligned: null, pmatrix: '()', bmatrix: '[]', vmatrix: '||', cases: '{' }[x.env] ?? ['', '']; return l ? fence(l, r ?? '', table) : table;
      }
    }
  };
  return list(parts(m));
}
/** The whole part of a paragraph: an equation in the line, or one on a line of its own. */
export const ommlPart = (m: M, block: boolean, simple = false) => { const ns = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', one = (x: string) => `<m:oMath${x}>${omml(m, simple)}</m:oMath>`; return block ? `<m:oMathPara ${ns}>${one('')}</m:oMathPara>` : one(` ${ns}`); };

/** Reads an equation of an Office file. `odd` hears of things that were left out. */
export function readOmml(e: El, odd: () => void = () => {}): M {
  const kids = (x: El | undefined): M => row(x ? x.children.flatMap(read) : []), pr = (x: El) => child(x, `${x.name}Pr`), on = (x: El | undefined, n: string) => { const c = child(x, n); return !!c && !/^(0|off|false)$/.test(c.attrs.val ?? '1'); };
  const read = (x: El): M[] => {
    switch (x.name) {
      case 'r': {
        const look = child(x, 'rPr') && x.children.filter((c) => c.name === 'rPr').find((c) => child(c, 'sty') || child(c, 'nor') || child(c, 'scr')), text = all(x, 't').map(textOf).join(''), sty = val(look, 'sty'), scr = val(look, 'scr'); if (!text) return [];
        if (on(look, 'nor')) return [{ t: 'text', v: text }]; if (scr === 'double-struck' || sty === 'b' || sty === 'bi') return [...text].flatMap((c): M[] => { const s = styled(c, scr === 'double-struck' ? 'mathbb' : 'mathbf'); return s === c ? atoms(c) : [{ t: 'i', v: s }]; });
        return atoms(text, sty === 'p' || FUNCTIONS.includes(text.trim()));
      }
      case 'f': return [{ t: 'frac', a: kids(child(x, 'num')), b: kids(child(x, 'den')), ...(val(pr(x), 'type') === 'noBar' ? { bare: true } : {}) }];
      case 'rad': { const n = kids(child(x, 'deg')); return [{ t: 'root', a: kids(child(x, 'e')), ...(!on(pr(x), 'degHide') && parts(n).length ? { n } : {}) }]; }
      case 'sSup': return [{ t: 'script', a: kids(child(x, 'e')), sup: kids(child(x, 'sup')) }]; case 'sSub': return [{ t: 'script', a: kids(child(x, 'e')), sub: kids(child(x, 'sub')) }];
      case 'sSubSup': return [{ t: 'script', a: kids(child(x, 'e')), sub: kids(child(x, 'sub')), sup: kids(child(x, 'sup')) }]; case 'sPre': return [{ t: 'script', a: row([]), sub: kids(child(x, 'sub')), sup: kids(child(x, 'sup')) }, ...parts(kids(child(x, 'e')))];
      case 'nary': { const p = pr(x), sign: M = { t: 'o', v: child(p, 'chr') ? val(p, 'chr') || '∫' : '∫' }, sub = kids(child(x, 'sub')), sup = kids(child(x, 'sup')), s = parts(sub).length && !on(p, 'subHide'), u = parts(sup).length && !on(p, 'supHide'); return [s || u ? { t: 'script', a: sign, ...(s ? { sub } : {}), ...(u ? { sup } : {}) } : sign, ...parts(kids(child(x, 'e')))]; }
      case 'd': {
        const p = pr(x), l = child(p, 'begChr') ? val(p, 'begChr') ?? '' : '(', r = child(p, 'endChr') ? val(p, 'endChr') ?? '' : ')', sep = child(p, 'sepChr') ? val(p, 'sepChr') ?? '' : '|', inner = all(x, 'e').map(kids);
        const g = inner.length === 1 && inner[0]!.t === 'grid' ? inner[0]! : null, env = g && (g.env === 'matrix' || g.env === 'aligned') ? ({ '()': 'pmatrix', '[]': 'bmatrix', '||': 'vmatrix', '{': 'cases' } as Record<string, Env>)[l + r] : undefined;
        if (g && env) return [{ ...g, env }]; return [{ t: 'fence', l, r, c: row(inner.flatMap((c, i) => [...(i && sep ? [{ t: 'o', v: sep } as M] : []), ...parts(c)])) }];
      }
      case 'm': return [{ t: 'grid', env: all(child(pr(x), 'mcs'), 'mc').some((c) => val(child(c, 'mcPr'), 'mcJc') === 'right') ? 'aligned' : 'matrix', rows: all(x, 'mr').map((r) => all(r, 'e').map(kids)) }];
      case 'eqArr': return [{ t: 'grid', env: 'aligned', rows: all(x, 'e').map((r) => { const cells: M[][] = [[]]; for (const c of parts(kids(r))) if (c.t === 'o' && c.v === '&') cells.push([]); else cells.at(-1)!.push(c); return cells.map(row); }) }];
      case 'func': return [...parts(kids(child(x, 'fName'))), ...parts(kids(child(x, 'e')))];
      case 'limLow': case 'limUpp': { const a = kids(child(x, 'e')), lim = kids(child(x, 'lim')), key = x.name === 'limLow' ? 'under' : 'over'; return [a.t === 'fn' && key === 'under' ? { t: 'script', a, sub: lim } : a.t === 'stack' && !a[key] && a.a.t !== 'mark' ? { ...a, [key]: lim } : { t: 'stack', a, [key]: lim }]; }
      case 'acc': { const c = child(pr(x), 'chr') ? val(pr(x), 'chr') ?? '' : '\u0302', v = Object.entries(ACCENTS).find(([, k]) => k === c)?.[0] ?? (/[\u0304\u0305¯]/.test(c) ? '¯' : null); if (!v) odd(); return v ? [{ t: 'mark', v, a: kids(child(x, 'e')) }] : parts(kids(child(x, 'e'))); }
      case 'bar': return [{ t: 'mark', v: val(pr(x), 'pos') === 'top' ? '¯' : '_', a: kids(child(x, 'e')) }];
      case 'groupChr': { const top = val(pr(x), 'pos') === 'top', c = child(pr(x), 'chr') ? val(pr(x), 'chr') : '⏟'; if (c !== '⏞' && c !== '⏟') odd(); return [{ t: 'mark', v: top ? '⏞' : '⏟', a: kids(child(x, 'e')) }]; }
      case 'borderBox': odd(); return parts(kids(child(x, 'e'))); case 'box': case 'phant': return parts(kids(child(x, 'e')));
      case 'ins': case 'moveTo': case 'oMath': case 'sdtContent': return x.children.flatMap(read); case 'sdt': return x.children.flatMap(read);
      default: return [];
    }
  };
  return kids(e);
}
