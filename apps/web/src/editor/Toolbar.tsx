import { CropDialog, PictureTools } from './PictureTools.tsx';
import { changePicture, cutScale, pictureOf, type Chosen } from './picture.ts';
import { ListMenu } from './ListMenu.tsx';
import { FramePanel, ParagraphDialog } from './ParagraphLook.tsx';
import './look.css';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { BookmarkPlus, Square, Network, WholeWord, Captions, CornerDownRight, AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, CaseSensitive, ChevronDown, Code, Highlighter, Image, IndentDecrease, IndentIncrease, Italic, Link, List, ListOrdered, ListTree, MessageSquarePlus, Minus, Plus, Quote, Redo2, RemoveFormatting, Rows3, Search, SeparatorHorizontal, Strikethrough, Subscript, Superscript, Table, TextSelect, Underline, Undo2, BookMarked, CalendarDays, ChartColumn, Omega, Sigma, RectangleHorizontal, SquareSplitVertical, ClipboardPen, TextCursorInput, Users } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { type HeadingNumbers, BOX_LOOKS, HEADINGS, PARAGRAPH, safeLink, type Meta } from '@baobab/docs';
import { pickFile } from '../actions.ts';
import { FONTS } from '../fonts.ts';
import { locale, t } from '../i18n.ts';
import { Symbols } from './Symbols.tsx';
import { CaptionDialog, ListDialog, ReferDialog } from './CaptionDialogs.tsx';
import { IndexDialog } from './IndexDialog.tsx';
import { textBoxOf } from './textbox.ts';
import { fieldsIn } from './entries.ts';
import { Button, Field, IconButton, MenuItem, Popover } from '../ui/kit.tsx';

export const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
export const COLORS = ['#000000', '#4a5568', '#b3321f', '#c05621', '#8a6d00', '#1d6b3f', '#0f6674', '#1f4d8f', '#5b3fa0', '#97266d'];
export const TINTS = ['#fff3a3', '#d5f5e3', '#d6e9ff', '#fde2d2', '#f8d7e8', '#e9defc', '#e2e8f0'];
const STYLES = [['p', 'Normal text'], ['1', 'Heading 1'], ['2', 'Heading 2'], ['3', 'Heading 3'], ['4', 'Heading 4'], ['quote', 'Quote'], ['code', 'Code']] as const;

export const Swatches = ({ colors, none, onPick }: { colors: string[]; none: string; onPick: (c: string | null) => void }) => (
  <div className="swatches"><button type="button" className="none" onClick={() => onPick(null)}>{none}</button>{colors.map((c) => <button type="button" key={c} aria-label={c} title={c} style={{ background: c }} onClick={() => onPick(c)} />)}<label title={t('Another colour')}><input type="color" aria-label={t('Another colour')} onChange={(e) => onPick(e.target.value)} /></label></div>
);

export function Toolbar({ editor, meta, onPictures, onComment, onFind, onPanel, onLock, onHeadings, onSwap, extra }: { /** Keeps a picture and says where. */ onSwap: (f: File) => Promise<{ asset: string } | null>; onHeadings?: (v: HeadingNumbers) => void; /** Without these it is the toolbar of a note: no pages, no comments, no fields. */ onLock?: () => void; onComment?: () => void; extra?: ReactNode; editor: Editor; meta: Meta; onPictures: (f: File[]) => void; onFind: () => void; onPanel?: (p: 'merge' | 'sources' | 'page') => void }) {
  const s = useEditorState({ editor, selector: ({ editor: e }) => {
    const style = e.getAttributes('textStyle'), level = e.isActive('heading') ? Number(e.getAttributes('heading').level) : 0, block = level ? e.getAttributes('heading') : e.getAttributes('paragraph');
    return {
      style: level ? String(level) : e.isActive('codeBlock') ? 'code' : e.isActive('blockquote') ? 'quote' : 'p', font: String(style.fontFamily ?? '').split(',')[0]!.replace(/["']/g, '') || meta.font, size: parseFloat(style.fontSize ?? '') || (HEADINGS[level - 1]?.size ?? meta.fontSize), color: (style.color as string) ?? '',
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'), sub: e.isActive('subscript'), sup: e.isActive('superscript'), link: e.isActive('link'), href: String(e.getAttributes('link').href ?? ''),
      align: (block.textAlign as string) || 'left', line: (block.lineHeight as number) ?? PARAGRAPH.line, after: block.spaceAfter as number | null, bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), table: e.isActive('table'), heading: level, drop: (e.getAttributes('paragraph').drop as number | null) ?? null, box: textBoxOf(e), picture: pictureOf(e), undo: e.can().undo(), redo: e.can().redo(),
    };
  } });
  const [symbols, setSymbols] = useState(false), [asked, setAsked] = useState<'caption' | 'refer' | 'list' | 'paragraph' | null>(null), told = () => { setAsked(null); editor.commands.focus(); };
  useEffect(() => { const f = () => setAsked('paragraph'); editor.on('measures', f); return () => { editor.off('measures', f); }; }, [editor]);
  const [mark, setMark] = useState<{ pos: number | null } | null>(null); useEffect(() => { if (!onPanel) return; const f = (x: { pos: number | null }) => setMark(x); editor.on('indexMark', f); return () => { editor.off('indexMark', f); }; }, [editor, !onPanel]);
  const c = () => editor.chain().focus();
  const setStyle = (v: string) => {
    let x = c();
    if (s.style === 'quote' && v !== 'quote') x = x.lift('blockquote');
    if (v === 'p') x.setParagraph().run(); else if (v === 'quote') x.setParagraph().setBlockquote().run(); else if (v === 'code') x.toggleCodeBlock().run(); else x.setHeading({ level: Number(v) as 1 }).run();
  };
  const toggle = (label: string, active: boolean, icon: ReactNode, run: () => void) => <IconButton label={label} active={active} onMouseDown={(e) => e.preventDefault()} onClick={run}>{icon}</IconButton>;
  // The tools for a picture, a box or a table can need a row of their own. The text must not jump under the mouse when that row comes or goes, or the second click of two hits something else.
  const bar = useRef<HTMLDivElement>(null); useEffect(() => { const el = bar.current!; let was = el.offsetHeight; const seen = new ResizeObserver(() => { const by = el.offsetHeight - was; was += by; const scroll = el.parentElement?.querySelector<HTMLElement>('.scroll'); if (by && scroll) scroll.scrollTop += by; }); seen.observe(el); return () => seen.disconnect(); }, []);
  const chosen = s.picture?.pos ?? null, [tools, setTools] = useState<number | null>(null); useEffect(() => { if (chosen === null) { setTools(null); return; } const timer = setTimeout(() => setTools(chosen), 350); return () => clearTimeout(timer); }, [chosen]);
  const [cutting, setCutting] = useState<Chosen | null>(null), swap = async (now: Chosen) => { const f = await pickFile('image/png,image/jpeg,image/gif,image/webp'), kept = f && await onSwap(f); if (kept && pictureOf(editor)?.pos === now.pos) changePicture(editor, { asset: kept.asset, crop: null }); };
  const picture = async () => { const f = await pickFile('image/png,image/jpeg,image/gif,image/webp'); if (f) onPictures([f]); };
  return (
    <div className="toolbar" ref={bar} role="toolbar" aria-label={t('Formatting')}>
      <span className="group"><IconButton label={t('Undo')} disabled={!s.undo} onClick={() => c().undo().run()}><Undo2 /></IconButton><IconButton label={t('Redo')} disabled={!s.redo} onClick={() => c().redo().run()}><Redo2 /></IconButton></span>
      <span className="group">
        <select aria-label={t('Style')} value={s.style} onChange={(e) => setStyle(e.target.value)}>{STYLES.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}{['5', '6'].includes(s.style) && <option value={s.style}>{t('Heading {n}', { n: s.style })}</option>}</select>
        <select aria-label={t('Font')} className="font" value={s.font} onChange={(e) => (e.target.value === meta.font ? c().unsetFontFamily().run() : c().setFontFamily(e.target.value).run())}>{[...new Set([...FONTS, meta.font, s.font])].map((f) => <option key={f} style={{ fontFamily: f }}>{f}</option>)}</select>
        <select aria-label={t('Text size')} value={s.size} onChange={(e) => c().setFontSize(`${e.target.value}pt`).run()}>{[...new Set([...SIZES, s.size])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select>
      </span>
      <span className="group">
        {toggle(t('Bold'), s.bold, <Bold />, () => c().toggleBold().run())}{toggle(t('Italic'), s.italic, <Italic />, () => c().toggleItalic().run())}{toggle(t('Underline'), s.underline, <Underline />, () => c().toggleUnderline().run())}
        <Popover label={t('Text colour')} button={<span className="color-icon" style={{ '--c': s.color || 'currentColor' } as React.CSSProperties}><Baseline /></span>}>{(close) => <Swatches colors={COLORS} none={t('Automatic')} onPick={(v) => { if (v) c().setColor(v).run(); else c().unsetColor().run(); close(); }} />}</Popover>
        <Popover label={t('Highlight')} button={<Highlighter />}>{(close) => <Swatches colors={TINTS} none={t('None')} onPick={(v) => { if (v) c().setHighlight({ color: v }).run(); else c().unsetHighlight().run(); close(); }} />}</Popover>
        <Popover menu label={t('More text formatting')} button={<ChevronDown />}>{() => <><MenuItem icon={<Strikethrough />} onClick={() => c().toggleStrike().run()}>{t('Strikethrough')}</MenuItem><MenuItem icon={<Subscript />} onClick={() => c().unsetSuperscript().toggleSubscript().run()}>{t('Subscript')}</MenuItem><MenuItem icon={<Superscript />} onClick={() => c().unsetSubscript().toggleSuperscript().run()}>{t('Superscript')}</MenuItem><MenuItem icon={<CaseSensitive />} hint="Shift F3" onClick={() => c().changeCase().run()}>{t('Small or capital letters')}</MenuItem><MenuItem icon={<Code />} onClick={() => c().toggleCode().run()}>{t('Code')}</MenuItem><MenuItem icon={<RemoveFormatting />} onClick={() => { let x = c(); for (const m of ['bold', 'italic', 'underline', 'strike', 'subscript', 'superscript', 'code', 'textStyle', 'highlight']) x = x.unsetMark(m); x.run(); }}>{t('Clear formatting')}</MenuItem></>}</Popover>
      </span>
      <span className="group">
        <Popover menu label={t('Alignment')} button={{ left: <AlignLeft />, center: <AlignCenter />, right: <AlignRight />, justify: <AlignJustify /> }[s.align] ?? <AlignLeft />}>{() => <>{([['left', 'Left', AlignLeft], ['center', 'Centre', AlignCenter], ['right', 'Right', AlignRight], ['justify', 'Justify', AlignJustify]] as const).map(([v, l, I]) => <MenuItem key={v} icon={<I />} onClick={() => c().setTextAlign(v).run()}>{t(l)}</MenuItem>)}</>}</Popover>
        {toggle(t('Bulleted list'), s.bullet, <List />, () => c().toggleBulletList().run())}{toggle(t('Numbered list'), s.ordered, <ListOrdered />, () => c().toggleOrderedList().run())}<Popover label={t('Kinds of lists and numbers')} button={<ChevronDown />}>{(close) => <ListMenu onClose={close} editor={editor} onHeadings={onHeadings} />}</Popover>
        <IconButton label={t('Less indent')} onClick={() => c().changeIndent(-36).run()}><IndentDecrease /></IconButton><IconButton label={t('More indent')} onClick={() => c().changeIndent(36).run()}><IndentIncrease /></IconButton>
        <Popover menu label={t('Line and paragraph spacing')} button={<Rows3 />}>{() => <>{[1, 1.15, 1.5, 2].map((n) => <MenuItem key={n} aria-checked={s.line === n} onClick={() => c().setParagraphFormat({ lineHeight: n === PARAGRAPH.line ? null : n }).run()}>{t('Lines: {n}', { n })}{s.line === n ? ' ✓' : ''}</MenuItem>)}<MenuItem onClick={() => c().setParagraphFormat({ spaceAfter: s.after === 0 ? null : 0 }).run()}>{s.after === 0 ? t('Add space after paragraph') : t('Remove space after paragraph')}</MenuItem><MenuItem onClick={() => setAsked('paragraph')}>{t('Indents, spacing and tab stops…')}</MenuItem><hr />{([null, 2, 3, 4] as const).map((n) => <MenuItem key={n ?? 0} disabled={!!s.heading} aria-checked={s.drop === n} onClick={() => editor.chain().focus().updateAttributes('paragraph', { drop: n }).run()}>{n ? t('Large first letter: {n} lines', { n }) : t('Ordinary first letter')}{s.drop === n ? ' ✓' : ''}</MenuItem>)}</>}</Popover>
        <Popover label={t('Borders and shading')} button={<Square />}>{() => <FramePanel editor={editor} />}</Popover>
      </span>
      <span className="group">
        <LinkButton key={`${s.href}${s.link}`} editor={editor} active={s.link} href={s.href} />
        <IconButton label={t('Picture')} onClick={picture}><Image /></IconButton>
        {onComment && <IconButton label={t('Comment')} onMouseDown={(e) => e.preventDefault()} onClick={onComment}><MessageSquarePlus /></IconButton>}
        <Popover menu label={t('Insert')} className="wide-button" button={<><Plus />{t('Insert')}</>}>{() => <>
          <MenuItem icon={<Table />} onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>{t('Table')}</MenuItem>{onPanel && <><MenuItem icon={<SeparatorHorizontal />} hint="Ctrl ↵" onClick={() => c().insertPageBreak().run()}>{t('Page break')}</MenuItem><MenuItem icon={<RectangleHorizontal />} onClick={() => c().insertSideways().run()}>{t('Sideways page')}</MenuItem><MenuItem icon={<SquareSplitVertical />} onClick={() => { c().startPart().run(); onPanel('page'); }}>{t('Part with its own page setup')}</MenuItem><MenuItem icon={<Superscript />} onClick={() => c().insertContent({ type: 'footnote', attrs: { text: '' } }).run()}>{t('Footnote')}</MenuItem>
          <MenuItem icon={<ListTree />} onClick={() => c().insertContents().run()}>{t('Table of contents')}</MenuItem>
          <MenuItem icon={<Captions />} onClick={() => setAsked('caption')}>{t('Caption…')}</MenuItem><MenuItem icon={<CornerDownRight />} onClick={() => setAsked('refer')}>{t('Reference to a heading or caption…')}</MenuItem><MenuItem icon={<ListOrdered />} onClick={() => setAsked('list')}>{t('List of figures or tables…')}</MenuItem><MenuItem icon={<BookmarkPlus />} hint="Alt Shift X" onClick={() => setMark({ pos: null })}>{t('Mark for the index…')}</MenuItem><MenuItem icon={<WholeWord />} onClick={() => c().insertContent([{ type: 'wordIndex' }, { type: 'paragraph' }]).run()}>{t('Index')}</MenuItem></>}<MenuItem icon={<Minus />} onClick={() => c().setHorizontalRule().run()}>{t('Line')}</MenuItem><MenuItem icon={<Quote />} onClick={() => setStyle('quote')}>{t('Quote')}</MenuItem><hr />
          <MenuItem icon={<TextSelect />} disabled={!!s.box} onClick={() => c().insertTextBox().run()}>{t('Text box')}</MenuItem><MenuItem icon={<ChartColumn />} onClick={() => editor.emit('chart', { pos: null })}>{t('Chart…')}</MenuItem><MenuItem icon={<Network />} onClick={() => editor.emit('diagram', { pos: null })}>{t('Diagram…')}</MenuItem><MenuItem icon={<Sigma />} hint="Alt =" onClick={() => editor.emit('equation', { pos: null })}>{t('Equation…')}</MenuItem><MenuItem icon={<Omega />} onClick={() => setSymbols(true)}>{t('Symbol…')}</MenuItem><MenuItem icon={<CalendarDays />} onClick={() => c().insertContent({ type: 'text', text: new Date().toLocaleDateString(locale, { dateStyle: 'long' }) }).run()}>{t('Today’s date')}</MenuItem>{onPanel && <><MenuItem icon={<BookMarked />} onClick={() => onPanel('sources')}>{t('Source or bibliography…')}</MenuItem><MenuItem icon={<Users />} onClick={() => onPanel('merge')}>{t('Mail merge, labels, envelopes…')}</MenuItem><hr /><MenuItem icon={<TextCursorInput />} onClick={() => editor.emit('entry', { pos: null })}>{t('Form field…')}</MenuItem><MenuItem icon={<ClipboardPen />} disabled={!fieldsIn(editor.state.doc).length} onClick={onLock}>{t('Lock all but the form fields')}</MenuItem></>}</>}</Popover>
        {asked === 'paragraph' && <ParagraphDialog editor={editor} onClose={told} />}{asked === 'caption' && <CaptionDialog editor={editor} onClose={told} />}{asked === 'refer' && <ReferDialog editor={editor} onClose={told} />}{mark && <IndexDialog editor={editor} pos={mark.pos} onClose={() => { setMark(null); editor.commands.focus(); }} />}{asked === 'list' && <ListDialog editor={editor} onClose={told} />}
        {symbols && <Symbols editor={editor} onClose={() => { setSymbols(false); editor.commands.focus(); }} />}
        {extra}
        <IconButton label={t('Find and replace')} onClick={onFind}><Search /></IconButton>
      </span>
      {s.picture && tools !== null && <span className="group"><Popover label={t('Picture')} className="wide-button on" button={<><Image />{t('Picture')}</>}>{(close) => <PictureTools editor={editor} now={s.picture!} onClose={close} onCrop={() => setCutting(s.picture)} onReplace={() => void swap(s.picture!)} />}</Popover></span>}{cutting && <CropDialog was={cutting.crop} onSave={(crop) => changePicture(editor, { crop, ...(cutting.width ? { width: Math.max(24, Math.round(cutting.width * cutScale(cutting.crop, crop)[0])) } : {}) })} src={(editor.view.nodeDOM(cutting.pos) as HTMLElement | null)?.querySelector('img')?.src || null} onClose={() => { setCutting(null); editor.commands.focus(); }} />}
      {s.box && <span className="group"><Popover label={t('Text box')} className="wide-button on" button={<><TextSelect />{t('Text box')}</>}>{(close) => <div className="box-tools"><div role="group" aria-label={t('Where the box stands')}>{([['left', 'Left'], ['full', 'Across the page'], ['right', 'Right']] as const).map(([v, l]) => <Button key={v} look={s.box!.side === v ? 'primary' : undefined} aria-pressed={s.box!.side === v} onClick={() => editor.commands.changeTextBox({ side: v })}>{t(l)}</Button>)}</div>
        {s.box!.side !== 'full' && <label className="field">{t('Width')}<select value={s.box!.width} onChange={(e) => editor.commands.changeTextBox({ width: Number(e.target.value) })}>{[...new Set([20, 25, 33, 40, 50, 60, 70, s.box!.width])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n}%</option>)}</select></label>}
        <div className="box-looks" role="group" aria-label={t('Look')}>{BOX_LOOKS.map((l) => <button type="button" key={l.name} aria-label={t(l.name)} title={t(l.name)} aria-pressed={s.box!.fill === l.fill && s.box!.line === l.line} style={{ background: l.fill ?? '#fff', borderColor: l.line ?? l.fill ?? '#fff' }} onClick={() => editor.commands.changeTextBox({ fill: l.fill, line: l.line })}>Aa</button>)}</div>
        <div><Button onClick={() => { close(); c().freeTextBox().run(); }}>{t('Keep only the words')}</Button><Button onClick={() => { close(); c().removeTextBox().run(); }}>{t('Delete box')}</Button></div></div>}</Popover></span>}
      {s.table && <span className="group"><Popover menu label={t('Table')} className="wide-button on" button={<><Table />{t('Table')}</>}>{() => <>
        <MenuItem onClick={() => c().addRowBefore().run()}>{t('Row above')}</MenuItem><MenuItem onClick={() => c().addRowAfter().run()}>{t('Row below')}</MenuItem><MenuItem onClick={() => c().addColumnBefore().run()}>{t('Column before')}</MenuItem><MenuItem onClick={() => c().addColumnAfter().run()}>{t('Column after')}</MenuItem><hr />
        <MenuItem disabled={!editor.can().mergeCells()} onClick={() => c().mergeCells().run()}>{t('Merge cells')}</MenuItem><MenuItem disabled={!editor.can().splitCell()} onClick={() => c().splitCell().run()}>{t('Split cell')}</MenuItem><MenuItem onClick={() => c().toggleHeaderRow().run()}>{t('Header row on or off')}</MenuItem><MenuItem onClick={() => c().updateAttributes('table', { borders: editor.getAttributes('table').borders === false }).run()}>{t('Borders on or off')}</MenuItem><hr />
        <MenuItem onClick={() => c().deleteRow().run()}>{t('Delete row')}</MenuItem><MenuItem onClick={() => c().deleteColumn().run()}>{t('Delete column')}</MenuItem><MenuItem onClick={() => c().deleteTable().run()}>{t('Delete table')}</MenuItem></>}</Popover>
        <Popover label={t('Cell colour')} button={<span className="cell-icon" />}>{(close) => <Swatches colors={TINTS} none={t('None')} onPick={(v) => { c().setCellAttribute('background', v).run(); close(); }} />}</Popover></span>}
    </div>
  );
}

function LinkButton({ editor, active, href }: { editor: Editor; active: boolean; href: string }) {
  const [error, setError] = useState('');
  return <Popover label={t('Link')} className={active ? 'on' : ''} button={<Link />}>{(close) => (
    <form className="link-form" onSubmit={(e) => {
      e.preventDefault();
      const raw = String(new FormData(e.currentTarget).get('href')).trim(), url = safeLink(raw) ?? (/^[^\s@]+@[^\s@]+\.\w+$/.test(raw) ? `mailto:${raw}` : /^[\w-]+(\.[\w-]+)+/.test(raw) ? `https://${raw}` : null);
      if (!url) { setError(t('Enter a web address, such as example.org.')); return; }
      if (editor.state.selection.empty && !active) editor.chain().focus().insertContent({ type: 'text', text: raw, marks: [{ type: 'link', attrs: { href: url } }] }).run();
      else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
      close();
    }}><Field label={t('Web address or email')} name="href" defaultValue={href} autoFocus error={error || undefined} />
      <footer>{active && <><Button onClick={() => { const u = safeLink(href); if (u) window.open(u, '_blank', 'noopener,noreferrer'); }}>{t('Open')}</Button><Button onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); close(); }}>{t('Remove')}</Button></>}<Button type="submit" look="primary">{t('Apply')}</Button></footer></form>
  )}</Popover>;
}
