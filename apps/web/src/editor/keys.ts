/** Keys that people know from Word, and changing between small and capital letters. */
import { Extension, type Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { HEADINGS, STYLE_MARKS } from '@baobab/docs';
import { locale } from '../i18n.ts';

declare module '@tiptap/core' { interface Commands<ReturnType> { wordKeys: { changeCase: () => ReturnType } } }

const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
/** small → Each Word Large → ALL CAPITALS → small */
export function nextCase(words: string, lang?: string): (s: string, start: boolean) => string {
  const low = words.toLocaleLowerCase(lang), up = words.toLocaleUpperCase(lang), first = (s: string, start: boolean) => s.toLocaleLowerCase(lang).replace(/(^|[^\p{L}\p{N}\p{M}'’])(\p{L})/gu, (all, a: string, b: string, at: number) => (at || a || start ? a + b.toLocaleUpperCase(lang) : all));
  if (words === low && low !== up) return first; if (words !== up) return (s) => s.toLocaleUpperCase(lang); return (s) => s.toLocaleLowerCase(lang);
}
function resize(editor: Editor, by: 1 | -1): boolean {
  const level = editor.isActive('heading') ? Number(editor.getAttributes('heading').level) : 0, usual = parseFloat(getComputedStyle(editor.view.dom).fontSize) * 0.75, now = parseFloat(String(editor.getAttributes('textStyle').fontSize ?? '')) || HEADINGS[level - 1]?.size || Math.round(usual) || 11;
  const to = by > 0 ? SIZES.find((n) => n > now) : SIZES.findLast((n) => n < now); return to ? editor.commands.setFontSize(`${to}pt`) : true;
}
export const WordKeys = Extension.create({
  name: 'wordKeys', priority: 1000,
  addCommands() {
    return { changeCase: () => ({ state, tr, dispatch }) => {
      let { from, to } = state.selection; const { $from } = state.selection;
      // Without a selection it is the word at the caret.
      if (from === to) { const text = $from.parent.textBetween(0, $from.parent.content.size, undefined, '\ufffc'), at = $from.parentOffset, word = /[\p{L}\p{M}\p{N}'’]/u; let a = at, b = at; while (a > 0 && word.test(text[a - 1]!)) a--; while (b < text.length && word.test(text[b]!)) b++; from = $from.start() + a; to = $from.start() + b; }
      if (from === to) return false; const parts: { at: number; end: number; text: string; start: boolean }[] = [];
      state.doc.nodesBetween(from, to, (n, pos, parent) => { if (!n.isText) return; const a = Math.max(from, pos), b = Math.min(to, pos + n.nodeSize), $a = state.doc.resolve(a); parts.push({ at: a, end: b, text: n.text!.slice(a - pos, b - pos), start: !/[\p{L}\p{N}\p{M}'’]$/u.test(parent!.textBetween(0, $a.parentOffset, undefined, '\ufffc')) }); });
      const turn = nextCase(parts.map((p) => p.text).join(' '), locale), before = state.selection; for (const p of parts.reverse()) { const text = turn(p.text, p.start); if (text !== p.text) tr.replaceWith(p.at, p.end, state.schema.text(text, state.doc.nodeAt(p.at)!.marks)); }
      if (!tr.docChanged) return false; if (dispatch) { const end = tr.doc.content.size; tr.setSelection(TextSelection.between(tr.doc.resolve(Math.min(before.anchor, end)), tr.doc.resolve(Math.min(before.head, end)))); } return true;
    } };
  },
  addKeyboardShortcuts() {
    const { editor } = this, align = (v: string) => () => editor.commands.setTextAlign(v);
    return {
      'Mod-e': align('center'), 'Mod-j': align('justify'), 'Mod-m': () => editor.commands.changeIndent(36), 'Mod-Shift-m': () => editor.commands.changeIndent(-36),
      // Tracking changes has this key, as in Word; it must not centre the text as well.
      'Mod-Shift-e': () => true,
      'Mod->': () => resize(editor, 1), 'Mod-<': () => resize(editor, -1), 'Mod-Space': () => { let x = editor.chain(); for (const m of STYLE_MARKS) x = x.unsetMark(m); return x.run(); }, 'Shift-F3': () => editor.commands.changeCase(),
    };
  },
});
