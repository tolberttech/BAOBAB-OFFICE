/** Writing in a shape on the sheet, where single words can look different. Fetched when it is first needed. */
import { EditorContent, useEditor } from '@tiptap/react';
import type { TextSelection } from '@tiptap/pm/state';
import { useEffect, useRef, type CSSProperties } from 'react';
import { partsOfText, partsOfWords, type PartLook, type Shape, type SheetView } from '@baobab/sheets';
import type { Color, Para } from '@baobab/slides';
import { t } from '../i18n.ts';
import { pageOfCell, partsOfCell, wordExtensions } from '../slides/words.ts';
import type { Desk } from './desk.ts';

/** The words by lines, each part with its whole look, so that a word in a bold shape can be plain. */
function lines(text: string, x: Shape): Para[] {
  const out: Para[] = [{ runs: [] }];
  for (const p of partsOfText(x, text) ?? [{ text, look: {} as PartLook }]) p.text.split('\n').forEach((words, n) => {
    if (n) out.push({ runs: [] }); if (!words) return; const { b = x.b, i = x.i, u, s, color, size, font } = p.look;
    out.at(-1)!.runs.push({ text: words, ...(b ? { b: 1 } : {}), ...(i ? { i: 1 } : {}), ...(u ? { u: 1 } : {}), ...(s ? { s: 1 } : {}), ...(color ? { color: color as Color } : {}), ...(size ? { size } : {}), ...(font ? { font } : {}) });
  }); return out;
}
export default function ShapeWords({ desk, s, x, onDone }: { desk: Desk; s: SheetView; x: Shape; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null), written = useRef<ReturnType<typeof partsOfCell> | null>(null), done = useRef(onDone), look = useRef(x); done.current = onDone; look.current = x;
  const editor = useEditor({
    extensions: wordExtensions(null, { undo: () => {}, redo: () => {}, done: () => done.current() }), content: pageOfCell(lines(x.cell ? `=${x.cell}` : x.text, x)), onUpdate: ({ editor: e }) => { written.current = partsOfCell(e.state.doc); },
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Words in the shape'), class: 'shape-words' }, handleKeyDown: (_, e) => { if (e.key === 'Tab' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); done.current(); return true; } return false; } },
  }, []);
  // Leaving in any way keeps what was written.
  const save = useRef(() => {}); save.current = () => {
    const parts = written.current, now = desk.book.shapesOf(s).find((y) => y.id === x.id); written.current = null; if (!parts || !now) return; const text = parts.map((p) => p.text).join('').slice(0, 5000), said = desk.book.sayingIn(s, text);
    desk.run(() => desk.book.updateShape(x.id, said.cell ? said : { ...said, ...partsOfWords(parts, now) }));
  };
  useEffect(() => () => save.current(), []);
  useEffect(() => {
    // On a slow start the first editor is thrown away before it was used, and another one follows.
    if (!editor || editor.isDestroyed) return; desk.shapeWords = editor; /* Letters can only wait at a cursor. */ if (editor.isEmpty) editor.commands.setTextSelection(1); else editor.commands.selectAll(); editor.view.focus();
    // An empty shape is written in the letters it has as a whole.
    const ready = () => { const { state, view } = editor, { b, i } = look.current; if (state.doc.textContent || state.storedMarks || !(state.selection as TextSelection).$cursor) return; const marks = [b && 'bold', i && 'italic'].flatMap((k) => (k ? [state.schema.marks[k]!.create()] : [])); if (marks.length) view.dispatch(state.tr.setStoredMarks(marks)); }, tell = () => desk.tell();
    ready(); editor.on('transaction', ready); editor.on('selectionUpdate', tell); editor.on('update', tell); tell();
    // The buttons that change the letters do not end the writing; a press or the focus anywhere else does.
    const out = (e: Event) => { const at = e.target as Element | null; if (at?.closest && !box.current?.contains(at) && !at.closest('.toolbar, .shape-looks')) done.current(); };
    document.addEventListener('pointerdown', out, true); document.addEventListener('focusin', out);
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('focusin', out); if (desk.shapeWords === editor) desk.shapeWords = null; };
  }, [editor, desk]);
  return <div ref={box} style={{ fontWeight: 400, fontStyle: 'normal', '--b0': 0 } as CSSProperties} onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onCopy={(e) => e.stopPropagation()} onCut={(e) => e.stopPropagation()} onPaste={(e) => e.stopPropagation()}><EditorContent editor={editor} /></div>;
}
