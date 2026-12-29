import './look.css';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { addressFrom, ENVELOPES, LABELS, linesFor, onSheets, wrongSheet, type LabelSheet } from '@baobab/docs';
import { locale, t } from '../i18n.ts';
import { local } from '../local.ts';
import { Button, Dialog, Field, IconButton } from '../ui/kit.tsx';
import type { MergeList } from './Merge.tsx';

/** What is remembered on this device for the next time. The words are not: they belong to the list. */
interface Choice { what: 'labels' | 'envelopes'; sheet: string; own: LabelSheet; envelope: string; sender: string; size: number; middle: boolean; bold: boolean }
const FIRST: Choice = { what: 'labels', sheet: 'L7160', own: LABELS['L7160']!, envelope: 'DL', sender: '', size: 11, middle: false, bold: false }, KEY = 'labels';
const mm = (n: number) => (Math.round(n * 10) / 10).toLocaleString(locale), PX = 96 / 25.4;

/** Labels and envelopes for a list of people, or the same label many times. What is printed stands ready in the page while this is open, so that Ctrl+P prints it too. */
export function Labels({ list, font, onClose }: { list: MergeList | null; font: string; onClose: () => void }) {
  const [c, setC] = useState(FIRST), [words, setWords] = useState(list ? addressFrom(list.columns) : ''), [from, setFrom] = useState(1), [shown, setShown] = useState(0), [full, setFull] = useState<number[]>([]), area = useRef<HTMLTextAreaElement>(null), out = useRef<HTMLDivElement>(null), known = useRef(false);
  // The list may still be read when this opens: its address goes in as long as nobody wrote anything.
  useEffect(() => { if (list) setWords((was) => was || addressFrom(list.columns)); }, [list]);
  useEffect(() => { void (async () => { const kept = (await (await local()).get('meta', KEY)) as { value: Partial<Choice> } | undefined; known.current = true; if (kept?.value) setC({ ...FIRST, ...kept.value }); })(); }, []);
  const set = (part: Partial<Choice>) => { const next = { ...c, ...part }; setC(next); setShown(0); if (known.current) void local().then((d) => d.put('meta', { key: KEY, value: next })); };
  const labels = c.what === 'labels', sheet = c.sheet === 'own' ? c.own : LABELS[c.sheet] ?? LABELS['L7160']!, wrong = labels ? wrongSheet(sheet) : null, per = wrong ? 1 : sheet.cols * sheet.rows, [ew, eh] = ENVELOPES[c.envelope] ?? ENVELOPES.DL!, paper: [number, number] = labels ? sheet.page : [ew, eh], start = Math.min(Math.max(1, Math.round(from) || 1), per);
  const texts = useMemo(() => (list ? list.people.map((p) => linesFor(words, p)).filter((l) => l.some((x) => x.trim())) : words.trim() ? Array.from({ length: labels ? per - start + 1 : 1 }, () => linesFor(words, {})) : []), [list, words, labels, per, start]);
  const pages = useMemo(() => (wrong ? [] : labels ? onSheets(texts, per, start) : texts.map((x) => [x])), [texts, labels, per, start, wrong]), at = Math.min(shown, Math.max(0, pages.length - 1));
  // Only the page itself knows what fits.
  useLayoutEffect(() => { setFull([...out.current!.querySelectorAll<HTMLElement>('[data-n]')].filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => Number(e.dataset.n))); }, [pages, c, font]);
  const put = (column: string) => { const e = area.current!, a = e.selectionStart, b = e.selectionEnd, s = `{${column}}`; setWords(words.slice(0, a) + s + words.slice(b)); requestAnimationFrame(() => { e.focus(); e.setSelectionRange(a + s.length, a + s.length); }); };
  const lines = (l: string[]) => l.map((x, i) => <p key={i} style={c.bold && !i ? { fontWeight: 700 } : undefined}>{x || '\u00a0'}</p>), box = (l: number, top: number, w: number, h: number) => ({ left: `${l}mm`, top: `${top}mm`, width: `${w}mm`, height: `${h}mm` });
  const draw = (p: (string[] | null)[], n: number) => <section key={n} style={{ width: `${paper[0]}mm`, '--h': `${paper[1]}mm` } as CSSProperties}>
    {labels ? p.map((l, i) => { const x = i % sheet.cols, y = Math.floor(i / sheet.cols); return <div key={i} className={c.middle ? 'middle' : ''} data-n={l ? n * per + i - start + 2 : undefined} style={box(sheet.left + x * (sheet.w + sheet.gapX), sheet.top + y * (sheet.h + sheet.gapY), sheet.w, sheet.h)}>{l && lines(l)}</div>; })
      : <>{c.sender.trim() && <div className="sender" style={box(6, 5, ew * 0.42, eh * 0.35)}>{c.sender.split('\n').map((x, i) => <p key={i}>{x || '\u00a0'}</p>)}</div>}<div className="to" data-n={n + 1} style={box(ew * 0.46, eh * 0.45, ew * 0.5, eh * 0.5)}>{p[0] && lines(p[0])}</div></>}
  </section>;
  const own = (k: Exclude<keyof LabelSheet, 'page'>, label: string) => <Field label={label} type="number" min={0} step={k === 'cols' || k === 'rows' ? 1 : 0.1} defaultValue={Math.round(c.own[k] * 100) / 100} onChange={(e) => set({ own: { ...c.own, [k]: e.target.valueAsNumber } })} />;
  const scale = Math.min(Math.min(330, innerWidth - 76) / (paper[0] * PX), 380 / (paper[1] * PX)), look = { fontFamily: `"${font}", sans-serif`, fontSize: `${c.size}pt` };
  return (
    <Dialog wide title={t('Labels and envelopes')} onClose={onClose}>
      <div className="labels">
        <div className="labels-form">
          <div className="segments" role="group" aria-label={t('What to print')}>{(['labels', 'envelopes'] as const).map((w) => <button key={w} type="button" aria-pressed={c.what === w} onClick={() => set({ what: w })}>{w === 'labels' ? t('Labels') : t('Envelopes')}</button>)}</div>
          {labels ? <div className="field"><label htmlFor="label-sheet">{t('Sheet of labels')}</label><select id="label-sheet" value={c.sheet} onChange={(e) => set({ sheet: e.target.value })}>{Object.entries(LABELS).map(([k, s]) => <option key={k} value={k}>{t('{n} on a sheet, {w} × {h} mm ({name})', { n: s.cols * s.rows, w: mm(s.w), h: mm(s.h), name: k })}</option>)}<option value="own">{t('Sizes of my own')}</option></select></div>
            : <div className="field"><label htmlFor="label-envelope">{t('Envelope')}</label><select id="label-envelope" value={c.envelope} onChange={(e) => set({ envelope: e.target.value })}>{Object.entries(ENVELOPES).map(([k, [w, h]]) => <option key={k} value={k}>{`${k === '10' ? 'US 10' : k}, ${mm(w)} × ${mm(h)} mm`}</option>)}</select></div>}
          {labels && c.sheet === 'own' && <fieldset className="labels-own"><legend>{t('Millimetres, from the paper in the box or a ruler')}</legend>{own('cols', t('Across'))}{own('rows', t('Down'))}{own('w', t('Width'))}{own('h', t('Height'))}{own('left', t('Left margin'))}{own('top', t('Top margin'))}{own('gapX', t('Gap across'))}{own('gapY', t('Gap down'))}
            <div className="field"><label htmlFor="label-paper">{t('Paper')}</label><select id="label-paper" value={c.own.page[0] === 210 ? 'A4' : 'Letter'} onChange={(e) => set({ own: { ...c.own, page: e.target.value === 'A4' ? [210, 297] : [215.9, 279.4] } })}><option>A4</option><option>Letter</option></select></div></fieldset>}
          {wrong && <p className="error" role="alert">{wrong === 'number' ? t('Fill in every size with a number.') : wrong === 'wide' ? t('These labels are wider than the paper together.') : t('These labels are higher than the paper together.')}</p>}
          <div className="field"><label htmlFor="label-words">{labels ? t('On each label') : t('Address')}</label><textarea id="label-words" ref={area} rows={4} value={words} maxLength={2000} onChange={(e) => { setWords(e.target.value); setShown(0); }} /></div>
          {list ? <div className="chips" role="group" aria-label={t('Columns of the list')}>{list.columns.map((x) => <button type="button" key={x} onMouseDown={(e) => e.preventDefault()} onClick={() => put(x)}>{x}</button>)}</div> : <p className="hint">{labels ? t('The whole sheet gets the same words. For a list of people, choose the list in Mail merge first.') : t('For a list of people, choose the list in Mail merge first.')}</p>}
          {!labels && <div className="field"><label htmlFor="label-sender">{t('Sender, if it should be on the envelope')}</label><textarea id="label-sender" rows={3} maxLength={500} value={c.sender} onChange={(e) => set({ sender: e.target.value })} /></div>}
          <div className="labels-more"><Field label={t('Letter size')} type="number" min={5} max={72} value={c.size} onChange={(e) => set({ size: Math.min(72, Math.max(1, e.target.valueAsNumber || 1)) })} />{labels && <Field label={t('Begin at label')} type="number" min={1} max={per} value={from} onChange={(e) => { setFrom(e.target.valueAsNumber || 1); setShown(0); }} />}</div>
          <label className="check"><input type="checkbox" checked={c.bold} onChange={(e) => set({ bold: e.target.checked })} />{t('First line in bold')}</label>{labels && <label className="check"><input type="checkbox" checked={c.middle} onChange={(e) => set({ middle: e.target.checked })} />{t('In the middle of the label')}</label>}
        </div>
        <div className="labels-look">
          <div className="labels-frame" style={{ width: paper[0] * PX * scale, height: paper[1] * PX * scale }}>{pages[at] && <div className="labels-page" style={{ ...look, transform: `scale(${scale})` }}>{draw(pages[at]!, at)}</div>}</div>
          <div className="row"><IconButton label={t('Previous page')} disabled={!at} onClick={() => setShown(at - 1)}><ChevronLeft /></IconButton><span>{pages.length ? t('Page {n} of {all}', { n: at + 1, all: pages.length }) : t('Write something first.')}</span><IconButton label={t('Next page')} disabled={at >= pages.length - 1} onClick={() => setShown(at + 1)}><ChevronRight /></IconButton></div>
          {full.length > 0 && <p className="notice" role="status">{t('Too much text, so the end is cut off: {names}. Make the letters smaller.', { names: `${full.slice(0, 8).join(', ')}${full.length > 8 ? '…' : ''}` })}</p>}
        </div>
      </div>
      <p className="hint">{t('Print at “actual size” or 100 %, not “fit to page”. Try it on plain paper first and hold it against the labels.')}</p>
      <footer><Button onClick={onClose}>{t('Close')}</Button><Button look="primary" icon={<Printer />} disabled={!pages.length} onClick={() => window.print()}>{t('Print')}</Button></footer>
      {createPortal(<div className="labels-paper" ref={out} aria-hidden="true" style={look}><style>{`@page labels{size:${paper[0]}mm ${paper[1]}mm;margin:0;${['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'].map((x) => `@${x}{content:none}`).join('')}}@media print{html,body{margin:0!important}body>:not(.labels-paper),body>#root:not(.labels-paper){display:none!important}}`}</style>{pages.map(draw)}</div>, document.body)}
    </Dialog>
  );
}
