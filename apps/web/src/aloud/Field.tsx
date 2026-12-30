import { languageOf } from '@baobab/docs/proof';
import { useState, type RefObject } from 'react';
import { language } from '../i18n.ts';
import DictateBar, { type Desk } from './Dictate.tsx';

/** Dictation into a plain box, such as a message or the notes of a speaker. The box is told as if somebody had typed. */
function deskOf(ref: RefObject<HTMLTextAreaElement | null>): Desk {
  let last: { from: number; text: string } | null = null;
  const put = (el: HTMLTextAreaElement, text: string, from: number, to: number) => { const room = el.maxLength < 0 ? Infinity : el.maxLength - el.value.length + to - from; el.setRangeText(text.slice(0, Math.max(0, room)), from, to, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); if (el.selectionEnd === el.value.length) el.scrollTop = el.scrollHeight; };
  return {
    lang: () => languageOf(ref.current?.value ?? '') ?? language,
    before: () => { const el = ref.current; return el ? el.value.slice(el.value.lastIndexOf('\n', el.selectionStart - 1) + 1, el.selectionStart) : ''; },
    write: (p) => {
      const el = ref.current; if (!el || el.readOnly || el.disabled) return;
      if (p === 'scratch') { const x = last; last = null; if (x && el.value.slice(x.from, x.from + x.text.length) === x.text) put(el, '', x.from, x.from + x.text.length); return; }
      const text = typeof p === 'string' ? '\n' : p.text, from = el.selectionStart; put(el, text, from, el.selectionEnd); if (typeof p !== 'string') last = { from, text };
    },
  };
}
export default function DictateField({ of, onClose }: { of: RefObject<HTMLTextAreaElement | null>; onClose: () => void }) { const [desk] = useState(() => deskOf(of)); return <DictateBar desk={desk} onClose={onClose} />; }
