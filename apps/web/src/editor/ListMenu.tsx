/** The menu for the signs of lists and the numbers of headings. */
import { useState } from 'react';
import type { Editor } from '@tiptap/core';
import { BULLETS, type HeadingNumbers } from '@baobab/docs';
import { t } from '../i18n.ts';
import { Button } from '../ui/kit.tsx';
import { goesOnAt, listAt, numberStyle } from './numbers.ts';

const SIGNS: [string | null, string][] = [[null, 'Dots'], ...BULLETS.map((b, i): [string, string] => [b, ['Dashes', 'Arrows', 'Ticks', 'Squares', 'Circles'][i]!])];
const FORMS: [string, string, Record<string, unknown>][] = [['1.', '2.', { type: null, close: null, chain: null }], ['1)', '2)', { type: null, close: ')', chain: null }], ['a)', 'b)', { type: 'a', close: ')', chain: null }], ['(a)', '(b)', { type: 'a', close: '()', chain: null }], ['A.', 'B.', { type: 'A', close: null, chain: null }], ['i.', 'ii.', { type: 'i', close: null, chain: null }], ['I.', 'II.', { type: 'I', close: null, chain: null }], ['1.', '1.1.', { type: null, close: null, chain: true }]];
export const HEADS: [HeadingNumbers, string][] = [['none', 'No numbers'], ['decimal', '1   1.1   1.1.1'], ['letters', 'A   A.1   A.1.1'], ['roman', 'I.   A.   1.']];

export function ListMenu({ editor, onHeadings, onClose }: { onClose: () => void; editor: Editor; onHeadings?: ((v: HeadingNumbers) => void) | undefined }) {
  const [, again] = useState(0), at = listAt(editor.state)?.node, on = at?.type.name, a = at?.attrs ?? {}, put = (type: 'bulletList' | 'orderedList', attrs: Record<string, unknown>) => { editor.chain().setList(type, attrs).run(); again((n) => n + 1); }, pick = (type: 'bulletList' | 'orderedList', attrs: Record<string, unknown>) => { editor.chain().focus().setList(type, attrs).run(); onClose(); }, next = goesOnAt(editor.state), style = numberStyle(editor), heading = editor.isActive('heading');
  return <div className="list-menu"><b>{t('Signs')}</b><div role="group" aria-label={t('Signs')}>{SIGNS.map(([s, name]) => <button type="button" key={name} title={t(name)} aria-label={t(name)} aria-pressed={on === 'bulletList' && (a.sign ?? null) === s} onClick={() => pick('bulletList', { sign: s })}>{s ?? '•'}</button>)}</div>
    <b>{t('Numbers and letters')}</b><div role="group" aria-label={t('Numbers and letters')}>{FORMS.map(([one, two, f]) => <button type="button" key={one + two} aria-pressed={on === 'orderedList' && Object.entries(f).every(([k, v]) => (a[k] ?? null) === v)} onClick={() => pick('orderedList', f)}><span>{one}</span> <span>{two}</span></button>)}</div>
    {on === 'orderedList' && <div className="list-start"><label>{t('Start at')} <input type="number" min={1} max={9999} value={Number(a.start) || 1} onChange={(e) => { const n = Math.round(e.target.valueAsNumber); if (n >= 1 && n <= 9999) put('orderedList', { start: n }); }} /></label>{next !== null && next !== a.start && <Button onClick={() => pick('orderedList', { start: next })}>{t('Go on from the list before ({n})', { n: next })}</Button>}</div>}
    {onHeadings && <><b>{t('Number the headings')}</b><div className="list-heads" role="group" aria-label={t('Number the headings')}>{HEADS.map(([v, l]) => <button type="button" key={v} aria-pressed={style === v} onClick={() => { onHeadings(v); setTimeout(() => again((n) => n + 1), 60); }}>{v === 'none' ? t(l) : l}</button>)}</div>
      {heading && style !== 'none' && <label className="check"><input type="checkbox" checked={!!editor.getAttributes('heading').plain} onChange={(e) => { editor.chain().updateAttributes('heading', { plain: e.target.checked || null }).run(); again((n) => n + 1); }} />{t('This heading has no number')}</label>}</>}</div>;
}
