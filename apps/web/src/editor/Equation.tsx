/** Equations: how they are drawn in the text, and the window in which they are written. */
import './look.css';
import '@fontsource/stix-two-math/400.css';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Editor } from '@tiptap/core';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { mathML, mathSource, parseMath } from '@baobab/docs';
import { t } from '../i18n.ts';
import { Button, Dialog } from '../ui/kit.tsx';

/** The drawing of an equation. `mathML` makes every word in it harmless. */
const Drawn = ({ source, block }: { source: string; block?: boolean }) => { const html = useMemo(() => mathML(parseMath(source).tree, block), [source, block]); return <span className="maths" dangerouslySetInnerHTML={{ __html: html }} />; };

/** What a button puts in: `{}` are the places to fill, and the first one gets what was chosen. `[name, what it puts in, how it looks]` */
type Piece = [name: string, put: string, look?: string];
const FORMS: Piece[] = [
  ['Fraction', '\\frac{}{}', '\\frac{a}{b}'], ['Raised', '^{}', 'x^n'], ['Lowered', '_{}', 'x_i'], ['Square root', '\\sqrt{}', '\\sqrt{x}'], ['Root', '\\sqrt[n]{}', '\\sqrt[n]{x}'], ['Brackets that grow', '\\left({}\\right)', '\\left(\\frac{a}{b}\\right)'], ['Absolute value', '\\left|{}\\right|', '\\left|x\\right|'],
  ['Sum', '\\sum_{}^{}', '\\sum'], ['Product', '\\prod_{}^{}', '\\prod'], ['Integral', '\\int_{}^{}', '\\int'], ['Limit', '\\lim_{x \\to {}}', '\\lim'], ['Arrow above', '\\vec{}', '\\vec{v}'], ['Hat', '\\hat{}', '\\hat{x}'], ['Line above', '\\overline{}', '\\overline{x}'],
  ['Matrix', '\\begin{pmatrix} {} &  \\\\  &  \\end{pmatrix}', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}'], ['Cases', '\\begin{cases} {} & \\text{if } \\\\  & \\text{if } \\end{cases}', '\\begin{cases} a \\\\ b \\end{cases}'], ['Lines below each other', '\\begin{aligned} {} & =  \\\\  & =  \\end{aligned}', '\\begin{aligned} a & = b \\\\ c & = d \\end{aligned}'], ['Choose', '\\binom{}{}', '\\binom{n}{k}'], ['Words', '\\text{}', '\\text{abc}'],
];
const signs = (s: string): Piece[] => s.split(' ').map((x) => [x.slice(1), `${x} `, x]);
const GROUPS: [string, Piece[]][] = [
  ['Forms', FORMS], ['Signs', signs('\\pm \\times \\div \\cdot \\neq \\approx \\leq \\geq \\equiv \\propto \\infty \\partial \\nabla \\in \\notin \\subset \\cup \\cap \\forall \\exists \\to \\Rightarrow \\Leftrightarrow \\rightleftharpoons \\therefore \\perp \\parallel \\angle \\degree')],
  ['Greek letters', signs('\\alpha \\beta \\gamma \\delta \\epsilon \\zeta \\eta \\theta \\lambda \\mu \\nu \\xi \\pi \\rho \\sigma \\tau \\varphi \\chi \\psi \\omega \\Gamma \\Delta \\Theta \\Lambda \\Pi \\Sigma \\Phi \\Psi \\Omega')],
];
const READY: Piece[] = [
  ['Quadratic formula', 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'], ['Theorem of Pythagoras', 'a^2 + b^2 = c^2'], ['Area of a circle', 'A = \\pi r^2'], ['Compound interest', 'A = P\\left(1 + \\frac{r}{n}\\right)^{nt}'], ['Mean', '\\overline{x} = \\frac{1}{n}\\sum_{i = 1}^n x_i'], ['Standard deviation', '\\sigma = \\sqrt{\\frac{1}{n}\\sum_{i = 1}^n (x_i - \\overline{x})^2}'],
  ['Derivative', "f'(x) = \\lim_{h \\to 0} \\frac{f(x + h) - f(x)}{h}"], ['Binomial theorem', '(a + b)^n = \\sum_{k = 0}^n \\binom{n}{k} a^k b^{n - k}'], ['Normal distribution', 'f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}} e^{-\\frac{(x - \\mu)^2}{2\\sigma^2}}'], ['Photosynthesis', '6CO_2 + 6H_2O \\to C_6H_{12}O_6 + 6O_2'],
];

export function EquationDialog({ source, display, fresh, onSave, onClose }: { source: string; display: boolean; fresh: boolean; onSave: (source: string, display: boolean) => void; onClose: () => void }) {
  const [text, setText] = useState(source), [block, setBlock] = useState(display), [group, setGroup] = useState(0), box = useRef<HTMLTextAreaElement>(null), read = useMemo(() => parseMath(text), [text]);
  // Goes through the browser's own typing, so that Ctrl+Z works in the box.
  const put = (piece: string) => {
    const b = box.current!; b.focus(); const from = b.selectionStart, chosen = b.value.slice(from, b.selectionEnd), before = /\\[a-zA-Z]+$/.test(b.value.slice(0, from)) && /^[a-zA-Z]/.test(piece) ? ' ' : '', hole = piece.indexOf('{}'), out = before + (hole < 0 ? piece : piece.slice(0, hole + 1) + chosen + piece.slice(hole + 1));
    if (!document.execCommand('insertText', false, out)) { b.setRangeText(out, from, b.selectionEnd, 'end'); setText(b.value); } const at = from + (hole < 0 ? out.length : before.length + hole + 1 + chosen.length); b.setSelectionRange(at, at);
  };
  const save = () => { const s = mathSource(read.tree); if (s) onSave(s, block); };
  return (
    <Dialog wide title={fresh ? t('New equation') : t('Equation')} onClose={onClose}>
      <form className="equation-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="equation-shown" role="group" aria-label={t('How it will look')}>{text.trim() ? <Drawn source={text} block /> : <span className="hint">{t('Your equation appears here.')}</span>}</div>
        <label className="field">{t('Equation as text')}<textarea ref={box} rows={3} spellCheck={false} maxLength={5000} value={text} autoFocus placeholder="a^2 + b^2 = c^2" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); } }} /></label>
        <p className="hint" role="status">{read.unknown.length ? t('Not understood: {names}', { names: read.unknown.join(', ') }) : t('Write it as you say it: x^2 raises, x_1 lowers, \\sqrt{x} is a root. It is the usual LaTeX way, so equations from elsewhere can be pasted here.')}</p>
        <div className="equation-tabs" role="group" aria-label={t('Things to put in')}>{[...GROUPS.map(([n]) => n), 'Ready equations'].map((n, i) => <Button key={n} aria-pressed={group === i} look={group === i ? 'primary' : undefined} onClick={() => setGroup(i)}>{t(n)}</Button>)}</div>
        {GROUPS[group] ? <div className="equation-pieces">{GROUPS[group][1].map(([name, piece, look]) => <button key={name} type="button" title={t(name)} onClick={() => put(piece)}><span className="sr">{t(name)}</span><span aria-hidden><Drawn source={look ?? piece} /></span></button>)}</div>
          : <div className="equation-ready">{READY.map(([name, piece]) => <button key={name} type="button" onClick={() => { setText(piece); box.current?.focus(); }}><small>{t(name)}</small><Drawn source={piece} /></button>)}</div>}
        <label className="check"><input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} />{t('On a line of its own, in the middle')}</label>
        <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary" disabled={!text.trim()}>{fresh ? t('Insert') : t('Save')}</Button></footer>
      </form>
    </Dialog>
  );
}

const Charts = lazy(() => import('./ChartDialog.tsx')), Diagrams = lazy(() => import('./DiagramDialog.tsx'));
/** Opens the window of a chart or diagram. It comes only when somebody wants one. */
export function ChartWindow({ editor }: { editor: Editor }) {
  const [now, setNow] = useState<{ pos: number | null; diagram: boolean } | null>(null), [chart, diagram] = useMemo(() => [false, true].map((d) => (e: { pos: number | null }) => { if (editor.isEditable) setNow({ ...e, diagram: d }); }), [editor]) as [(e: { pos: number | null }) => void, (e: { pos: number | null }) => void]; useEffect(() => { editor.on('chart', chart); editor.on('diagram', diagram); return () => { editor.off('chart', chart); editor.off('diagram', diagram); }; }, [editor, chart, diagram]);
  const Window = now?.diagram ? Diagrams : Charts; return now && <Suspense><Window editor={editor} pos={now.pos} onClose={() => setNow(null)} /></Suspense>;
}
/** Opens the window when a new equation is wanted or one in the text is to be changed. */
export function Equations({ editor }: { editor: Editor }) {
  const [now, setNow] = useState<{ pos: number | null; source: string; display: boolean } | null>(null);
  useEffect(() => { const f = ({ pos }: { pos: number | null }) => { if (!editor.isEditable) return; const n = pos === null ? null : editor.state.doc.nodeAt(pos), alone = editor.state.selection.$from.parent.content.size === 0; setNow(n?.type.name === 'equation' ? { pos, source: n.attrs.source, display: n.attrs.display } : { pos: null, source: '', display: alone }); }; editor.on('equation', f); return () => { editor.off('equation', f); }; }, [editor]);
  if (!now) return null; // The text takes the keys at once, so that nothing typed right after is lost.
  const close = () => { flushSync(() => setNow(null)); editor.view.focus(); };
  return <EquationDialog source={now.source} display={now.display} fresh={now.pos === null} onClose={close} onSave={(source, display) => {
    // One step for undo, also right after typing.
    const step = () => (yUndoPluginKey.getState(editor.state) as { undoManager?: { stopCapturing(): void } } | undefined)?.undoManager?.stopCapturing(); step();
    if (now.pos === null) editor.commands.insertContent({ type: 'equation', attrs: { source, display } });
    // Someone else may have changed the text in the meantime; then the equation is looked up by what it said.
    else { let at = editor.state.doc.nodeAt(now.pos)?.type.name === 'equation' && editor.state.doc.nodeAt(now.pos)!.attrs.source === now.source ? now.pos : -1; if (at < 0) editor.state.doc.descendants((n, pos) => { if (at < 0 && n.type.name === 'equation' && n.attrs.source === now.source) at = pos; }); if (at >= 0) editor.view.dispatch(editor.state.tr.setNodeAttribute(at, 'source', source).setNodeAttribute(at, 'display', display)); }
    step(); close();
  }} />;
}
