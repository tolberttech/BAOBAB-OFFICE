/** Marks beside a paragraph: a box to tick, important, a question and others. They stand in the margin and are an attribute of the paragraph, so they go wherever it goes. */
import { Extension, InputRule, type Editor } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { isTag, type Tag } from '@baobab/notes';
import { t } from '../i18n.ts';

export const TAG_NAMES: Record<Tag, string> = { todo: 'To do', done: 'Done', important: 'Important', question: 'Question', idea: 'Idea', remember: 'Remember for later', contact: 'Contact' };
/** Those one can choose, in the order of their keys. Done comes from ticking. */
export const CHOICES: Tag[] = ['todo', 'important', 'question', 'idea', 'remember', 'contact'];
const PATHS: Record<Tag, string> = {
  todo: '<rect x="4" y="4" width="16" height="16" rx="3"/>', done: '<rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor"/><path d="m8 12.5 3 3 5.5-6.5" stroke="#fff"/>', important: '<path fill="currentColor" d="m12 3 2.7 5.8 6.3.8-4.6 4.4 1.200 6.300L12 17.200 6.400 20.300l1.200-6.300L3 9.600l6.300-.8z"/>', question: '<circle cx="12" cy="12" r="9"/><path d="M9.300 9.300a2.800 2.800 0 0 1 5.400 1c0 1.900-2.700 2.300-2.700 3.700M12 17v.01"/>',
  idea: '<path d="M9 18h6M10 21h4M8.500 14.500a6 6 0 1 1 7 0c-.7.600-1 1.200-1 2h-5c0-.8-.3-1.400-1-2z"/>', remember: '<path fill="currentColor" d="M7 3h10v18l-5-4-5 4z"/>', contact: '<path d="M5 4h4l1.500 5-2.500 1.500a12 12 0 0 0 5.500 5.500L15 13.500l5 1.500v4a1.500 1.500 0 0 1-1.600 1.500C10.500 20 4 13.500 3.500 5.600A1.500 1.500 0 0 1 5 4z"/>',
};
export const tagIcon = (tag: Tag) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[tag]}</svg>`;

declare module '@tiptap/core' { interface Commands<ReturnType> { tags: { /** The same mark again takes it away. */ setTag: (tag: Tag | null) => ReturnType } } }
const tick = (editor: Editor, pos: number) => { const n = editor.state.doc.nodeAt(pos), tag = n?.attrs.tag as Tag; if (tag === 'todo' || tag === 'done') editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'tag', tag === 'done' ? 'todo' : 'done')); };

export const Tags = Extension.create({
  name: 'tags', priority: 1000,
  addGlobalAttributes: () => [{ types: ['paragraph', 'heading'], attributes: { tag: { default: null, parseHTML: (e) => { const v = e.getAttribute('data-tag'); return isTag(v) ? v : null; }, renderHTML: (a) => (isTag(a.tag) ? { 'data-tag': a.tag } : {}) } } }],
  addCommands() { return { setTag: (tag) => ({ state, tr, dispatch }) => { const found: { pos: number; tag: unknown }[] = []; state.doc.nodesBetween(state.selection.from, state.selection.to, (n, pos) => { if (n.type.name === 'paragraph' || n.type.name === 'heading') found.push({ pos, tag: n.attrs.tag }); }); if (!found.length) return false; const same = found.every((f) => f.tag === tag || (tag === 'todo' && f.tag === 'done')); if (dispatch) for (const f of found) tr.setNodeAttribute(f.pos, 'tag', same ? null : tag); return true; } }; },
  addKeyboardShortcuts() {
    const here = (e: Editor) => { const { $from, empty } = e.state.selection, tag = $from.parent.attrs.tag as Tag | null | undefined; return tag && empty && $from.depth ? { tag, pos: $from.before(), first: $from.parentOffset === 0, blank: !$from.parent.content.size } : null; };
    return {
      ...Object.fromEntries(CHOICES.map((tag, i) => [`Alt-${i + 1}`, ({ editor }: { editor: Editor }) => editor.commands.setTag(tag)])),
      'Mod-Enter': ({ editor }) => { const x = here(editor); if (x && (x.tag === 'todo' || x.tag === 'done')) { tick(editor, x.pos); return true; } return editor.commands.setTag('todo'); },
      Backspace: ({ editor }) => { const x = here(editor); return !!x?.first && editor.commands.setTag(null); },
      // A list of boxes goes on by itself; an empty one ends it. The other marks are for one paragraph.
      Enter: ({ editor }) => { const x = here(editor); if (!x) return false; if (x.blank) return editor.commands.command(({ tr }) => { tr.setNodeAttribute(x.pos, 'tag', null); return true; }); if (!editor.commands.first(({ commands }) => [() => commands.splitListItem('listItem'), () => commands.splitBlock()])) return false; const next = editor.state.selection.$from, goes = x.tag === 'todo' || x.tag === 'done' ? 'todo' : null; if (next.depth && next.parent.attrs.tag !== goes) editor.view.dispatch(editor.state.tr.setNodeAttribute(next.before(), 'tag', goes)); return true; },
    };
  },
  addInputRules: () => [new InputRule({ find: /^\[( |x)?\]\s$/i, handler: ({ state, range, match }) => { const at = state.doc.resolve(range.from); if (at.parent.type.name !== 'paragraph') return null; state.tr.delete(range.from, range.to).setNodeAttribute(at.before(), 'tag', match[1]?.toLowerCase() === 'x' ? 'done' : 'todo'); return undefined; } })],
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [new Plugin({ props: { decorations: ({ doc }) => { const all: Decoration[] = []; doc.descendants((n, pos) => { if (n.isTextblock && isTag(n.attrs.tag)) { const tag = n.attrs.tag; all.push(Decoration.widget(pos + 1, (view) => {
      const box = tag === 'todo' || tag === 'done', el = document.createElement(box ? 'button' : 'span'); el.className = 'note-tag'; el.dataset.tag = tag; el.contentEditable = 'false'; el.innerHTML = tagIcon(tag); el.title = t(TAG_NAMES[tag]); if (box) { (el as HTMLButtonElement).type = 'button'; el.tabIndex = -1; el.setAttribute('role', 'checkbox'); el.setAttribute('aria-checked', String(tag === 'done')); el.setAttribute('aria-label', t('Done')); (el as HTMLButtonElement).disabled = !editor.isEditable; el.addEventListener('mousedown', (e) => e.preventDefault()); el.addEventListener('click', () => { if (editor.isEditable) tick(editor, view.posAtDOM(el, 0) - 1); }); } else { el.setAttribute('role', 'img'); el.setAttribute('aria-label', t(TAG_NAMES[tag])); } return el;
    }, { side: -1, key: `${tag} ${editor.isEditable}`, ignoreSelection: true, stopEvent: () => true })); } return !n.isTextblock; }); return DecorationSet.create(doc, all); } } })];
  },
});
