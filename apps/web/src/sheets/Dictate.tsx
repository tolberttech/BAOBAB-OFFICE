import { useState } from 'react';
import DictateBar, { type Desk as Spoken } from '../aloud/Dictate.tsx';
import { language, t } from '../i18n.ts';
import { toast } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';

/** Writes what is said into the chosen cell. “Next cell” goes to the right, “new line” to the row below, where the first cell was. A formula is never written over. */
function deskOf(desk: Desk): Spoken {
  let last: string | null = null; const text = () => { const y = desk.typing, s = desk.s; return y ? y.text.slice(0, y.caret) : s ? desk.book.inputSaid(s, desk.sel.r, desk.sel.c) : ''; };
  return {
    brief: true, cells: true, lang: () => language, before: () => { const s = text(); return s.slice(s.lastIndexOf('\n') + 1); },
    write: (p) => {
      if (!desk.editable || !desk.s) return false; if (p === 'line' || p === 'next') { last = null; if (!desk.typing) { desk.advance(p === 'line' ? 1 : 0, p === 'next' ? 1 : 0); return; } return desk.finish(p === 'line' ? 1 : 0, p === 'next' ? 1 : 0); }
      if (p === 'scratch') { const y = desk.typing, x = last; last = null; if (y && x && y.text.slice(0, y.caret).endsWith(x)) desk.spoken('', x.length); return; }
      if (text().startsWith('=')) { toast(t('There is a formula in this cell. Choose another one, or empty it first.'), { error: true }); return false; }
      // What was refused is said again, not added to.
      if (desk.typing?.error) desk.write(''); if (!desk.typing) { desk.begin(); if (!desk.typing) return false; }
      // Some browsers end every sentence with a point. A number with one would be a text.
      const s = p === 'paragraph' ? '\n' : !text() && /^-?\d[\d.,\s\u00a0\u202f]*\.$/.test(p.text) ? p.text.slice(0, -1) : p.text; desk.spoken(s); last = s;
    },
  };
}
export default function Dictate({ desk, onClose }: { desk: Desk; onClose: () => void }) { const [to] = useState(() => deskOf(desk)); return <DictateBar desk={to} onClose={onClose} />; }
