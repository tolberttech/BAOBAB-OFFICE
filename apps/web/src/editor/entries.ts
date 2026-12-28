/** Form fields in the text. They can be filled in while the text is written, and also when the rest of the text is locked. */
import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { cleanEntry, hintOf, entryText, type Entry as Answer, type EntryKind } from '@baobab/docs';
import { t } from '../i18n.ts';

declare module '@tiptap/core' { interface EditorEvents { /** Someone wants a new form field, or to change the settings of the one at `pos`. */ entry: { pos: number | null } } }

export const KINDS: Record<EntryKind, string> = { text: 'Text', check: 'Tick box', choice: 'Choice', date: 'Date' };
const filling = new WeakSet<Editor>();
/** The text is locked, but its fields are open. */
export function openFields(editor: Editor, open: boolean) { if (filling.has(editor) === open) return; if (open) filling.add(editor); else filling.delete(editor); editor.emit('fields', {}); }

/** All fields with where they stand. */
export function fieldsIn(doc: PmNode): { pos: number; entry: Answer }[] { const out: { pos: number; entry: Answer }[] = []; doc.descendants((n, pos) => { if (n.type.name === 'entry') out.push({ pos, entry: cleanEntry(n.attrs) }); }); return out; }
const CONTROLS = '.entry > :is([contenteditable], input, select)';
/** Goes to the next field, or to the next empty one. False when there is none. */
export function nextField(editor: Editor, from: Element | null, empty = false): boolean {
  const all = [...editor.view.dom.querySelectorAll<HTMLElement>(CONTROLS)], at = from ? all.indexOf(from as HTMLElement) : -1, to = [...all.slice(at + 1), ...(empty ? all.slice(0, at + 1) : [])].find((e) => !empty || !e.closest('.entry')!.hasAttribute('data-filled'));
  to?.focus(); to?.scrollIntoView({ block: 'nearest' }); return !!to;
}
/** Empties all fields, as one step for undo. */
export function emptyFields(editor: Editor) { const tr = editor.state.tr; for (const { pos, entry } of fieldsIn(tr.doc)) if (entry.value) tr.setNodeAttribute(pos, 'value', ''); if (tr.docChanged) editor.view.dispatch(tr); }

export const Entry = Node.create({
  name: 'entry', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => ({
    kind: { default: 'text', parseHTML: (e) => e.getAttribute('data-entry'), renderHTML: (a) => ({ 'data-entry': a.kind }) },
    label: { default: '', parseHTML: (e) => e.getAttribute('data-label') ?? '', renderHTML: (a) => ({ 'data-label': a.label }) },
    value: { default: '', parseHTML: (e) => e.getAttribute('data-value') ?? '', renderHTML: (a) => ({ 'data-value': a.value }) },
    options: { default: [], parseHTML: (e) => { try { return cleanEntry({ kind: 'choice', options: JSON.parse(e.getAttribute('data-options') ?? '[]') }).options; } catch { return []; } }, renderHTML: (a) => (a.options?.length ? { 'data-options': JSON.stringify(a.options) } : {}) },
  }),
  parseHTML: () => [{ tag: 'span[data-entry]' }], renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'entry' }), entryText(cleanEntry(node.attrs)) || '____'], renderText: ({ node }) => entryText(cleanEntry(node.attrs)) || '____',
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('span'), kind = cleanEntry(node.attrs).kind; dom.className = 'entry'; dom.contentEditable = 'false'; dom.dataset.entry = kind; let entry = cleanEntry(node.attrs);
      const control = document.createElement(kind === 'text' ? 'span' : kind === 'choice' ? 'select' : 'input') as HTMLElement & { value: string; checked: boolean; disabled: boolean; type: string };
      const gear = Object.assign(document.createElement('button'), { type: 'button', textContent: '⋯', className: 'entry-gear' }); dom.append(control);
      if (kind === 'check') control.type = 'checkbox'; else if (kind === 'date') control.type = 'date'; else if (kind === 'text') control.setAttribute('role', 'textbox');
      // The control already shows what was typed; setting it again would move the caret.
      const words = () => control.innerText.replace(/\n$/, '');
      const read = () => (kind === 'check' ? (control.checked ? 'yes' : '') : kind === 'text' ? words() : control.value);
      const draw = () => {
        const { label, value, options } = entry, open = editor.isEditable || filling.has(editor), name = label || t(KINDS[kind]), pos = getPos(), hint = hintOf(entry, typeof pos === 'number' && pos <= editor.state.doc.content.size ? editor.state.doc.resolve(pos).parent.textBetween(0, editor.state.doc.resolve(pos).parent.content.size, ' ', () => ' ') : ''); dom.toggleAttribute('data-filled', !!value); control.setAttribute('aria-label', name); dom.title = label;
        if (kind === 'text') { const how = open ? 'plaintext-only' : 'false'; if (control.contentEditable !== how) try { control.contentEditable = how; } catch { control.contentEditable = 'true'; } control.setAttribute('aria-readonly', String(!open)); control.dataset.hint = hint || t('Enter text'); if (words() !== value) control.textContent = value; }
        else { control.disabled = !open; if (kind === 'check') control.checked = !!value; else { if (kind === 'choice') { const list = [...options, ...(value && !options.includes(value) ? [value] : [])], key = JSON.stringify([hint, list]); if (control.dataset.list !== key) { control.dataset.list = key; control.replaceChildren(new Option(hint || t('Choose'), ''), ...list.map((o) => new Option(o, o))); } } if (control.value !== value) control.value = value; } }
        gear.setAttribute('aria-label', t('Settings of the field {name}', { name })); if (editor.isEditable) dom.append(gear); else gear.remove();
      };
      const store = () => {
        const pos = getPos(), value = read(); if (typeof pos !== 'number' || value === entry.value) return; if (!value && kind === 'text') control.textContent = '';
        entry = { ...entry, value }; editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'value', value.slice(0, 5000)));
      };
      control.addEventListener(kind === 'text' ? 'input' : 'change', store);
      if (kind === 'text') control.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? ''); });
      control.addEventListener('keydown', (e) => {
        if (e.isComposing) return; if (e.key === 'Enter' && !e.shiftKey && kind !== 'choice') { e.preventDefault(); nextField(editor, control); }
        if (e.key === 'Tab' && !e.shiftKey && nextField(editor, control)) e.preventDefault();
        if (e.key === 'Escape' && editor.isEditable) { const pos = getPos(); if (typeof pos === 'number') editor.chain().focus(pos + 1).run(); }
      });
      gear.addEventListener('click', () => { const pos = getPos(); if (typeof pos === 'number') editor.emit('entry', { pos }); });
      draw(); editor.on('fields', draw);
      // What happens inside the field is not for the text around it.
      return { dom, stopEvent: (e) => e.target !== dom, ignoreMutation: () => true, destroy: () => { editor.off('fields', draw); }, update: (n) => { if (n.type !== node.type || n.attrs.kind !== kind) return false; entry = cleanEntry(n.attrs); draw(); return true; } };
    };
  },
});
