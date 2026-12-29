/** Things in the text whose words come from elsewhere: merge fields, citations and the list of sources. */
import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import { choiceOf, cited, cleanSource, fieldFor, fieldText, needsValue, type Test, equationText, mathML, parseMath, type Cited, type CiteStyle, type Node as DocNode, type Person, type Run } from '@baobab/docs';
import { t } from '../i18n.ts';

declare module '@tiptap/core' { interface EditorEvents { fields: object; /** Someone wants to write an equation, or to change the one at `pos`. */ equation: { pos: number | null }; /** Someone wants words that depend on the list, or to change those at `pos`. */ choice: { pos: number | null } } }

export const TEST_NAMES: Record<Test, string> = { is: 'is', not: 'is not', has: 'contains', filled: 'is filled in', empty: 'is empty', more: 'is more than', less: 'is less than' };
/** A field as people read it in the text. */
const named = (attrs: Record<string, unknown>) => { const c = choiceOf(attrs); return c ? `«${t('If {name} {test}', { name: c.name, test: t(TEST_NAMES[c.test]) })}${needsValue(c.test) ? ` ${c.value}` : ''}: ${c.yes || '–'} | ${c.no || '–'}»` : `«${String(attrs.name)}»`; };

export interface Around { style: CiteStyle; person: Person | null }
/** What the fields of each open document show at the moment. */
const around = new WeakMap<Editor, Around>();
export function showFields(editor: Editor, a: Around) { const old = around.get(editor); if (old?.style === a.style && old.person === a.person) return; around.set(editor, a); editor.emit('fields', {}); }
const cache = new WeakMap<PmNode, Partial<Record<CiteStyle, Cited>>>();
function sources(editor: Editor): Cited { const doc = editor.state.doc, style = around.get(editor)?.style ?? 'apa', known = cache.get(doc) ?? {}; cache.set(doc, known); return known[style] ??= cited(doc.toJSON() as DocNode, style); }

/** Draws again when the document or what the fields show has changed. */
export function drawn(editor: Editor, dom: HTMLElement, draw: () => string, put: () => void) {
  let shown: string | null = null; const f = () => { const next = draw(); if (next !== shown) { shown = next; put(); } }; f(); editor.on('update', f); editor.on('fields', f);
  return { dom, ignoreMutation: () => true, destroy: () => { editor.off('update', f); editor.off('fields', f); } };
}
const write = (dom: HTMLElement, runs: Run[]) => dom.append(...runs.map((r) => (r.italic ? Object.assign(document.createElement('i'), { textContent: r.text }) : document.createTextNode(r.text))));

export const Field = Node.create({
  name: 'field', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => ({ name: { default: '', parseHTML: (e) => e.getAttribute('data-field') ?? '', renderHTML: (a) => ({ 'data-field': a.name }) }, ...Object.fromEntries(['test', 'value', 'yes', 'no'].map((k) => [k, { default: null, parseHTML: (e: HTMLElement) => e.getAttribute(`data-${k}`)?.slice(0, 5000) ?? null, renderHTML: (a: Record<string, unknown>) => (a.test && a[k] !== null ? { [`data-${k}`]: a[k] } : {}) }])) }),
  parseHTML: () => [{ tag: 'span[data-field]' }], renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'merge-field' }), fieldText(node.attrs)], renderText: ({ node }) => fieldText(node.attrs),
  addKeyboardShortcuts() { const open = () => { const { selection } = this.editor.state; if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'field' || !choiceOf(selection.node.attrs)) return false; this.editor.emit('choice', { pos: selection.from }); return true; }; return { Enter: open, F2: open }; },
  addNodeView() { return ({ node, editor, getPos }) => { const dom = document.createElement('span'), name = String(node.attrs.name); dom.className = 'merge-field'; dom.dataset.field = name; const own = choiceOf(node.attrs); dom.title = own ? t('Double-click to change these words') : t('Merge field: {name}', { name });
    if (own) { let was = false; dom.addEventListener('pointerdown', () => { was = dom.classList.contains('ProseMirror-selectednode'); }); dom.addEventListener('click', (e) => { const pos = getPos(); if ((was || e.detail === 2) && editor.isEditable && typeof pos === 'number') editor.emit('choice', { pos }); }); }
     const text = () => { const p = around.get(editor)?.person; return (p ? fieldFor(node.attrs, p) : undefined) ?? named(node.attrs); }; return drawn(editor, dom, text, () => { dom.textContent = text() || '\u200b'; dom.classList.toggle('filled', !!around.get(editor)?.person); }); }; },
});

export const Equation = Node.create({
  name: 'equation', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => ({
    source: { default: '', parseHTML: (e) => (e.getAttribute('data-equation') ?? e.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? '').slice(0, 5000), renderHTML: (a) => ({ 'data-equation': a.source }) },
    display: { default: false, parseHTML: (e) => e.hasAttribute('data-display') || e.getAttribute('display') === 'block', renderHTML: (a) => (a.display ? { 'data-display': '' } : {}) },
  }),
  // Equations copied from a web page come along when the page carries their text, as Wikipedia does.
  parseHTML: () => [{ tag: 'span[data-equation]' }, { tag: 'math', getAttrs: (e) => (e.querySelector('annotation[encoding="application/x-tex"]') ? null : false) }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'equation' }), equationText(node.attrs.source)], renderText: ({ node }) => equationText(node.attrs.source),
  addKeyboardShortcuts() { const open = () => { const { selection } = this.editor.state; if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'equation') return false; this.editor.emit('equation', { pos: selection.from }); return true; }; return { 'Alt-=': () => { if (!open()) this.editor.emit('equation', { pos: null }); return true; }, Enter: open, F2: open }; },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('span'); dom.contentEditable = 'false'; let was = false;
      const draw = (n: PmNode) => { dom.className = 'equation'; dom.toggleAttribute('data-display', !!n.attrs.display); dom.title = editor.isEditable ? t('Double-click to change this equation') : ''; const source = String(n.attrs.source); dom.dataset.equation = source; if (source.trim()) dom.innerHTML = mathML(parseMath(source).tree, !!n.attrs.display); else dom.textContent = t('Equation'); }; draw(node);
      const open = () => { const pos = getPos(); if (editor.isEditable && typeof pos === 'number') editor.emit('equation', { pos }); };
      // A second tap on a phone does the same as a double click.
      dom.addEventListener('pointerdown', () => { was = dom.classList.contains('ProseMirror-selectednode'); }); dom.addEventListener('click', (e) => { if (was || e.detail === 2) open(); });
      return { dom, update: (n) => { if (n.type !== node.type) return false; draw(n); return true; }, ignoreMutation: () => true };
    };
  },
});

export const Citation = Node.create({
  name: 'citation', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => ({
    source: { default: null, parseHTML: (e) => { try { return cleanSource(JSON.parse(e.getAttribute('data-source') ?? '')); } catch { return null; } }, renderHTML: (a) => ({ 'data-source': JSON.stringify(a.source) }) },
    page: { default: '', parseHTML: (e) => (e.getAttribute('data-page') ?? '').slice(0, 40), renderHTML: (a) => ({ 'data-page': a.page }) },
  }),
  parseHTML: () => [{ tag: 'span[data-source]' }], renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'citation' })],
  addNodeView() { return ({ node, editor }) => { const dom = document.createElement('span'); dom.className = 'citation'; dom.title = String(node.attrs.source?.title ?? ''); const text = () => sources(editor).mark(String(node.attrs.source?.id ?? ''), String(node.attrs.page ?? '')) || '(…)'; return drawn(editor, dom, text, () => { dom.textContent = text(); }); }; },
});

export const Bibliography = Node.create({
  name: 'bibliography', group: 'block', atom: true, selectable: true,
  parseHTML: () => [{ tag: 'div[data-bibliography]' }], renderHTML: () => ['div', { 'data-bibliography': '' }],
  addNodeView() { return ({ editor }) => { const dom = document.createElement('div'); dom.className = 'bibliography'; dom.contentEditable = 'false'; const list = () => sources(editor).entries; return drawn(editor, dom, () => JSON.stringify(list().map((e) => e.runs)), () => { const all = list(); dom.replaceChildren(...(all.length ? all : [{ runs: [{ text: t('Sources you cite will be listed here.') }] }]).map((e) => { const p = document.createElement('p'); write(p, e.runs); return p; })); }); }; },
});
