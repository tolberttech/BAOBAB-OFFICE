import './look.css';
import type { Editor } from '@tiptap/core';
import { numberStyle } from './numbers.ts';
import { EditorContent, useEditor } from '@tiptap/react';
import { Check, ImagePlus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { type ChangeEvent, type ReactNode, useMemo, useRef, useState } from 'react';
import { compare, PAGE_BORDERS, LOGO, logoPlace, placeLogo, type LogoPlace, type EdgeField as Field, outline, zonesOf, zonesText, type Comment, type DocumentContent, type Meta, type Node } from '@baobab/docs';
import type { User } from '../api.ts';
import { assetUrl } from '../assets.ts';
import { t, when } from '../i18n.ts';
import type { DocSession } from '../session.ts';
import { Avatar, Button, IconButton, MenuItem, Popover } from '../ui/kit.tsx';
import { useDocument } from '../Writer.tsx';
import { documentExtensions } from './extensions.ts';
import { FONTS } from '../fonts.ts';

/** The first place in the text that carries a comment. */
function placeOf(editor: Editor, id: string): { from: number; text: string } | null {
  let from = -1, text = '';
  editor.state.doc.descendants((n, pos) => { if (n.marks.some((m) => m.type.name === 'comment' && m.attrs.id === id)) { if (from < 0) from = pos; text += n.text ?? ''; } });
  return from < 0 ? null : { from, text };
}
function removeMark(editor: Editor, id: string) {
  const tr = editor.state.tr;
  editor.state.doc.descendants((n, pos) => { const m = n.marks.find((x) => x.type.name === 'comment' && x.attrs.id === id); if (m) tr.removeMark(pos, pos + n.nodeSize, m); });
  editor.view.dispatch(tr);
}

export function Comments({ session, editor, user, comments, editable, draft, onDraft, page }: { /** In a notebook: the page these belong to. */ page?: string; session: DocSession; editor: Editor; user: User; comments: Comment[]; editable: boolean; draft: string | null; onDraft: (id: string | null) => void }) {
  const [done, setDone] = useState(false), map = session.doc.getMap<Comment>('comments');
  const put = (id: string, text: string, parent?: string) => { map.set(id, { id, author: user.name, authorId: user.id, text: text.trim().slice(0, 5000), at: new Date().toISOString(), ...(parent ? { parent } : {}), ...(page ? { page } : {}) }); };
  const remove = (c: Comment) => { session.doc.transact(() => { for (const x of comments) if (x.id === c.id || x.parent === c.id) map.delete(x.id); }); if (!c.parent) removeMark(editor, c.id); };
  const show = (id: string) => { const p = placeOf(editor, id); if (p) { editor.commands.setTextSelection(p.from + 1); (editor.view.domAtPos(p.from + 1).node.parentElement)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  const threads = comments.filter((c) => !c.parent && (done || !c.resolved)), resolved = comments.filter((c) => !c.parent && c.resolved).length;
  return (
    <div className="comments">
      {draft && <form className="comment draft" onSubmit={(e) => { e.preventDefault(); const text = String(new FormData(e.currentTarget).get('text')); if (text.trim()) { put(draft, text); onDraft(null); } }}><blockquote>{placeOf(editor, draft)?.text.slice(0, 120)}</blockquote><textarea name="text" aria-label={t('Your comment')} placeholder={t('Write a comment')} autoFocus rows={3} required maxLength={5000} /><footer><Button onClick={() => { removeMark(editor, draft); onDraft(null); }}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Comment')}</Button></footer></form>}
      {!threads.length && !draft && <p className="hint">{editable ? t('Select some words, then press the comment button.') : t('There are no comments.')}</p>}
      {threads.map((c) => (
        <article key={c.id} className={c.resolved ? 'comment resolved' : 'comment'}>
          <button type="button" className="quoted" onClick={() => show(c.id)}>{placeOf(editor, c.id)?.text.slice(0, 120) || t('The words this was about were deleted.')}</button>
          {[c, ...comments.filter((r) => r.parent === c.id)].map((x) => <div key={x.id} className="said"><Avatar name={x.author} /><div><b>{x.author}</b> <small>{when(x.at)}</small><p>{x.text}</p></div>{editable && (x.authorId === user.id || session.state.role === 'owner') && <IconButton label={t('Delete comment')} onClick={() => remove(x)}><Trash2 /></IconButton>}</div>)}
          {editable && <form onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, text = String(new FormData(f).get('text')); if (text.trim()) { put(crypto.randomUUID(), text, c.id); f.reset(); } }}><input name="text" aria-label={t('Reply')} placeholder={t('Reply')} maxLength={5000} /><IconButton label={c.resolved ? t('Open again') : t('Mark as done')} onClick={() => map.set(c.id, { ...c, resolved: !c.resolved })}>{c.resolved ? <RotateCcw /> : <Check />}</IconButton></form>}
        </article>
      ))}
      {resolved > 0 && <Button look="quiet" onClick={() => setDone(!done)}>{done ? t('Hide finished comments') : t('Show {n} finished', { n: resolved })}</Button>}
    </div>
  );
}

export function Outline({ editor }: { editor: Editor }) {
  const items = useDocument(editor, (d) => outline(d, numberStyle(editor)));
  const show = (n: number) => { const all = [...editor.view.dom.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter((h) => h.textContent?.trim()); all[n]?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  return items.length ? <ul className="outline">{items.map((h, i) => <li key={i}><button type="button" style={{ paddingInlineStart: `${h.level * 12}px` }} onClick={() => show(i)}>{h.number ? `${h.number}  ${h.text}` : h.text}</button></li>)}</ul> : <p className="hint">{t('Use heading styles and the parts of your document will be listed here.')}</p>;
}

const EDGE_NAMES: [Field, string][] = [['page', 'Page number'], ['pages', 'Number of all pages'], ['title', 'Title of the document'], ['date', 'Today’s date'], ['logo', 'The picture']];
const PLACES = ['Top left', 'Top centre', 'Top right', 'Bottom left', 'Bottom centre', 'Bottom right'];
/** A logo or another picture for headers and footers: where it stands, on which pages, and how high it is. */
function LogoSetup({ meta, src, onChoose, onChange }: { meta: Meta; src: string | null; onChoose: () => void; onChange: (m: Partial<Meta>) => void }) {
  const at = logoPlace(meta), move = (part: Partial<LogoPlace>) => onChange(placeLogo(meta, { foot: false, at: 0, first: false, ...at, ...part })), high = (n: number) => { const key = at?.foot ? 'marginBottom' : 'marginTop'; onChange({ logoHeight: n, ...(at && meta[key] < n + 8 ? { [key]: Math.min(80, n + 8) } : {}) }); };
  if (!meta.logo) return <div className="logo-setup"><Button icon={<ImagePlus />} onClick={onChoose}>{t('Logo or picture…')}</Button><p className="hint">{t('It stands in the header or footer of every page, or only on the first, as on a letterhead.')}</p></div>;
  return <div className="logo-setup"><div className="logo-now">{src ? <img src={src} alt={t('The picture')} /> : <span className="hint">{t('This is not on this device yet.')}</span>}<Button onClick={onChoose}>{t('Another picture…')}</Button><IconButton label={t('Remove the picture')} onClick={() => onChange({ ...placeLogo(meta, null), logo: null })}><Trash2 /></IconButton></div>
    <label className="field">{t('Place of the picture')}<select value={at ? at.at + (at.foot ? 3 : 0) : ''} onChange={(e) => { const n = Number(e.target.value); move({ foot: n > 2, at: (n % 3) as LogoPlace['at'] }); }}>{!at && <option value="">{t('Nowhere')}</option>}{PLACES.map((p, i) => <option key={p} value={i}>{t(p)}</option>)}</select></label>
    <label className="field">{t('Pages with the picture')}<select disabled={!at} value={at?.first ? 'first' : 'all'} onChange={(e) => move({ first: e.target.value === 'first' })}><option value="all">{t('All pages')}</option><option value="first">{t('Only the first page')}</option></select></label>
    <label className="field">{t('Height (mm)')}<input type="number" min={3} max={72} step={1} value={meta.logoHeight} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 3 && n <= 72) high(n); }} /></label></div>;
}
/** A header or footer: words on the left, in the centre and on the right, and what changes by itself. */
function EdgeField({ name, label, value, logo, onChange }: { logo: boolean; name: string; label: string; value: string; onChange: (v: string) => void }) {
  const zones = zonesOf(value), boxes = useRef<(HTMLInputElement | null)[]>([]), last = useRef(0), set = (i: number, s: string) => onChange(zonesText(zones.with(i, s.replaceAll('\t', ' '))).slice(0, 500));
  const box = (i: number) => ({ ref: (e: HTMLInputElement | null) => { boxes.current[i] = e; }, value: zones[i]!, maxLength: 300, onFocus: () => { last.current = i; }, onChange: (e: ChangeEvent<HTMLInputElement>) => set(i, e.target.value) });
  const put = (f: Field) => { const b = boxes.current[last.current]!; b.setRangeText(`{${f}}`, b.selectionStart ?? b.value.length, b.selectionEnd ?? b.value.length, 'end'); set(last.current, b.value); setTimeout(() => b.focus()); };
  return <div className="edge-field"><label className="field">{label}<input name={name} {...box(0)} placeholder={t('Left')} /></label><Popover menu align="right" label={t('Put in: {name}', { name: label })} button={<Plus />}>{() => EDGE_NAMES.filter(([f]) => f !== 'logo' || (logo && !value.includes(LOGO))).map(([f, n]) => <MenuItem key={f} hint={`{${f}}`} onClick={() => put(f)}>{t(n)}</MenuItem>)}</Popover>
    <input {...box(1)} aria-label={t('{name}, in the centre', { name: label })} placeholder={t('Centre')} /><input {...box(2)} aria-label={t('{name}, on the right', { name: label })} placeholder={t('Right')} /></div>;
}
const BORDER_NAMES: Record<Meta['pageBorder'], string> = { none: 'None', single: 'Thin line', thick: 'Thick line', double: 'Double line', dashed: 'Dashes', dotted: 'Dots' };
export function PageSetup({ meta, editable, onChange, children, logo, onLogo, under, onUnder }: { logo: string | null; onLogo: () => void; /** The picture behind the text. */ under: string | null; onUnder: () => void; children?: ReactNode; meta: Meta; editable: boolean; onChange: (m: Partial<Meta>) => void }) {
  const margin = (key: 'marginTop' | 'marginRight' | 'marginBottom' | 'marginLeft', label: string) => <label className="field">{label}<input type="number" min={0} max={80} step={0.1} value={meta[key]} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 0 && n <= 80) onChange({ [key]: n }); }} /></label>;
  /** Only decides how it begins, so that it does not close while a word is cleared away. */
  const [behind] = useState(!!meta.watermark || !!meta.watermarkPicture || meta.pageBorder !== 'none');
  const own = (key: 'header' | 'footer' | 'firstHeader' | 'firstFooter' | 'evenHeader' | 'evenFooter', label: string) => <EdgeField name={key} label={label} value={meta[key]} logo={!!meta.logo} onChange={(v) => onChange({ [key]: v })} />;
  return (
    <fieldset className="page-setup" disabled={!editable}>
      {children}
      <label className="field">{t('Paper')}<select value={meta.pageSize} onChange={(e) => onChange({ pageSize: e.target.value as Meta['pageSize'] })}><option value="A4">A4</option><option value="Letter">Letter</option></select></label>
      <label className="field">{t('Direction')}<select value={meta.landscape ? 'l' : 'p'} onChange={(e) => onChange({ landscape: e.target.value === 'l' })}><option value="p">{t('Upright')}</option><option value="l">{t('Sideways')}</option></select></label>
      <div className="four"><span>{t('Margins (mm)')}</span>{margin('marginTop', t('Top'))}{margin('marginBottom', t('Bottom'))}{margin('marginLeft', t('Left'))}{margin('marginRight', t('Right'))}</div>
      <label className="field">{t('Columns')}<select value={meta.columns} onChange={(e) => onChange({ columns: Number(e.target.value) })}><option value={1}>{t('One')}</option><option value={2}>{t('Two')}</option><option value={3}>{t('Three')}</option></select></label>
      {own('header', t('Header'))}{own('footer', t('Footer'))}<LogoSetup meta={meta} src={logo} onChoose={onLogo} onChange={onChange} />
      <label className="field">{t('Page numbers')}<select value={meta.pageNumbers} onChange={(e) => onChange({ pageNumbers: e.target.value as Meta['pageNumbers'] })}><option value="none">{t('None')}</option><option value="left">{t('Bottom left')}</option><option value="center">{t('Bottom centre')}</option><option value="right">{t('Bottom right')}</option></select></label>
      {meta.pageNumbers !== 'none' && <><label className="check"><input type="checkbox" checked={meta.pageTotal} onChange={(e) => onChange({ pageTotal: e.target.checked })} />{t('With the number of all pages')}</label><label className="field">{t('The first number is')}<input type="number" min={0} max={9999} placeholder={t('as counted')} value={meta.pageFrom ?? ''} onChange={(e) => { const n = e.target.valueAsNumber; onChange({ pageFrom: Number.isNaN(n) ? null : Math.min(9999, Math.max(0, Math.round(n))) }); }} /></label></>}
      <label className="check"><input type="checkbox" checked={meta.firstOwn} onChange={(e) => onChange({ firstOwn: e.target.checked })} />{t('The first page is different')}</label>
      {meta.firstOwn && <div className="own-page">{own('firstHeader', t('First page: at the top'))}{own('firstFooter', t('First page: at the bottom'))}{meta.pageNumbers !== 'none' && <label className="check"><input type="checkbox" checked={meta.firstNumber} onChange={(e) => onChange({ firstNumber: e.target.checked })} />{t('It shows its number')}</label>}</div>}
      <label className="check"><input type="checkbox" checked={meta.evenOwn} onChange={(e) => onChange({ evenOwn: e.target.checked })} />{t('Left and right pages are different')}</label>
      {meta.evenOwn && <div className="own-page">{own('evenHeader', t('Left pages: at the top'))}{own('evenFooter', t('Left pages: at the bottom'))}<p className="hint">{t('For printing on both sides, like a book. Pages 2, 4, 6 … are left pages.')}</p></div>}
      <details className="edge-look"><summary>{t('Look of headers and footers')}</summary><div>
        <label className="check"><input type="checkbox" checked={meta.edgeBold} onChange={(e) => onChange({ edgeBold: e.target.checked })} />{t('Bold')}</label><label className="check"><input type="checkbox" checked={meta.edgeItalic} onChange={(e) => onChange({ edgeItalic: e.target.checked })} />{t('Italic')}</label><label className="check"><input type="checkbox" checked={meta.edgeLine} onChange={(e) => onChange({ edgeLine: e.target.checked })} />{t('A line between them and the text')}</label>
        <div className="pair"><label className="field">{t('Size')}<input type="number" min={6} max={36} step={0.5} value={meta.edgeSize} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 6 && n <= 36) onChange({ edgeSize: n }); }} /></label><label className="field">{t('Colour')}<input type="color" value={meta.edgeColor} onChange={(e) => onChange({ edgeColor: e.target.value })} /></label></div></div></details>
      <div className="pair"><label className="field">{t('Numbers beside the lines')}<select value={meta.lineNumbers} onChange={(e) => onChange({ lineNumbers: e.target.value as Meta['lineNumbers'] })}><option value="none">{t('None')}</option><option value="page">{t('Each page from 1')}</option><option value="all">{t('Counted through')}</option></select></label>{meta.lineNumbers !== 'none' && <label className="field">{t('Shown on')}<select value={meta.lineEvery} onChange={(e) => onChange({ lineEvery: Number(e.target.value) })}>{[...new Set([1, 2, 5, 10, meta.lineEvery])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 1 ? t('Every line') : t('Every {n} lines', { n })}</option>)}</select></label>}</div>
      {meta.lineNumbers !== 'none' && <p className="hint">{t('The PDF and the Word file have the numbers too. Printing straight from the browser leaves them out.')}</p>}
      <details className="edge-look" open={behind || undefined}><summary>{t('Watermark and border')}</summary><div>
        {meta.watermarkPicture ? <div className="logo-setup"><span className="field">{t('Picture behind the text')}</span><div className="logo-now">{under ? <img src={under} alt={t('Picture behind the text')} /> : <span className="hint">{t('This is not on this device yet.')}</span>}<Button onClick={onUnder}>{t('Another picture…')}</Button><IconButton label={t('Remove the picture')} onClick={() => onChange({ watermarkPicture: null })}><Trash2 /></IconButton></div>
          <label className="field">{t('Width: {n} % of the text', { n: meta.watermarkWide })}<input type="range" min={10} max={150} step={5} value={Math.min(150, meta.watermarkWide)} onChange={(e) => onChange({ watermarkWide: e.target.valueAsNumber })} /></label>
          <label className="check"><input type="checkbox" checked={meta.watermarkPale} onChange={(e) => onChange({ watermarkPale: e.target.checked })} />{t('Faded, so that the text stays easy to read')}</label></div> : <>
        <label className="field">{t('Word behind the text')}<input name="watermark" list="watermarks" maxLength={60} placeholder={t('Such as: DRAFT')} value={meta.watermark} onChange={(e) => onChange({ watermark: e.target.value })} /></label><datalist id="watermarks">{['DRAFT', 'CONFIDENTIAL', 'COPY', 'SAMPLE', 'URGENT'].map((w) => <option key={w} value={t(w)} />)}</datalist>
        {meta.watermark && <div className="pair"><label className="field">{t('Direction')}<select value={meta.watermarkFlat ? 'flat' : 'slant'} onChange={(e) => onChange({ watermarkFlat: e.target.value === 'flat' })}><option value="slant">{t('Slanted')}</option><option value="flat">{t('Level')}</option></select></label><label className="field">{t('Colour')}<input type="color" value={meta.watermarkColor} onChange={(e) => onChange({ watermarkColor: e.target.value })} /></label></div>}
        {!meta.watermark && <Button icon={<ImagePlus />} onClick={onUnder}>{t('Picture behind the text…')}</Button>}</>}
        <div className="pair"><label className="field">{t('Border around the page')}<select value={meta.pageBorder} onChange={(e) => onChange({ pageBorder: e.target.value as Meta['pageBorder'] })}>{PAGE_BORDERS.map((b) => <option key={b} value={b}>{t(BORDER_NAMES[b])}</option>)}</select></label>{meta.pageBorder !== 'none' && <label className="field">{t('Border colour')}<input type="color" value={meta.pageBorderColor} onChange={(e) => onChange({ pageBorderColor: e.target.value })} /></label>}</div></div></details>
      <label className="field">{t('Document font')}<select value={meta.font} onChange={(e) => onChange({ font: e.target.value })}>{[...new Set([...FONTS, meta.font])].map((f) => <option key={f}>{f}</option>)}</select></label>
      <label className="field">{t('Text size')}<input type="number" min={6} max={72} step={0.5} value={meta.fontSize} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 6 && n <= 72) onChange({ fontSize: n }); }} /></label>
      <label className="check"><input type="checkbox" checked={meta.fillOnly} onChange={(e) => onChange({ fillOnly: e.target.checked })} />{t('Only the form fields can be filled in')}</label>
      <p className="hint">{t('Text is shown as one long page while you write. Pages are divided exactly in PDF, Word and print.')}</p>
    </fieldset>
  );
}

/** A version of a document, with what was changed since then when that is asked for. */
export function VersionPreview({ file, content, now, author }: { file: string; content: DocumentContent; now: Node; author: string }) {
  const [differences, setDifferences] = useState(false), marked = useMemo(() => (differences ? { ...content, doc: compare(content.doc, now, { author, at: '' }) } : content), [differences, content, now, author]);
  return <><label className="check"><input type="checkbox" checked={differences} onChange={(e) => setDifferences(e.target.checked)} />{t('Mark what has changed since then')}</label><Preview key={String(differences)} file={file} content={marked} /></>;
}
export function Preview({ file, content }: { file: string; content: DocumentContent }) {
  const editor = useEditor({ extensions: documentExtensions({ load: (a) => assetUrl(file, a) }), content: content.doc, editable: false });
  return <div className="version-text"><EditorContent editor={editor} /></div>;
}
