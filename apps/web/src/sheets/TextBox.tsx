/** Where a cell is typed: on the sheet itself or in the bar above it. Both show the same text. */
import './look.css';
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { FUNCTIONS, rangeName, writing } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { useAbout } from './about/index.ts';
import type { Desk } from './desk.ts';
import { Parts } from './Parts.tsx';

/** The ones most people want come first. */
const COMMON = ['SUM', 'AVERAGE', 'IF', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'ROUND', 'SUMIF', 'SUMIFS', 'COUNTIF', 'COUNTIFS', 'VLOOKUP', 'XLOOKUP', 'INDEX', 'MATCH', 'IFERROR', 'TODAY', 'DATE', 'AND', 'OR', 'CONCAT', 'TEXT', 'LEFT', 'RIGHT', 'MID', 'TRIM', 'PMT'].filter((n) => n in FUNCTIONS);
const NAMES = [...COMMON, ...Object.keys(FUNCTIONS).filter((n) => !COMMON.includes(n)).sort()];
/** The beginning of a function name before the caret, when there is one. */
const half = (text: string, caret: number): string | null => (text.startsWith('=') ? /(?:^=|[(,;+\-*/^&<>=\s])([A-Za-z][A-Za-z0-9.]*)$/.exec(text.slice(0, caret).replace(/"[^"]*"/g, ''))?.[1] ?? null : null);
/** The beginning of a column's name after the name of a table and [, and the table. */
const column = (desk: Desk, text: string, caret: number): { word: string; cols: string[] } | null => {
  const m = text.startsWith('=') ? /(?:^|[^\p{L}\p{N}_.\]])([\p{L}_][\p{L}\p{N}_.]*)?\[(?:@?\[?|\[[^\]]*\],\[|\[[^\]]*\]:\[)([^[\]@#]*)$/u.exec(text.slice(0, caret)) : null, y = desk.typing; if (!m || !y) return null;
  const x = desk.book.places.table!(m[1] ? { name: m[1] } : { at: { sheet: y.sheet, r: y.r, c: y.c } }); return x ? { word: m[2]!, cols: x.cols.map((c) => c.name) } : null;
};
/** The function the caret is inside, and which of its arguments. */
function within(text: string, caret: number): { name: string; arg: number } | null {
  if (!text.startsWith('=')) return null;
  const stack: { name: string; arg: number }[] = []; let quoted = false, word = '';
  for (const ch of text.slice(1, caret)) {
    if (ch === '"') quoted = !quoted;
    if (quoted) continue;
    if (/[A-Za-z0-9.]/.test(ch)) { word += ch; continue; }
    if (ch === '(') stack.push({ name: word.toUpperCase(), arg: 0 }); else if (ch === ')') stack.pop(); else if ((ch === ',' || ch === ';') && stack.length) stack.at(-1)!.arg++;
    word = '';
  }
  return stack.reverse().find((x) => x.name in FUNCTIONS) ?? null;
}

export function TextBox({ desk, where, style, shown }: { desk: Desk; where: 'cell' | 'bar'; style?: CSSProperties; /** What the bar shows when nothing is being typed. */ shown?: string }) {
  const { typing } = desk, ref = useRef<HTMLTextAreaElement>(null), [pick, setPick] = useState(0), [closed, setClosed] = useState(''), mine = typing?.where === where;
  useLayoutEffect(() => { const el = ref.current; if (!typing || !mine || !el) return; if (document.activeElement !== el) el.focus({ preventScroll: true }); el.setSelectionRange(typing.caret, typing.end ?? typing.caret); }, [desk.caret, mine]);
  // Names people gave come first. One that is a function of its own gets a bracket, like the others.
  const own = [...desk.book.namesOf(), ...desk.book.tables.map((x) => ({ name: x.name, f: `${x.sheet.name}!${rangeName(x.q)}` }))], plain = (n: string) => own.some((x) => x.name === n && !/^LAMBDA\(/i.test(x.f));
  const inTable = mine && typing ? column(desk, typing.text, typing.caret) : null, word = inTable ? inTable.word : mine && typing ? half(typing.text, typing.caret) : null, options = useMemo(() => (inTable ? inTable.cols.filter((n) => n.toLowerCase().startsWith(inTable.word.toLowerCase())).slice(0, 8) : word ? [...own.filter((n) => n.name.toUpperCase().startsWith(word.toUpperCase())).map((n) => n.name), ...NAMES.filter((n) => n.startsWith(word.toUpperCase()))].slice(0, 8) : []), [word, !!inTable, desk.book.version]), open = options.length > 0 && closed !== word && !typing?.pick, at = Math.min(pick, options.length - 1), inside = mine && typing && !open ? within(typing.text, typing.caret) : null;
  const take = (name: string) => { if (inTable) { const y = desk.typing!, from = y.caret - inTable.word.length, to = from + name.replace(/[[\]#'@]/g, "'$&").length + 1; desk.write(`${y.text.slice(0, from)}${name.replace(/[[\]#'@]/g, "'$&")}]${y.text.slice(y.caret).replace(/^\]/, '')}`, to); desk.caret++; desk.moveCaret(to); setPick(0); return; } const y = desk.typing!, from = y.caret - word!.length, after = plain(name) ? name : `${name}(`, next = `${y.text.slice(0, from)}${after}${plain(name) ? y.text.slice(y.caret) : y.text.slice(y.caret).replace(/^\(/, '')}`, to = from + after.length; desk.write(next, to); desk.caret++; desk.moveCaret(to); setPick(0); setClosed(plain(name) ? name : ''); };

  // Near the bottom of the screen the help opens upwards, where it can be seen.
  const about = useAbout(mine && !!typing?.text.startsWith('=')), [up, setUp] = useState(false);
  useLayoutEffect(() => { if (mine && where === 'cell') setUp(innerHeight - ref.current!.getBoundingClientRect().bottom < 330); }, [mine, where]);

  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    const y = desk.typing; if (!y) return;
    const ctrl = e.ctrlKey || e.metaKey, arrow = ({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPick((at + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length); return; }
      if (e.key === 'Tab' || (e.key === 'Enter' && options[at]!.toUpperCase() !== word!.toUpperCase())) { e.preventDefault(); take(options[at]!); return; }
      if (e.key === 'Escape') { e.preventDefault(); setClosed(word!); return; }
    }
    if (e.key === 'Enter' && (e.altKey || (where === 'bar' && e.shiftKey))) { e.preventDefault(); const el = e.currentTarget, from = el.selectionStart; desk.write(`${y.text.slice(0, from)}\n${y.text.slice(el.selectionEnd)}`, from + 1); desk.caret++; desk.moveCaret(from + 1); requestAnimationFrame(() => el.setSelectionRange(from + 1, from + 1)); return; }
    if (e.key === 'Enter') { e.preventDefault(); desk.finish(e.shiftKey ? -1 : 1, 0, { fill: ctrl }); return; }
    if (e.key === 'Tab') { e.preventDefault(); desk.finish(0, e.shiftKey ? -1 : 1); return; }
    if (e.key === 'Escape') { e.preventDefault(); desk.cancel(); return; }
    const mark = ctrl && !e.altKey && !e.shiftKey ? ({ b: 'b', i: 'i', u: 'u', 5: 's' } as Record<string, 'b' | 'i' | 'u' | 's'>)[e.key.toLowerCase()] : undefined;
    if (mark) { e.preventDefault(); const l = desk.letters; if (l) desk.format({ [mark]: l.look[mark] ? undefined : 1 }); return; }
    if (e.key === 'F4') { e.preventDefault(); desk.lock(); return; }
    if (e.key === 'F2') { e.preventDefault(); desk.settle(); return; }
    if (arrow && y.quick && !ctrl && !e.altKey) { e.preventDefault(); if (desk.canPoint) desk.pointBy(arrow[0], arrow[1], e.shiftKey); else desk.finish(arrow[0], arrow[1]); }
  };
  const parts = mine ? desk.typedParts : null, value = typing ? typing.text : shown ?? '', hint = mine ? typing?.error ?? null : null, id = `${where}-hint`;
  return (
    <div className={`cell-box ${where === 'bar' ? 'top-box' : where}${up ? ' up' : ''}`} style={style} data-own>
      <textarea ref={ref} value={value} readOnly={!desk.editable} rows={1} spellCheck={false} autoCapitalize="off" autoComplete="off" aria-label={where === 'bar' ? t('Formula or value') : t('Edit cell')} aria-invalid={!!hint} aria-describedby={hint || inside ? id : undefined}
        {...(open ? { role: 'combobox', 'aria-expanded': true, 'aria-controls': `${where}-functions`, 'aria-activedescendant': `${where}-f-${at}` } : {})}
        onFocus={(e) => { if (typing) { if (!mine) desk.write(typing.text, e.currentTarget.selectionStart, where); } else if (desk.editable && desk.s) { const c = e.currentTarget.selectionStart; desk.begin(undefined, where); if (desk.typing) desk.typing = { ...desk.typing, caret: c }; } }}
        onChange={(e) => { const el = e.currentTarget; setPick(0); setClosed(''); desk.write(el.value, el.selectionStart, where); }} onSelect={(e) => { if (typing && mine) desk.moveCaret(e.currentTarget.selectionStart, e.currentTarget.selectionEnd); }} onPointerDown={() => desk.settle()} onKeyDown={key} />
      {open && <ul id={`${where}-functions`} role="listbox" aria-label={inTable ? t('Columns') : t('Functions')} className="functions">{options.map((n, i) => <li key={n} id={`${where}-f-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => { e.preventDefault(); take(n); }}><b>{n}</b><small>{inTable ? '' : FUNCTIONS[n]?.hint ?? own.find((x) => x.name === n)?.f}</small>{i === at && about?.get(n) && !inTable && <span>{about.get(n)!.text}</span>}</li>)}</ul>}
      {!open && !hint && parts && <div className="hint-box typed-parts" aria-hidden="true"><Parts parts={parts} /></div>}
      {!open && (hint || inside) && <div id={id} className={hint ? 'hint-box error' : 'hint-box'} role={hint ? 'alert' : undefined}>{hint ?? <><Hint name={inside!.name} arg={inside!.arg} />{about?.get(inside!.name) && <small>{about.get(inside!.name)!.text}</small>}</>}</div>}
    </div>
  );
}
function Hint({ name, arg }: { name: string; arg: number }) {
  const parts = FUNCTIONS[name]!.hint.split(', ').filter(Boolean), at = Math.min(arg, parts.length - 1);
  return <>{name}({parts.map((p, i) => <span key={i}>{i > 0 && (writing().comma ? '; ' : ', ')}{i === at ? <b>{p}</b> : p}</span>)})</>;
}
