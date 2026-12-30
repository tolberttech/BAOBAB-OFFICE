/** Diagrams that are written as a list: choosing one, its list beside the slide, and changing lists into diagrams and back. */
import './look.css';
import { IndentDecrease, IndentIncrease, Network, Shapes } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DIAGRAMS, isEmptyText, partsOf, placed, shapePath, wordsOf, type DiagramForm, type DiagramItem, type Item, type ShapeItem, type Theme } from '@baobab/slides';
import { t } from '../i18n.ts';
import { Button, Popover } from '../ui/kit.tsx';
import type { SlideDesk } from './desk.ts';
import { Colors } from './Toolbar.tsx';
import { css } from './View.tsx';

export const FORMS: Record<DiagramForm, string> = { boxes: 'Boxes', steps: 'Step by step', chevrons: 'Arrows in a row', timeline: 'Timeline', stairs: 'Stairs', cycle: 'Circle', hub: 'Around a centre', tree: 'Tree', pyramid: 'Pyramid', funnel: 'Funnel', venn: 'Overlapping circles', matrix: 'Four fields' };
/** What a new diagram says until somebody writes in it. */
export function exampleOf(form: DiagramForm): string {
  const l = (...x: string[]) => x.map((y) => y.replace(/^\t*/, '') && `${/^\t*/.exec(y)![0]}${t(y.trim())}`).join('\n');
  return form === 'tree' ? l('Director', '\tSales', '\t\tShop', '\t\tMarket', '\tProduction', '\tAccounts') : form === 'hub' ? l('Our aim', 'People', 'Our money', 'Our time', 'Tools') : form === 'timeline' ? l('January', '\tPlan', 'April', '\tPlant', 'August', '\tHarvest', 'October', '\tSell') : form === 'matrix' ? l('Strengths', 'Weaknesses', 'Chances', 'Risks') : form === 'cycle' ? l('Plan', 'Do', 'Check', 'Improve') : form === 'venn' ? l('What we like', 'What we can do', 'What people need') : l('First', 'Second', 'Third', 'Fourth');
}
/** A new diagram. It takes the place of an empty text of the layout, as in PowerPoint. */
export function addDiagram(desk: SlideDesk, form: DiagramForm) {
  const s = desk.s; if (!s) return; const { size } = desk.show, free = desk.master ? undefined : s.items.find((i): i is ShapeItem => i.kind === 'shape' && (i.role === 'body' || i.role === 'body2') && isEmptyText(i.text)), at = free ? { x: free.x, y: free.y, w: free.w, h: free.h } : desk.place(Math.min(960, size.w - 160), Math.min(440, size.h - 200));
  desk.done(); desk.deck.run(() => { if (free) desk.deck.removeItems(s.id, [free.id]); desk.add([{ kind: 'diagram', form, words: exampleOf(form), ...at } as Omit<DiagramItem, 'id'>]); });
}
const MINI: Record<DiagramForm, string> = { boxes: 'a\nb\nc\nd', steps: 'a\nb\nc', chevrons: 'a\nb\nc', timeline: 'a\nb\nc\nd', stairs: 'a\nb\nc\nd', cycle: 'a\nb\nc\nd', hub: 'a\nb\nc\nd\ne', tree: 'a\n\tb\n\tc\n\td', pyramid: 'a\nb\nc', funnel: 'a\nb\nc', venn: 'a\nb\nc', matrix: 'a\nb\nc\nd' };
/** A small picture of a form, drawn by the diagram itself. */
const Mini = ({ form }: { form: DiagramForm }) => <svg viewBox="-4 -4 248 148" width="80" height="48" aria-hidden="true">{partsOf({ id: form, form, words: MINI[form], w: 240, h: 140 }).map((p) => (p.kind === 'line' ? <line key={p.id} x1={p.x + (p.flipH ? p.w : 0)} y1={p.y + (p.flipV ? p.h : 0)} x2={p.x + (p.flipH ? 0 : p.w)} y2={p.y + (p.flipV ? 0 : p.h)} stroke="currentColor" strokeWidth="3" /> : p.fill ? <path key={p.id} d={shapePath(p)} transform={`translate(${p.x} ${p.y})`} fill="currentColor" fillOpacity={p.clear ? 0.45 : 0.85} /> : null))}</svg>;
export function DiagramPick({ onPick, now }: { onPick: (f: DiagramForm) => void; now?: DiagramForm; theme?: Theme }) { return <div className="diagrams">{DIAGRAMS.map((f) => <button type="button" key={f} aria-pressed={now === undefined ? undefined : f === now} onClick={() => onPick(f)}><Mini form={f} /><span>{t(FORMS[f])}</span></button>)}</div>; }

/** The list a diagram is made of. */
export function PointList({ text, write, save }: { text: string; write: (words: string) => void; save: (words: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  /** Sets the lines the caret is in under the line before them, or takes them one step back. */
  const shift = (by: 1 | -1) => { const el = ref.current; if (!el) return; const a = text.lastIndexOf('\n', el.selectionStart - 1) + 1, z = text.indexOf('\n', Math.max(a, el.selectionEnd)), b = z < 0 ? text.length : z, part = text.slice(a, b).split('\n').map((l) => (by > 0 ? `\t${l}` : l.replace(/^(?:\t| {1,2})/, ''))).join('\n'); const next = text.slice(0, a) + part + text.slice(b); write(next); save(next); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(part.includes('\n') ? a : a + part.length, a + part.length); }); };
  return <section className="diagram-edit"><label className="field">{t('Points, one on each line')}<textarea ref={ref} rows={8} maxLength={10_000} value={text} onChange={(e) => write(e.target.value)} onBlur={() => save(text)} /></label>
    <div className="buttons"><Button icon={<IndentIncrease />} onClick={() => shift(1)}>{t('Under the line before')}</Button><Button icon={<IndentDecrease />} onClick={() => shift(-1)}>{t('One step back')}</Button></div><p className="hint">{t('Two spaces at the beginning also put a line under the one before it.')}</p></section>;
}
export function DiagramEdit({ desk, i, set }: { desk: SlideDesk; i: DiagramItem; set: (part: object) => void }) {
  const [text, setText] = useState(i.words), wait = useRef(0), kept = useRef(i.words), latest = useRef(text); latest.current = text; useEffect(() => { if (i.words !== kept.current) { kept.current = i.words; setText(i.words); } }, [i.words]);
  const save = (words: string) => { clearTimeout(wait.current); if (words !== kept.current) { kept.current = words; set({ words }); } }, write = (words: string) => { setText(words); clearTimeout(wait.current); wait.current = window.setTimeout(() => save(words), 400); };
  // What was typed last is kept, also when the panel closes right away.
  const last = useRef(save); last.current = save; useEffect(() => () => last.current(latest.current), []);
  const free = () => { const s = desk.s; if (!s) return; desk.deck.run(() => { const ids = desk.deck.addItems(s.id, placed(i).map(({ id: _, ...p }) => ({ ...p, group: 'made' }) as Omit<Item, 'id'>)); desk.deck.removeItems(s.id, [i.id]); desk.select(ids); }); };
  return <><PointList text={text} write={write} save={save} />
    <section><h3>{t('How it is drawn')}</h3><DiagramPick now={i.form} onPick={(form) => set({ form })} /></section>
    <section><h3>{t('Colours')}</h3><div className="buttons"><Popover label={t('Colour')} disabled={!!i.mixed} button={<><span className="dot" style={{ background: css(i.tint ?? 'a1') }} />{t('Colour')}</>}>{(close) => <Colors theme={desk.show.theme} onPick={(c) => { set({ tint: c ?? undefined }); close(); }} />}</Popover></div>
      <label className="check"><input type="checkbox" checked={!!i.mixed} onChange={(e) => set({ mixed: e.target.checked ? 1 : undefined })} />{t('Each point in another colour')}</label><label className="check"><input type="checkbox" checked={!!i.soft} onChange={(e) => set({ soft: e.target.checked ? 1 : undefined })} />{t('Light boxes with a coloured edge')}</label>
      <Button icon={<Shapes />} onClick={free}>{t('Turn into single shapes')}</Button><p className="hint">{t('Then each shape can be moved by itself, but it no longer follows a list.')}</p></section></>;
}
/** Offers to draw a list on the slide as a diagram, in the same place. */
export function FromList({ desk, i }: { desk: SlideDesk; i: ShapeItem }) {
  const words = wordsOf(i.text), s = desk.s; if (!s || desk.master || i.fixed || words.split('\n').length < 2) return null;
  return <section><Popover label={t('Make a diagram of this list')} button={<><Network />{t('Make a diagram of this list')}</>}>{(close) => <DiagramPick onPick={(form) => { close(); desk.done(); desk.deck.run(() => { const ids = desk.deck.addItems(s.id, [{ kind: 'diagram', form, words, x: i.x, y: i.y, w: i.w, h: Math.max(i.h, 160) } as Omit<DiagramItem, 'id'>]); desk.deck.removeItems(s.id, [i.id]); desk.select(ids); }); }} />}</Popover></section>;
}
