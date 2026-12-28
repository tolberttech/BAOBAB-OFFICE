/** Things in the text whose words come from elsewhere: merge fields, citations and the list of sources. */
import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { cited, cleanSource, valueOf, type Cited, type CiteStyle, type Node as DocNode, type Person, type Run } from '@baobab/docs';
import { t } from '../i18n.ts';

declare module '@tiptap/core' { interface EditorEvents { fields: object } }

export interface Around { style: CiteStyle; person: Person | null }
/** What the fields of each open document show at the moment. */
const around = new WeakMap<Editor, Around>();
export function showFields(editor: Editor, a: Around) { const old = around.get(editor); if (old?.style === a.style && old.person === a.person) return; around.set(editor, a); editor.emit('fields', {}); }
const cache = new WeakMap<PmNode, Partial<Record<CiteStyle, Cited>>>();
function sources(editor: Editor): Cited { const doc = editor.state.doc, style = around.get(editor)?.style ?? 'apa', known = cache.get(doc) ?? {}; cache.set(doc, known); return known[style] ??= cited(doc.toJSON() as DocNode, style); }

/** Draws again when the document or what the fields show has changed. */
function drawn(editor: Editor, dom: HTMLElement, draw: () => string, put: () => void) {
  let shown: string | null = null; const f = () => { const next = draw(); if (next !== shown) { shown = next; put(); } }; f(); editor.on('update', f); editor.on('fields', f);
  return { dom, ignoreMutation: () => true, destroy: () => { editor.off('update', f); editor.off('fields', f); } };
}
const write = (dom: HTMLElement, runs: Run[]) => dom.append(...runs.map((r) => (r.italic ? Object.assign(document.createElement('i'), { textContent: r.text }) : document.createTextNode(r.text))));

export const Field = Node.create({
  name: 'field', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => ({ name: { default: '', parseHTML: (e) => e.getAttribute('data-field') ?? '', renderHTML: (a) => ({ 'data-field': a.name }) } }),
  parseHTML: () => [{ tag: 'span[data-field]' }], renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'merge-field' }), `«${node.attrs.name}»`], renderText: ({ node }) => `«${node.attrs.name}»`,
  addNodeView() { return ({ node, editor }) => { const dom = document.createElement('span'), name = String(node.attrs.name); dom.className = 'merge-field'; dom.dataset.field = name; dom.title = t('Merge field: {name}', { name }); const text = () => { const p = around.get(editor)?.person; return p ? valueOf(p, name) ?? `«${name}»` : `«${name}»`; }; return drawn(editor, dom, text, () => { dom.textContent = text() || '\u200b'; dom.classList.toggle('filled', !!around.get(editor)?.person); }); }; },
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
