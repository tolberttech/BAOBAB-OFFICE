import type { Editor } from '@tiptap/core';
import { languageOf } from '@baobab/docs/proof';
import { isEmptyText, type Item, type ShapeItem } from '@baobab/slides';
import { useEffect, useState } from 'react';
import DictateBar, { type Desk } from '../aloud/Dictate.tsx';
import { language } from '../i18n.ts';
import type { SlideDesk } from './desk.ts';

const wordsOf = (i: ShapeItem) => i.text.map((p) => p.runs.map((r) => r.text).join('')).join('\n'), lastLine = (s: string) => s.slice(s.lastIndexOf('\n') + 1);

/** Writes what is said where somebody writes on the slide. With nothing open it goes to the end of the chosen text, else into the first empty place, else into a new text box. */
function deskOf(desk: SlideDesk): Desk & { settle(): void } {
  let last: { e: Editor; from: number; text: string } | null = null, waiting: string[] = [];
  const put = (e: Editor, text: string) => { if (text === '\n') { e.commands.splitBlock(); return; } const { from } = e.state.selection; e.view.dispatch(e.state.tr.insertText(text)); last = { e, from, text }; };
  const target = (): Item | null => { const one = desk.items.length === 1 ? desk.items[0]! : null; if (one && (one.kind === 'shape' || one.kind === 'table')) return one; return desk.s?.items.find((i) => i.kind === 'shape' && !!i.role && !i.auto && !i.fixed && isEmptyText(i.text)) ?? null; };
  return {
    brief: true,
    lang: () => languageOf((desk.s?.items ?? []).flatMap((i) => (i.kind === 'shape' ? [wordsOf(i)] : [])).join(' ')) ?? language,
    before: () => {
      const e = desk.writing; if (e) { const { $from } = e.state.selection; return $from.parent.textBetween(0, $from.parentOffset, ' ', ' '); }
      const i = target(); return lastLine((i?.kind === 'shape' ? wordsOf(i) : i?.kind === 'table' ? i.rows[desk.cell?.r ?? 0]?.cells[desk.cell?.c ?? 0] ?? '' : '') + desk.early + waiting.join(''));
    },
    write: (p) => {
      if (!desk.editable || !desk.s || desk.master) return false; const e = desk.writing;
      if (p === 'scratch') { const x = last; last = null; if (x && x.e === e && e.state.doc.content.size >= x.from + x.text.length && e.state.doc.textBetween(x.from, x.from + x.text.length) === x.text) e.view.dispatch(e.state.tr.delete(x.from, x.from + x.text.length)); return; }
      const text = typeof p === 'string' ? '\n' : p.text; if (e) { put(e, text); return; }
      // The editor of what is opened now comes a moment later. The words wait for it.
      if (!desk.editing && !desk.cell) { const i = target(); if (i) desk.edit(i.id); else desk.addText(); }
      if (desk.editing) desk.early += text; else if (desk.cell && !desk.cellTo) waiting.push(text); else return false;
    },
    /** A cell that is opened chooses all its words. What is said goes behind them. */
    settle: () => { if (!waiting.length) return; if (!desk.cell) { waiting = []; return; } const e = desk.writing; if (!e) return; const list = waiting; waiting = []; e.commands.setTextSelection(e.state.doc.content.size - 1); for (const x of list) put(e, x); },
  };
}
export default function Dictate({ desk, onClose }: { desk: SlideDesk; onClose: () => void }) { const [to] = useState(() => deskOf(desk)); useEffect(() => desk.subscribe(() => queueMicrotask(to.settle)), [desk, to]); return <DictateBar desk={to} onClose={onClose} />; }
