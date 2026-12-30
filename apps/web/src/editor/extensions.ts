import { arrange } from './picture.ts';
import { freePictures, holdFree } from './free.ts';
import { isFree } from '@baobab/docs';
import { Numbers, numberStyle } from './numbers.ts';
import { ParagraphLook } from './paragraph.ts';
import { Extension, Mark, mergeAttributes, Node, type AnyExtension, type Editor } from '@tiptap/core';
import { Highlight } from '@tiptap/extension-highlight';
import { Subscript } from '@tiptap/extension-subscript';
import { Superscript } from '@tiptap/extension-superscript';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { TextAlign } from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { pictureAttrs, cleanLabel, dropOf, isPlaceId, EDGES, outline, plainText, ROWS, safeLink, signed, type Node as DocNode } from '@baobab/docs';
import { t } from '../i18n.ts';
import { Deletion, Insertion, Restyled } from './changes.ts';
import { colorNumber } from './color.ts';
import { Entry } from './entries.ts';
import { IndexMark, WordIndex } from './wordindex.ts';
import { SectionBreak } from './parts.ts';
import { Chart } from './chart.ts';
import { TextBox } from './textbox.ts';
import { Counter, CrossRef, goTo, pageNumber, spotsOf } from './captions.ts';
import { Bibliography, Citation, Equation, Field } from './fields.ts';
import { Aloud } from './aloud.ts';
import { Find } from './find.ts';
import { Proofs } from './proof.ts';
import { FocusNow } from './focus.ts';
import { WordKeys } from './keys.ts';
import { numberOf, pageAt, pagesOf } from './pages.ts';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    baobab: {
      setParagraphFormat: (attrs: Record<string, string | number | null>) => ReturnType;
      changeIndent: (by: number) => ReturnType;
      insertPageBreak: () => ReturnType;
      insertContents: () => ReturnType;
    };
  }
}

/** Reads a CSS length in points or pixels as points. */
const pt = (v: string): number | null => { const m = /^(-?[\d.]+)(pt|px)$/.exec(v); return m ? Math.round(Number(m[1]) * (m[2] === 'px' ? 0.75 : 1) * 100) / 100 : null; };

/** The browser's Home key stops at footnotes, fields and pictures. On lines that hold one, the start is looked up instead. */
function lineStart(editor: Editor, extend: boolean): boolean {
  const { view, state } = editor, { $head, $anchor } = state.selection, block = $head.parent; if (!block.isTextblock) return false;
  let odd = false; block.forEach((n) => { if (!n.isText && n.type.name !== 'hardBreak') odd = true; }); if (!odd) return false;
  const at = view.coordsAtPos($head.pos), y = (at.top + at.bottom) / 2, dom = view.nodeDOM($head.before()); if (!(dom instanceof HTMLElement)) return false;
  // In columns a paragraph has one box for each column it runs through.
  const box = [...dom.getClientRects()].find((r) => at.left >= r.left - 2 && at.left <= r.right + 2 && y >= r.top && y <= r.bottom) ?? dom.getBoundingClientRect(), found = view.posAtCoords({ left: box.left + 1, top: y }); if (!found) return false;
  const pos = Math.min($head.pos, Math.max($head.start(), found.pos)); view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, extend ? $anchor.pos : pos, pos)).scrollIntoView()); return true;
}

/** A table row that is new, or goes, until someone decides. */
/** For rows, and for the cells of columns. */
const waitingRow = (name: (typeof ROWS)[number]) => ({ [name]: { default: null, parseHTML: () => null, renderHTML: (a: Record<string, unknown>) => { const s = signed(a[name]); return s ? { [`data-${name}`]: '', class: `row-${name} change-${colorNumber(s.authorId ?? s.author)}`, title: s.author } : {}; } } });
/** Changes to a whole paragraph that wait to be accepted. Copied text never brings them along, and a split paragraph does not hand them on. */
const waiting = (name: (typeof EDGES)[number]) => ({ [name]: { default: null, keepOnSplit: false, parseHTML: () => null, renderHTML: (a: Record<string, unknown>) => { const s = signed(a[name]); return s ? { [`data-${name}`]: '', class: `waits ${name} change-${colorNumber(s.authorId ?? s.author)}`, title: s.author } : {}; } } });

const ParagraphFormat = Extension.create({
  name: 'paragraphFormat',
  addGlobalAttributes() {
    const length = (name: string, css: string) => ({ [name]: { default: null, parseHTML: (e: HTMLElement) => pt(e.style.getPropertyValue(css)), renderHTML: (a: Record<string, unknown>) => (typeof a[name] === 'number' ? { style: `${css}: ${a[name]}pt` } : {}) } });
    return [{ types: ['paragraph', 'heading'], attributes: {
      // Lines at the side pull the margin outwards; the indent itself is written next to it.
      indent: { default: null, parseHTML: (e: HTMLElement) => (e.hasAttribute('data-in') ? Number(e.getAttribute('data-in')) || null : pt(e.style.marginLeft)), renderHTML: (a: Record<string, unknown>) => (typeof a.indent === 'number' ? { 'data-in': a.indent, style: `margin-left: ${a.indent}pt` } : a.frame ? { 'data-in': 0 } : {}) }, indentRight: { default: null, parseHTML: (e: HTMLElement) => (e.hasAttribute('data-right') ? Number(e.getAttribute('data-right')) || null : pt(e.style.marginRight)), renderHTML: (a: Record<string, unknown>) => (typeof a.indentRight === 'number' ? { 'data-right': a.indentRight, style: `margin-right: ${a.indentRight}pt` } : a.frame ? { 'data-right': 0 } : {}) }, ...length('firstLine', 'text-indent'), ...length('spaceBefore', 'margin-top'), ...length('spaceAfter', 'margin-bottom'),
      lineHeight: { default: null, parseHTML: (e) => { const n = Number(e.style.lineHeight); return n > 0 ? n : null; }, renderHTML: (a) => (typeof a.lineHeight === 'number' ? { style: `line-height: ${a.lineHeight}; --line: ${a.lineHeight}` } : {}) },
      ...waiting('reshaped'), ...waiting('parted'), ...waiting('joins'),
    } }, { types: ['paragraph'], attributes: { /** How many lines high the first letter is. */ drop: { default: null, keepOnSplit: false, parseHTML: (e: HTMLElement) => dropOf({ type: 'paragraph', attrs: { drop: Number(e.getAttribute('data-drop')) } }), renderHTML: (a: Record<string, unknown>) => (a.drop ? { 'data-drop': a.drop } : {}) } } }, { types: ['heading'], attributes: { /** The name by which references know this heading. */ ref: { default: null, keepOnSplit: false, parseHTML: (e: HTMLElement) => { const id = e.getAttribute('data-place'); return isPlaceId(id) ? id : null; }, renderHTML: (a: Record<string, unknown>) => (a.ref ? { 'data-place': a.ref } : {}) } } }];
  },
  addCommands() {
    return {
      setParagraphFormat: (attrs) => ({ commands }) => ['paragraph', 'heading'].map((n) => commands.updateAttributes(n, attrs)).some(Boolean),
      changeIndent: (by) => ({ state, tr, dispatch, commands }) => {
        if (this.editor.isActive('listItem')) return by > 0 ? commands.sinkListItem('listItem') : commands.liftListItem('listItem');
        state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
          if (['paragraph', 'heading'].includes(node.type.name)) tr.setNodeAttribute(pos, 'indent', Math.max(0, (Number(node.attrs.indent) || 0) + by) || null);
        });
        dispatch?.(tr);
        return true;
      },
    };
  },
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        if (editor.isActive('table')) return editor.commands.goToNextCell() || editor.chain().addRowAfter().goToNextCell().run();
        return editor.isActive('listItem') ? editor.commands.sinkListItem('listItem') : editor.commands.insertContent('\t');
      },
      'Shift-Tab': ({ editor }) => (editor.isActive('table') ? editor.commands.goToPreviousCell() : editor.commands.changeIndent(-36)),
      Home: ({ editor }) => lineStart(editor, false), 'Shift-Home': ({ editor }) => lineStart(editor, true),
      'Mod-Enter': ({ editor }) => editor.commands.insertPageBreak(),
    };
  },
});

const PageBreak = Node.create({
  name: 'pageBreak', group: 'block', atom: true, selectable: true,
  parseHTML: () => [{ tag: 'div[data-page-break]' }],
  renderHTML: () => ['div', { 'data-page-break': '', class: 'page-break' }, ['span', {}, t('Page break')]],
  addCommands() { return { insertPageBreak: () => ({ chain }) => chain().insertContent([{ type: 'pageBreak' }, { type: 'paragraph' }]).run() }; },
});

export const Footnote = Node.create({
  name: 'footnote', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => ({ text: { default: '', parseHTML: (e) => e.getAttribute('data-footnote') ?? '', renderHTML: (a) => ({ 'data-footnote': a.text, title: a.text }) } }),
  parseHTML: () => [{ tag: 'sup[data-footnote]' }],
  renderHTML: ({ HTMLAttributes }) => ['sup', mergeAttributes(HTMLAttributes, { class: 'footnote' })],
});

const Contents = Node.create({
  name: 'tableOfContents', group: 'block', atom: true, selectable: true,
  /** Headings, or the captions with this label. */
  addAttributes: () => ({ of: { default: null, parseHTML: (e) => { const l = e.getAttribute('data-of'); return l ? cleanLabel(l) : null; }, renderHTML: (a) => (a.of ? { 'data-of': a.of } : {}) } }),
  parseHTML: () => [{ tag: 'div[data-contents]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', { 'data-contents': '', ...HTMLAttributes }],
  addCommands() { return { insertContents: () => ({ chain }) => chain().insertContent([{ type: 'tableOfContents' }, { type: 'paragraph' }]).run() }; },
  addNodeView() {
    return ({ editor, node }) => {
      const dom = document.createElement('div'), of = node.attrs.of ? cleanLabel(node.attrs.of) : null, captions = () => spotsOf(editor).filter((s) => s.kind === 'caption' && s.label === of);
      dom.className = 'contents'; dom.contentEditable = 'false';
      let shown = '';
      const line = (text: string, level: number, page?: number) => { const p = document.createElement('p'); p.textContent = text; p.dataset.level = String(level); p.title = t('Go there'); if (page) p.dataset.page = String(page); return p; };
      const draw = () => {
        if (of) { const items = captions().map((s) => [`${s.label} ${s.number}${s.text ? `: ${s.text}` : ''}`, pageNumber(editor, s.pos)] as const), key = JSON.stringify(items); if (key === shown) return; shown = key; dom.replaceChildren(...(items.length ? items.map(([text, page]) => line(text, 1, page)) : [Object.assign(document.createElement('p'), { textContent: t('Captions with the label “{label}” will be listed here.', { label: of }) })])); return; }
        const pages = pagesOf(editor), at: number[] = []; if (pages) editor.state.doc.descendants((n, pos) => { if (n.type.name === 'heading' && plainText(n.toJSON() as DocNode)) at.push(numberOf(pages, pageAt(pages, pos))); return !n.isTextblock; });
        const items = outline(editor.getJSON() as DocNode, numberStyle(editor)).map((h, i) => ({ ...h, page: at[i] })).filter((h) => h.level <= 3), key = JSON.stringify(items);
        if (key === shown) return;
        shown = key;
        dom.replaceChildren(Object.assign(document.createElement('strong'), { textContent: t('Contents') }), ...(items.length ? items.map((h) => line(h.number ? `${h.number}\u2002${h.text}` : h.text, h.level, h.page)) : [Object.assign(document.createElement('p'), { textContent: t('Headings you add will be listed here.') })]));
      };
      dom.addEventListener('click', (e) => {
        const p = (e.target as Element).closest('p[data-level]'); if (!p) return; const n = [...dom.querySelectorAll('p')].indexOf(p as HTMLParagraphElement); if (of) { const s = captions()[n]; if (s) goTo(editor, s.pos); return; } let i = -1, at = -1; editor.state.doc.descendants((x, pos) => { if (at < 0 && x.type.name === 'heading' && Number(x.attrs.level) <= 3 && plainText(x.toJSON() as DocNode) && ++i === n) at = pos; return at < 0 && !x.isTextblock; });
        if (at >= 0) { editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(at + 1))).setMeta('addToHistory', false)); editor.view.focus(); (editor.view.nodeDOM(at) as HTMLElement | null)?.scrollIntoView({ block: 'start' }); }
      });
      draw();
      editor.on('update', draw); editor.on('fields', draw);
      return { dom, ignoreMutation: () => true, destroy: () => { editor.off('update', draw); editor.off('fields', draw); } };
    };
  },
});

export interface PictureOptions { load: (asset: string) => Promise<string | null>; add: (files: File[], editor: Editor, at?: number) => void; claim: (asset: string) => void }
const Picture = Node.create<PictureOptions>({
  name: 'image', group: 'inline', inline: true, draggable: true, selectable: true,
  addOptions: () => ({ load: async () => null, add: () => {}, claim: () => {} }),
  addAttributes: () => ({
    asset: { default: null, parseHTML: (e) => e.getAttribute('data-asset'), renderHTML: (a) => ({ 'data-asset': a.asset }) },
    alt: { default: '' }, width: { default: null, parseHTML: (e) => Number(e.getAttribute('width')) || null },
    ...Object.fromEntries((['side', 'x', 'y', 'crop', 'turn', 'flip', 'line', 'lineWidth', 'form'] as const).map((k) => { const name = `data-${k.toLowerCase()}`, one = (v: unknown, a: Record<string, unknown>) => pictureAttrs({ ...a, [k]: v })[k] ?? null; return [k, { default: null, parseHTML: (e: HTMLElement) => one(e.getAttribute(name), k === 'lineWidth' ? { line: e.getAttribute('data-line') } : k === 'x' || k === 'y' ? { side: e.getAttribute('data-side') } : {}), renderHTML: (a: Record<string, unknown>) => { const v = one(a[k], a); return v === null ? {} : { [name]: Array.isArray(v) ? v.join(' ') : v }; } }]; })),
  }),
  // Only pictures Baobab holds. A picture linked from another website would tell that site who opened the document.
  parseHTML: () => [{ tag: 'img[data-asset]' }],
  renderHTML: ({ HTMLAttributes }) => ['img', HTMLAttributes],
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('span'), img = document.createElement('img'), frame = document.createElement('span'), grip = document.createElement('span');
      dom.className = 'picture'; grip.className = 'picture-grip'; frame.className = 'picture-frame'; frame.append(img); dom.append(frame, grip); let now = node.attrs; const place = (width?: number) => arrange(dom, frame, img, now, width ?? (Number(now.width) || null)); img.addEventListener('load', () => place());
      let asset = '', stopped = false, tries = 0;
      const load = async () => {
        const url = await this.options.load(asset);
        if (stopped) return;
        if (url) { img.src = url; dom.classList.remove('missing'); } else { dom.classList.add('missing'); if (tries++ < 8) setTimeout(load, 1500 * tries); }
      };
      const draw = (n: typeof node) => { img.alt = n.attrs.alt ?? ''; now = n.attrs; place(); if (n.attrs.asset !== asset) { asset = n.attrs.asset; void load(); } };
      draw(node); holdFree(dom, editor, getPos, () => isFree(now.side));
      grip.addEventListener('pointerdown', (e) => {
        if (!editor.isEditable) return;
        e.preventDefault(); grip.setPointerCapture(e.pointerId);
        const from = e.clientX, room = dom.getBoundingClientRect().width, zoom = room / (dom.offsetWidth || 1), start = frame.offsetWidth * zoom, part = start / room, way = now.side === 'right' ? -1 : 1;
        const width = (x: number) => Math.round(Math.max(24, (start + (x - from) * part * way) / zoom));
        grip.onpointermove = (m) => place(width(m.clientX));
        grip.onpointerup = (u) => { grip.onpointermove = grip.onpointerup = null; const pos = getPos(); if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'width', width(u.clientX))); };
      });
      return { dom, update: (n) => { if (n.type !== node.type) return false; draw(n as typeof node); return true; }, ignoreMutation: () => true, stopEvent: (e) => isFree(now.side) && /^(mousedown|dragstart)$/.test(e.type), destroy: () => { stopped = true; } };
    };
  },
  addProseMirrorPlugins() {
    const { add, claim } = this.options, editor = this.editor;
    const pictures = (list: FileList | undefined) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'));
    return [freePictures(editor), new Plugin({ props: {
      handlePaste: (_v, event, slice) => {
        slice.content.descendants((n) => { if (n.type.name === 'image') claim(n.attrs.asset); });
        // Word puts a picture of the text on the clipboard as well; the text is what was meant.
        const files = pictures(event.clipboardData?.files);
        if (!files.length || event.clipboardData?.getData('text/plain')) return false;
        add(files, editor); return true;
      },
      handleDrop: (view, event) => {
        const files = pictures(event.dataTransfer?.files);
        if (!files.length) return false;
        event.preventDefault(); add(files, editor, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos); return true;
      },
    } })];
  },
});

const CommentMark = Mark.create({
  name: 'comment', inclusive: false, excludes: '',
  addAttributes: () => ({ id: { default: null, parseHTML: (e) => e.getAttribute('data-comment'), renderHTML: (a) => ({ 'data-comment': a.id }) } }),
  parseHTML: () => [{ tag: 'span[data-comment]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'commented' }), 0],
});

const background = { background: { default: null, parseHTML: (e: HTMLElement) => e.getAttribute('data-background'), renderHTML: (a: Record<string, unknown>) => (typeof a.background === 'string' && /^#[0-9a-f]{6}$/i.test(a.background) ? { 'data-background': a.background, style: `background-color: ${a.background}` } : {}) } };

/** The parts that decide what a document can contain. Also used without an editor, to build documents from templates and imports. */
export const documentExtensions = (picture: Partial<PictureOptions> = {}): AnyExtension[] => [
  FocusNow,
  StarterKit.configure({ undoRedo: false, link: { openOnClick: false, autolink: true, defaultProtocol: 'https', HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' }, isAllowedUri: (url) => safeLink(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`) !== null } }),
  TextStyleKit.configure({ lineHeight: false }), TextAlign.configure({ types: ['paragraph', 'heading'] }), Highlight.configure({ multicolor: true }), Subscript, Superscript,
  Table.extend({ addAttributes() { return { ...this.parent?.(), borders: { default: true, parseHTML: (e: HTMLElement) => e.getAttribute('data-borders') !== 'none', renderHTML: (a: Record<string, unknown>) => (a.borders === false ? { 'data-borders': 'none', class: 'no-borders' } : {}) } }; } }).configure({ resizable: true, cellMinWidth: 40 }),
  TableRow.extend({ addAttributes() { return { ...this.parent?.(), ...waitingRow('added'), ...waitingRow('gone') }; } }),
  ...[TableCell, TableHeader].map((x) => x.extend({ addAttributes() { return { ...this.parent?.(), ...background, ...waitingRow('added'), ...waitingRow('gone') }; } })),
  Aloud, WordKeys, ParagraphFormat, ParagraphLook, Numbers, PageBreak, Footnote, Contents, Picture.configure(picture), CommentMark, Insertion, Deletion, Restyled, Field, Citation, Bibliography, Equation, Chart, TextBox, Counter, CrossRef, IndexMark, WordIndex, Entry, SectionBreak, Find, Proofs,
];
