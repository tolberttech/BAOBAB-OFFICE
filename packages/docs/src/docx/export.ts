/** Baobab document → DOCX. Runs in the browser (so exporting works offline) and on the server. */
import { cleanPicture, isFree, roomOf } from '../picture.ts';
import { bulletOf, closeOf, HEADING_FORMS, headingNumbers } from '../lists.ts';
import {
  SimpleField, AlignmentType, Bookmark, BorderStyle, CommentRangeEnd, CommentRangeStart, CommentReference, Document, ExternalHyperlink, DropCapType, Footer, FootnoteReferenceRun, FrameAnchorType, FrameWrap, Header, HeadingLevel, ImageRun, ImportedXmlComponent, LineNumberRestartFormat, HorizontalPositionRelativeFrom, HorizontalPositionAlign, VerticalPositionRelativeFrom, TextWrappingType, TextWrappingSide, InternalHyperlink,
  LeaderType, LevelSuffix, LevelFormat, LineRuleType, Packer, PageBorderDisplay, PageBorderOffsetFrom, PageBorderZOrder, PageBreak, PageNumber, PageOrientation, PageReference, Paragraph, RelativeHorizontalPosition, SectionType, ShadingType, Tab, Table, TableAnchorType, TableCell, TableLayoutType, TableOfContents, TableRow, TabStopType, TextRun,
  VerticalAlignTable, WidthType, XmlAttributeComponent, XmlComponent, type File, type IContext, type ILevelsOptions, type IParagraphOptions, type IRunOptions, type ISectionOptions, type ParagraphChild,
} from 'docx';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { hasIndex, indexOf, markField, marksOf, OWN_WORDS, writtenIn, cleanFill, FRAME_GAP, frameOf, stopsOf, isDiagram, dropOf, FIRST_LETTER, watermarkSize, pictureMark, AFTER_NUMBER, CAPTION, staysWith, cleanLabel, counterOf, isPlaceId, placesIn, showsOf, shownIn, BOX_STYLE, chartWords, cleanBox, logoHeight, LOGO, EDGE_KEYS, edgePieces, footZones, type Zones, zonesOf, shapeBefore, signed, styleBefore, choiceOf, cleanEntry, fieldText, hintOf, needsValue, type Choice, entryText, type Entry, type EntryKind, cited, HEADINGS, imageSize, imageType, PAGE_MM, paperOf, PARAGRAPH, partsOf, type PartSettings, otherSide, outline, parseMath, plainText, safeLink, type DocumentContent, type Node, walk, type Signed } from '../index.ts';
import { ommlPart } from './omml.ts';

export interface ExportOptions {
  /** Finds a picture's bytes by its id. */
  asset: (id: string) => Promise<Uint8Array | null>;
  author?: string;
  /** Makes the parts of a chart from the text it is kept as. Without it a chart is only named. */
  chart?: (data: string) => Promise<{ xml: string; workbook: Uint8Array }>;
  /** Draws a diagram as a group of shapes, with a note to find it again by. */
  diagram?: (data: string, w: number, h: number, wide: number, high: number, id: number) => Promise<{ graphic: string; note: string }>;
  /** The file is only made to become a PDF with LibreOffice. */
  pdf?: boolean;
  /** On which page each marked word of the index stands, in the order of the text. */
  pages?: (number | undefined)[];
  /** Only for a PDF: after the text, a list says on which page each marked word came. See `pagesSaid`. */
  ask?: boolean;
}
/** Reads the list that `ask` puts at the end. */
export function pagesSaid(text: string): (number | undefined)[] | null { const out: (number | undefined)[] = []; for (const m of text.replace(/\s+/g, '').matchAll(/#(\d+)=(\d+);/g)) out[Number(m[1])] = Number(m[2]); return out.length ? Array.from(out) : null; }

class ChangeAttributes extends XmlAttributeComponent<{ id: number; author: string; date: string }> { protected override readonly xmlKeys = { id: 'w:id', author: 'w:author', date: 'w:date' }; }
/** Marks what it holds as added or taken out. The library has such classes for plain text only. */
class Tracked extends XmlComponent {
  constructor(kind: 'ins' | 'del', id: number, author: string, date: string, child: XmlComponent) { super(`w:${kind}`); this.root.push(new ChangeAttributes({ id, author, date }), child); }
}
class FieldAttributes extends XmlAttributeComponent<{ instr: string }> { protected override readonly xmlKeys = { instr: 'w:instr' }; }
class MergeField extends XmlComponent { constructor(name: string, run: XmlComponent) { super('w:fldSimple'); this.root.push(new FieldAttributes({ instr: ` MERGEFIELD "${name.replace(/"/g, '')}" ` }), run); } }
class FieldMark extends XmlComponent { constructor(kind: string) { super('w:fldChar'); this.root.push(new FieldKind({ kind })); } }
/** Markup of our own that shows a picture. The library puts the address of the picture in place of its name in braces. */
class Shown extends ImportedXmlComponent {
  private readonly shown: Parameters<File['Media']['addImage']>[1]; constructor(part: ImportedXmlComponent, shown: Parameters<File['Media']['addImage']>[1]) { super('w:r'); this.root = (part as unknown as { root: { root: XmlComponent[] }[] }).root.at(-1)!.root; this.shown = shown; }
  override prepForXml(context: IContext) { context.file.Media.addImage(this.shown.fileName, this.shown); return super.prepForXml(context); }
}
class FieldKind extends XmlAttributeComponent<{ kind: string }> { protected override readonly xmlKeys = { kind: 'w:fldCharType' }; }
class FieldWords extends XmlComponent { constructor(words: string) { super('w:instrText'); this.root.push(new KeepSpaces({ space: 'preserve' }), words); } }
class KeepSpaces extends XmlAttributeComponent<{ space: string }> { protected override readonly xmlKeys = { space: 'xml:space' }; }
/** The pieces of an IF field of Word. The columns in it are fields of their own. */
function ifField(c: Choice): (XmlComponent | string)[] {
  const mark = (k: string) => new FieldMark(k), column = (name: string) => [mark('begin'), new FieldWords(` MERGEFIELD "${printable(name).replace(/["\\]/g, '')}" `), mark('end')], safe = (s: string) => printable(s).replace(/[\\"]/g, '\\$&');
  const words = (s: string) => s.split(/(\{[^{}]{1,100}\})/).flatMap((x) => (/^\{[^{}]+\}$/.test(x) ? column(x.slice(1, -1)) : x ? [new FieldWords(safe(x))] : [])), sign = { is: '=', not: '<>', has: '=', filled: '<>', empty: '=', more: '>', less: '<' }[c.test], value = !needsValue(c.test) ? '' : c.test === 'has' ? `*${safe(c.value)}*` : safe(c.value);
  return [mark('begin'), new FieldWords(' IF '), ...column(c.name), new FieldWords(` ${sign} "${value}" "`), ...words(c.yes), new FieldWords('" "'), ...words(c.no), new FieldWords('" '), mark('separate'), fieldText({ ...c }), mark('end')];
}
class FieldContent extends XmlComponent { constructor(run: XmlComponent) { super('w:sdtContent'); this.root.push(run); } }
/** A form field, which Word calls a content control. */
class FormField extends XmlComponent { constructor(about: XmlComponent, run: XmlComponent) { super('w:sdt'); this.root.push(about, new FieldContent(run)); } }
const quoted = (s: string) => printable(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
function aboutField(e: Entry, id: number): XmlComponent {
  const box = (name: string, code: string) => `<w14:${name} w14:val="${code}" w14:font="MS Gothic"/>`;
  const kind = { text: '<w:text w:multiLine="1"/>', check: `<w14:checkbox><w14:checked w14:val="${e.value ? 1 : 0}"/>${box('checkedState', '2612')}${box('uncheckedState', '2610')}</w14:checkbox>`,
    choice: `<w:dropDownList>${e.options.map((o) => `<w:listItem w:displayText="${quoted(o)}" w:value="${quoted(o)}"/>`).join('')}</w:dropDownList>`,
    date: `<w:date${e.value ? ` w:fullDate="${e.value}T00:00:00Z"` : ''}><w:dateFormat w:val="d MMMM yyyy"/><w:lid w:val="en-GB"/><w:storeMappedDataAs w:val="dateTime"/><w:calendar w:val="gregorian"/></w:date>` }[e.kind];
  const made = ImportedXmlComponent.fromXmlString(`<w:sdtPr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml">${e.label ? `<w:alias w:val="${quoted(e.label)}"/>` : ''}<w:id w:val="${id}"/>${e.value || e.kind === 'check' ? '' : '<w:showingPlcHdr/>'}${kind}</w:sdtPr>`);
  return (made as unknown as { root: XmlComponent[] }).root.at(-1)!;
}
const PROMPTS: Record<EntryKind, string> = { text: 'Enter text', check: '', choice: 'Choose', date: 'Enter a date' };

/** Word keeps the letters of deleted text under another name. */
function asDeleted(run: XmlComponent): XmlComponent { for (const c of (run as unknown as { root: { rootKey?: string }[] }).root) if (c?.rootKey === 'w:t') c.rootKey = 'w:delText'; return run; }

const twips = (pt: number) => Math.round(pt * 20);
const mm = (n: number) => Math.round(n * 56.6929);
const bare = (color: unknown): string | undefined => {
  if (typeof color !== 'string') return undefined;
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.slice(1).toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(color)) return [...color.slice(1)].map((c) => c + c).join('').toUpperCase();
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
  return rgb ? rgb.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase() : undefined;
};
const ALIGN: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = { center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED };
const LEVELS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
const FORMATS: Record<string, (typeof LevelFormat)[keyof typeof LevelFormat]> = { a: LevelFormat.LOWER_LETTER, A: LevelFormat.UPPER_LETTER, i: LevelFormat.LOWER_ROMAN, I: LevelFormat.UPPER_ROMAN };
/** XML cannot hold these characters, and Word refuses a file that contains one. */
const printable = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');

const NUMBERS = { decimal: LevelFormat.DECIMAL, upperRoman: LevelFormat.UPPER_ROMAN, lowerRoman: LevelFormat.LOWER_ROMAN, upperLetter: LevelFormat.UPPER_LETTER, lowerLetter: LevelFormat.LOWER_LETTER };
const withTabs = (s: string): (string | Tab)[] => printable(s).split(/(\t)/).filter(Boolean).map((t) => (t === '\t' ? new Tab() : t));

/** What surrounds a block: the list it is in, how deep, and quote or code formatting. */
interface Around { list?: { reference: string; level: number; chain?: boolean }; depth: number; quote?: boolean; header?: boolean; width: number }

export async function exportDocx({ doc, meta, comments }: DocumentContent, options: ExportOptions): Promise<Uint8Array> {
  const numbering: { reference: string; levels: ILevelsOptions[] }[] = [];
  if (meta.headingNumbers !== 'none') { const { forms, chain } = HEADING_FORMS[meta.headingNumbers]; numbering.push({ reference: 'headings', levels: forms.map((f, i) => ({ level: i, format: NUMBERS[f], text: chain ? forms.slice(0, i + 1).map((_, k) => `%${k + 1}`).join('.') : `%${i + 1}.`, alignment: AlignmentType.LEFT, suffix: LevelSuffix.SPACE, style: { paragraph: { indent: { left: 0, hanging: 0 } } } })) }); }
  const charts: { xml: string; workbook: Uint8Array }[] = []; let formed = false;
  const footnotes: Record<string, { children: Paragraph[] }> = {};
  const pictures = new Map<string, Uint8Array | null>();
  const threads = comments.filter((c) => !c.parent), number = new Map(threads.map((c, i) => [c.id, i]));
  // A comment can cover several pieces of text; Word wants one start and one end for the whole.
  const firstUse = new Set<string>(), lastText = new Map<string, Node>();
  const scan = (n: Node) => { for (const m of n.marks ?? []) if (m.type === 'comment') lastText.set(m.attrs?.id, n); n.content?.forEach(scan); };
  scan(doc);

  const textWidth = (p: PartSettings) => (((paperOf(p)[0] - p.marginLeft - p.marginRight) / 25.4) * 96 - (p.columns - 1) * 48) / p.columns;

  let changes = 10_000; const when = (at: unknown) => { const date = new Date(String(at)); return `${(Number.isNaN(date.getTime()) ? new Date(0) : date).toISOString().slice(0, 19)}Z`; };
  const runOptions = (n: Node, around: Around): Omit<IRunOptions, 'children'> & Record<string, unknown> => {
    const has = (t: string) => n.marks?.find((m) => m.type === t);
    const style = has('textStyle')?.attrs, size = parseFloat(style?.fontSize ?? '');
    const high = bare(has('highlight')?.attrs?.color ?? (has('highlight') ? '#ffff00' : undefined)) ?? bare(style?.backgroundColor);
    return {
      ...(has('bold') || around.header ? { bold: true } : {}), ...(has('italic') ? { italics: true } : {}), ...(has('strike') ? { strike: true } : {}),
      ...(has('underline') ? { underline: {} } : {}), ...(has('subscript') ? { subScript: true } : {}), ...(has('superscript') ? { superScript: true } : {}),
      ...(bare(style?.color) ? { color: bare(style?.color) } : {}), ...(size > 0 ? { size: `${size}pt` as const } : {}),
      ...(has('code') ? { font: 'Courier New' } : style?.fontFamily ? { font: String(style.fontFamily).split(',')[0]!.replace(/["']/g, '').trim() } : {}),
      ...(high ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: high } } : {}),
      ...(has('link') ? { style: 'Hyperlink' } : {}),
      // A PDF shows only the new look.
      ...(has('restyled') && !options.pdf ? { revision: { ...runOptions({ ...n, marks: [...styleBefore(has('restyled')!.attrs?.before), ...n.marks!.filter((m) => m.type === 'link')] }, around), id: changes++, author: printable(String(has('restyled')!.attrs?.author || 'Unknown')), date: when(has('restyled')!.attrs?.at) } } : {}),
    };
  };

   const sources = cited(doc, meta.citationStyle);
  let fields = 0, diagrams = 0;
  const tracked = (n: Node, run: XmlComponent): ParagraphChild => {
    for (const [type, kind] of [['deletion', 'del'], ['insertion', 'ins']] as const) {
      const m = n.marks?.find((x) => x.type === type); if (!m) continue;
      run = new Tracked(kind, changes++, printable(String(m.attrs?.author || 'Unknown')), when(m.attrs?.at), kind === 'del' ? asDeleted(run) : run);
    }
    return run as unknown as ParagraphChild;
  };

  const nos = headingNumbers(doc, meta.headingNumbers), shown = shownIn(doc, meta.headingNumbers), byId = new Map(placesIn(doc, meta.headingNumbers).filter((p) => p.id).map((p) => [p.id, p] as const).reverse()), wanted = new Map<string, Set<string>>(); for (const n of walk(doc)) if (n.type === 'crossRef') { const id = String(n.attrs?.target); wanted.set(id, (wanted.get(id) ?? new Set()).add(showsOf(n.attrs?.shows))); }
  /** A field of Word with what it shows now. One that is stale is worked out again when Word opens the file. */
  const fieldRuns = async (instr: string, words: string, n: Node, around: Around, stale = false): Promise<ParagraphChild[]> => { const run = (text: string) => tracked(n, new TextRun({ ...runOptions(n, around), children: text ? [printable(text)] : [] })), part = (xml: string) => tracked(n, ImportedXmlComponent.fromXmlString(`<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${xml}</w:r>`) as unknown as XmlComponent); return [part(`<w:fldChar w:fldCharType="begin"${stale ? ' w:dirty="true"' : ''}/>`), part(`<w:instrText xml:space="preserve"> ${quoted(instr)} </w:instrText>`), part('<w:fldChar w:fldCharType="separate"/>'), run(words), part('<w:fldChar w:fldCharType="end"/>')]; };
  const inline = async (nodes: Node[] | undefined, around: Around): Promise<ParagraphChild[]> => {
    const before = (nodes ?? []).map((n) => n.text ?? '').join('');
    const out: ParagraphChild[] = [];
    for (const n of nodes ?? []) {
      const ids = (n.marks ?? []).filter((m) => m.type === 'comment' && number.has(m.attrs?.id)).map((m) => m.attrs!.id as string);
      for (const id of ids) if (!firstUse.has(id)) { firstUse.add(id); out.push(new CommentRangeStart(number.get(id)!)); }
      if (n.type === 'text') {
        const children = withTabs((n.text ?? '').replace(/\n/g, ' '));
        const run = tracked(n, new TextRun({ ...runOptions(n, around), children })) as TextRun;
        const href = safeLink(n.marks?.find((m) => m.type === 'link')?.attrs?.href);
        out.push(href ? new ExternalHyperlink({ link: href, children: [run] }) : run);
      } else if (n.type === 'hardBreak') out.push(tracked(n, new TextRun({ break: 1 })));
      else if (n.type === 'field' && choiceOf(n.attrs)) { const all = options.pdf || n.marks?.some((m) => m.type === 'deletion') ? [fieldText(n.attrs)] : ifField(choiceOf(n.attrs)!); for (const x of all) out.push(tracked(n, new TextRun({ ...runOptions(n, around), children: [typeof x === 'string' ? printable(x) : x as unknown as string] }))); }
      else if (n.type === 'field') { const name = printable(String(n.attrs?.name ?? '')); out.push(new MergeField(name, tracked(n, new TextRun({ ...runOptions(n, around), text: `«${name}»` })) as unknown as XmlComponent) as unknown as ParagraphChild); }
      else if (n.type === 'entry') {
        const e = cleanEntry(n.attrs), empty = !e.value && e.kind !== 'check', words = empty ? (options.pdf ? '\u2002'.repeat({ text: 38, date: 18, choice: 18, check: 0 }[e.kind]) : hintOf(e, before) || PROMPTS[e.kind]) : entryText(e), gone = n.marks?.some((m) => m.type === 'deletion');
        const run = new TextRun({ ...runOptions(n, around), ...(empty && !options.pdf ? { color: '767676' } : {}), ...(empty && options.pdf ? { underline: {} } : {}), ...(e.kind === 'check' ? { font: 'MS Gothic' } : {}), children: words.split('\n').flatMap((l, i) => [...(i ? [new TextRun({ break: 1 })] : []), ...withTabs(l)]) as string[] });
        // Fields in a PDF have fonts without letters such as ọ or ŋ, so an answer that was given is ordinary text there.
        out.push(tracked(n, options.pdf && e.kind !== 'check' && !empty ? (gone ? asDeleted(run) : run) : new FormField(aboutField(e, ++fields), gone ? asDeleted(run) : run)));
      }
      else if (n.type === 'citation') { const text = sources.mark(String(n.attrs?.source?.id ?? ''), String(n.attrs?.page ?? '')); if (text) out.push(tracked(n, new TextRun({ ...runOptions(n, around), text: printable(text) }))); }
      else if (n.type === 'equation') { const part = ImportedXmlComponent.fromXmlString(ommlPart(parseMath(String(n.attrs?.source ?? '')).tree, n.attrs?.display === true, options.pdf)) as unknown as { root: XmlComponent[] } & XmlComponent; out.push(tracked(n, part.root.at(-1) as XmlComponent)); }
      else if (n.type === 'counter') {
        const label = cleanLabel(n.attrs?.label), id = `_Ref${n.attrs?.id}`, number = (shown.get(n) ?? '').slice(label.length + 1) || '1', field = await fieldRuns(`SEQ ${label.replace(/ /g, '_')} \\* ARABIC`, number, n, around), words = tracked(n, new TextRun({ ...runOptions(n, around), text: `${printable(label)}\u00a0` })), pointed = isPlaceId(n.attrs?.id) && (wanted.get(n.attrs.id) ?? new Set<string>());
        out.push(...(pointed ? [new Bookmark({ id, children: [words, ...(pointed.has('number') ? [new Bookmark({ id: `${id}n`, children: field })] : field)] })] : [words, ...field]));
        // What the caption says gets a name of its own when something repeats it.
        if (pointed && pointed.has('text')) { const rest = nodes!.slice(nodes!.indexOf(n) + 1), first = rest[0], gap = first?.type === 'text' ? AFTER_NUMBER.exec(first.text!)?.[0] ?? '' : ''; if (gap) out.push(...await inline([{ ...first!, text: gap }], around)); const said = first && gap ? [...(first.text!.length > gap.length ? [{ ...first, text: first.text!.slice(gap.length) }] : []), ...rest.slice(1)] : rest; if (said.length) out.push(new Bookmark({ id: `${id}w`, children: await inline(said, around) })); break; }
      }
      else if (n.type === 'crossRef') {
        const words = shown.get(n) ?? '', shows = showsOf(n.attrs?.shows), place = byId.get(String(n.attrs?.target)), name = place && `_Ref${place.id}${place.kind === 'caption' && shows === 'number' ? 'n' : place.kind === 'caption' && shows === 'text' ? 'w' : ''}`;
        out.push(...(!name ? [tracked(n, new TextRun({ ...runOptions(n, around), text: words }))] : shows === 'page' && options.pdf ? [new PageReference(name, { hyperlink: true })] : await fieldRuns(`${shows === 'page' ? 'PAGEREF' : 'REF'} ${name}${place?.kind === 'heading' && shows === 'number' && place.no ? ' \\r' : ''} \\h`, words, n, around, shows === 'page')));
      }
      else if (n.type === 'indexMark') {
        const at = spots.get(n); if (at === undefined) continue; if (options.pdf) { if (listsWords) out.push(new Bookmark({ id: `_Ix${at}`, children: [] })); continue; }
        for (const x of ['<w:fldChar w:fldCharType="begin"/>', `<w:instrText xml:space="preserve"> ${quoted(markField(indexed[at]!.mark, own.see === 'see' ? 'See' : 'Voir'))} </w:instrText>`, '<w:fldChar w:fldCharType="end"/>']) out.push(tracked(n, raw(`<w:rPr><w:vanish/></w:rPr>${x}`) as unknown as XmlComponent));
      }
      else if (n.type === 'footnote') {
        const id = Object.keys(footnotes).length + 1;
        footnotes[id] = { children: String(n.attrs?.text ?? '').split('\n').map((t) => new Paragraph({ children: [new TextRun({ text: ` ${printable(t)}`, size: '9pt' })] })) };
        out.push(tracked(n, new FootnoteReferenceRun(id)));
      } else if (n.type === 'chart') {
        const words = printable(String(n.attrs?.alt || chartWords(n.attrs?.data)));
        if (isDiagram(n.attrs?.data)) {
          const w = Number(n.attrs?.width) || 560, h = Number(n.attrs?.height) || 320, wide = Math.min(w, around.width), high = (h * wide) / w, id = 80_000 + ++diagrams * 200, made = options.diagram && (await options.diagram(n.attrs!.data, w, h, wide, high, id)); if (!made) { out.push(tracked(n, new TextRun({ text: `[Diagram: ${words}]`, italics: true }))); continue; }
          out.push(tracked(n, (ImportedXmlComponent.fromXmlString(`<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"><mc:Choice Requires="wpg"><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${Math.round(wide * 9525)}" cy="${Math.round(high * 9525)}"/><wp:docPr id="${id}" name="Diagram ${diagrams}" descr="${quoted(words)}">${made.note}</wp:docPr><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${made.graphic}</a:graphic></wp:inline></w:drawing></mc:Choice><mc:Fallback><w:t xml:space="preserve">[${quoted(words)}]</w:t></mc:Fallback></mc:AlternateContent></w:r>`) as unknown as { root: XmlComponent[] }).root.at(-1)!)); continue;
        }
        const made = await options.chart?.(String(n.attrs?.data ?? ''));
        if (!made) { out.push(tracked(n, new TextRun({ text: `[Chart: ${words}]`, italics: true }))); continue; }
        charts.push(made); const wide = Number(n.attrs?.width) || 560, w = Math.min(wide, around.width), emu = (px: number) => Math.round(px * 9525), name = `Chart ${charts.length}`;
        out.push(tracked(n, (ImportedXmlComponent.fromXmlString(`<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${emu(w)}" cy="${emu((Number(n.attrs?.height) || 320) * w / wide)}"/><wp:docPr id="${90_000 + charts.length}" name="${name}" descr="${quoted(words)}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rIdChart${charts.length}"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`) as unknown as { root: XmlComponent[] }).root.at(-1)!));
      } else if (n.type === 'image') {
        const id = String(n.attrs?.asset ?? '');
        if (!pictures.has(id)) pictures.set(id, await options.asset(id));
        const data = pictures.get(id), type = data && imageType(data);
        const kind = type === 'image/png' ? 'png' : type === 'image/jpeg' ? 'jpg' : type === 'image/gif' ? 'gif' : null;
        // Word cannot be relied on to show WebP. The editor turns WebP into PNG when a picture is added.
        if (!data || !kind) { out.push(new TextRun({ text: `[Picture: ${printable(n.attrs?.alt || 'not available')}]`, italics: true })); continue; }
        const [w, h] = imageSize(data) ?? [400, 300];
        const look = cleanPicture(n.attrs), [l, t, r, b] = look.crop ?? [0, 0, 0, 0], seen = (h * (1 - t - b)) / (w * (1 - l - r)), wanted = Number(n.attrs?.width) || w, width = wanted * Math.min(1, isFree(look.side) ? 1 : around.width / roomOf(wanted, wanted * seen, look.turn)[0]); if (look.form) formed = true;
        out.push(tracked(n, new ImageRun({ type: kind, data, transformation: { width: Math.round(width), height: Math.round(width * seen), ...(look.turn ? { rotation: look.turn } : {}), ...(look.flip ? { flip: { horizontal: look.flip.includes('h'), vertical: look.flip.includes('v') } } : {}) }, ...(look.crop ? { crop: { left: l * 100, top: t * 100, right: r * 100, bottom: b * 100 } } : {}), ...(look.line ? { outline: { type: 'solidFill', solidFillType: 'rgb', value: bare(look.line)!, width: Math.round(look.lineWidth * 12700) } as const } : {}),
          // Word counts from the corner of the picture before it was turned.
          ...(isFree(look.side) ? { floating: { horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, offset: Math.round((look.x + (roomOf(width, width * seen, look.turn)[0] - width) / 2) * 9525) }, verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: Math.round((look.y + (roomOf(width, width * seen, look.turn)[1] - width * seen) / 2) * 9525) }, wrap: { type: TextWrappingType.NONE }, behindDocument: look.side === 'behind', layoutInCell: true, allowOverlap: true } } : look.side ? { floating: { horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, align: look.side === 'left' ? HorizontalPositionAlign.LEFT : HorizontalPositionAlign.RIGHT }, verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: 0 }, wrap: { type: TextWrappingType.SQUARE, side: TextWrappingSide.BOTH_SIDES }, margins: { top: 3 * 9525, bottom: 6 * 9525, left: look.side === 'right' ? 15 * 9525 : 0, right: look.side === 'left' ? 15 * 9525 : 0 }, layoutInCell: true, allowOverlap: false } } : {}), altText: { name: look.form ? `Picture ${look.form}` : 'Picture', title: '', description: printable(String(n.attrs?.alt ?? '')) } })));
      }
      for (const id of ids) if (lastText.get(id) === n) { out.push(new CommentRangeEnd(number.get(id)!), new TextRun({ children: [new CommentReference(number.get(id)!)] })); }
    }
    return out;
  };

  // Which ends of paragraphs are new or go. The paragraph behind the end says so; Word notes it at the end itself.
  const borders = new Map<Node, { insertion?: Signed; deletion?: Signed }>();
  if (!options.pdf) {
    const look = (nodes: Node[], before: Node | null): Node | null => {
      for (const n of nodes) {
        if (n.type === 'paragraph' || n.type === 'heading') { const at = before ?? n; for (const [k, name] of [['parted', 'insertion'], ['joins', 'deletion']] as const) { const s = signed(n.attrs?.[k]); if (s) borders.set(at, { ...borders.get(at), [name]: s }); } before = n; }
        else if (/^(listItem|bulletList|orderedList|blockquote)$/.test(n.type)) before = look(n.content ?? [], before);
        else { before = null; if (n.type === 'table') for (const r of n.content ?? []) for (const c of r.content ?? []) look(c.content ?? [], null); }
      }
      return before;
    };
    look(doc.content ?? [], null);
  }
  const by = (s: Signed) => ({ id: changes++, author: printable(s.author || 'Unknown'), date: when(s.at) });
  const paragraphOptions = (n: Node, around: Around): IParagraphOptions => {
    const border = borders.get(n), who = options.pdf ? null : signed(n.attrs?.reshaped), was = who && shapeBefore(n.attrs?.reshaped);
    return {
      ...formOptions(n, around), ...(border ? { run: Object.fromEntries(Object.entries(border).map(([k, s]) => [k, by(s)])) } : {}),
      ...(who && was ? { revision: { ...by(who), ...formOptions(was, around), ...(was.type === 'heading' ? { heading: LEVELS[Number(was.attrs.level) - 1] } : {}) } } : {}),
    } as IParagraphOptions;
  };
  // A picture stays on the page of its caption, and a caption on that of its table.
  const held = new Set<Node>(); for (const n of walk(doc)) n.content?.forEach((c, i, all) => { const next = all[i + 1]; if (next && staysWith(c, next)) held.add(c); });
  const formOptions = (n: Node, around: Around): IParagraphOptions => {
    const a = n.attrs ?? {}, indent = Number(a.indent) || 0, first = Number(a.firstLine) || 0;
    const spacing = {
      ...(typeof a.spaceBefore === 'number' ? { before: twips(a.spaceBefore) } : {}), ...(typeof a.spaceAfter === 'number' ? { after: twips(a.spaceAfter) } : {}),
      ...(typeof a.lineHeight === 'number' ? { line: Math.round(a.lineHeight * 240), lineRule: LineRuleType.AUTO } : {}),
    };
    const lines = frameOf(a.frame), fill = cleanFill(a.fill), stops = stopsOf(a.stops), side = (s: string, space: number) => (lines!.sides.includes(s) ? { style: { solid: BorderStyle.SINGLE, dashed: BorderStyle.DASHED, dotted: BorderStyle.DOTTED, double: BorderStyle.DOUBLE }[lines!.style], size: Math.round(lines!.width * 8), color: lines!.color.slice(1).toUpperCase(), space } : undefined);
    return {
      ...(lines ? { border: { top: side('t', FRAME_GAP.v), bottom: side('b', FRAME_GAP.v), left: side('l', FRAME_GAP.h), right: side('r', FRAME_GAP.h) } as NonNullable<IParagraphOptions['border']> } : {}), ...(fill ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: fill.slice(1).toUpperCase() } } : {}),
      ...(stops.length ? { tabStops: stops.map((s) => ({ position: twips(s.at), type: { l: TabStopType.LEFT, c: TabStopType.CENTER, r: TabStopType.RIGHT, d: TabStopType.DECIMAL }[s.kind], ...(s.leader ? { leader: { '.': LeaderType.DOT, '-': LeaderType.HYPHEN, _: LeaderType.UNDERSCORE }[s.leader] } : {}) })) } : {}),
      ...(ALIGN[a.textAlign] ? { alignment: ALIGN[a.textAlign] } : {}), ...(Object.keys(spacing).length ? { spacing } : {}),
      ...(around.list ? { numbering: { reference: around.list.reference, level: around.list.level } } : around.depth || indent || first || a.indentRight > 0 ? { indent: { left: twips(indent + around.depth * 18), ...(a.indentRight > 0 ? { right: twips(a.indentRight) } : {}), ...(first < 0 ? { hanging: twips(-first) } : first ? { firstLine: twips(first) } : {}) } } : {}),
      ...(counterOf(n) ? { style: 'Caption' } : around.quote ? { style: 'Quote' } : {}), ...(held.has(n) ? { keepNext: true } : {}),
    };
  };

  // The index: every marked place has a name in a PDF, so that its number leads there. In a file for Word it is a field that Word can work out anew.
  const own = OWN_WORDS[writtenIn(doc)], indexed = marksOf(doc), spots = new Map(indexed.map((m, i) => [m.node, i] as const)), listsWords = hasIndex(doc);
  const raw = (xml: string) => ImportedXmlComponent.fromXmlString(`<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${xml}</w:r>`) as unknown as ParagraphChild;
  const indexBlock = (): Paragraph[] => {
    const known = options.pages, groups = indexOf(indexed.map((m) => m.mark), (at) => known?.[at]), out: Paragraph[] = [new Paragraph({ style: 'IndexTitle', children: [new TextRun(own.index)] })], first: ParagraphChild[] = options.pdf ? [] : [raw(`<w:fldChar w:fldCharType="begin"${known ? '' : ' w:dirty="true"'}/>`), raw('<w:instrText xml:space="preserve"> INDEX \\h "A" \\e ", " </w:instrText>'), raw('<w:fldChar w:fldCharType="separate"/>')];
    if (!groups.length) return out; const put = (style: string, children: ParagraphChild[]) => out.push(new Paragraph({ style, ...(style === 'IndexHeading' ? { keepNext: true } : {}), children: [...first.splice(0), ...children] }));
    for (const g of groups) { put('IndexHeading', [new TextRun(printable(g.letter))]); for (const l of g.lines) put(l.under ? 'Index2' : 'Index1', [new TextRun(printable(l.words)), ...l.pages.flatMap((p) => (options.pdf ? [new TextRun(', '), p.page === null ? new PageReference(`_Ix${p.at}`, { hyperlink: true }) : new InternalHyperlink({ anchor: `_Ix${p.at}`, children: [new TextRun(String(p.page))] })] : p.page === null ? [] : [new TextRun(`, ${p.page}`)])), ...l.see.map((s) => new TextRun({ children: [`, ${own.see} ${printable(s)}`] }))]); }
    if (!options.pdf) out.push(new Paragraph({ style: 'Index1', children: [raw('<w:fldChar w:fldCharType="end"/>')] })); return out;
  };

  // LibreOffice counts pages for the reference to a bookmark, but not for the entries of a table of contents.
  const marked = new Map(options.pdf && [...walk(doc)].some((n) => n.type === 'tableOfContents' && !n.attrs?.of) ? [...walk(doc)].filter((n) => n.type === 'heading' && (Number(n.attrs?.level) || 1) <= 3 && plainText(n)).map((n, i) => [n, `_Toc${i + 1}`] as const) : []);
  const listed = [...walk(doc)].flatMap((n) => { const c = counterOf(n); return c ? [{ n, label: cleanLabel(c.attrs?.label), words: printable(plainText({ ...n, content: [{ type: 'text', text: shown.get(c)! }, ...n.content!.slice(n.content!.indexOf(c) + 1)] })) }] : []; }), lists = new Set([...walk(doc)].filter((n) => n.type === 'tableOfContents' && n.attrs?.of).map((n) => cleanLabel(n.attrs!.of))), capped = new Map(options.pdf ? listed.filter((l) => lists.has(l.label)).map((l, i) => [l.n, `_Cap${i + 1}`] as const) : []);
  const line = (words: string, id: string, level: number, around: Around) => new Paragraph({ style: `TOC${level}`, tabStops: [{ type: TabStopType.RIGHT, position: Math.round(around.width * 15), leader: LeaderType.DOT }], children: [new InternalHyperlink({ anchor: id, children: [new TextRun({ children: [printable(words), new Tab()] }), new PageReference(id, { hyperlink: true })] })] });
  /** The words of a paragraph, with a name around them for each list and reference that leads there. */
  const named = async (n: Node, around: Around): Promise<ParagraphChild[]> => { let c = await inline(n.content, around); for (const id of [marked.get(n), capped.get(n), n.type === 'heading' && isPlaceId(n.attrs?.ref) && wanted.has(n.attrs.ref) && byId.get(n.attrs.ref)?.text === plainText(n) ? `_Ref${n.attrs.ref}` : undefined]) if (id) c = [new Bookmark({ id, children: c })]; return c; };
  const blocks = async (nodes: Node[] | undefined, around: Around): Promise<(Paragraph | Table | TableOfContents)[]> => {
    const out: (Paragraph | Table | TableOfContents)[] = [];
    for (const n of nodes ?? []) switch (n.type) {
      case 'paragraph': {
        // LibreOffice misplaces the words of a diagram that is not on the first line of its paragraph, so in a PDF it gets one of its own.
        const inside = n.content ?? [], mine = options.pdf ? inside.filter((c) => c.type === 'chart' && isDiagram(c.attrs?.data)) : []; if (mine.length && inside.length > 1 && inside.reduce((s, c) => s + (c.text ? c.text.length * 6 : c.type === 'hardBreak' ? around.width : Number(c.attrs?.width) || 0), 0) > around.width) {
          const rows: Node[][] = [[]]; for (const c of inside) { if (mine.includes(c)) rows.push([c], []); else if (rows.at(-1)!.length || c.type !== 'hardBreak') rows.at(-1)!.push(c); } const full = rows.filter((r) => r.length); for (const [i, r] of full.entries()) out.push(...await blocks([{ ...n, attrs: { ...n.attrs, drop: null, ...(i < full.length - 1 ? { spaceAfter: 0 } : {}) }, content: r }], around)); break;
        }
        // Word keeps a large first letter in a frame of its own before the paragraph.
        const lines = dropOf(n), first = n.content?.[0], letter = lines && !around.list && first?.type === 'text' && !first.marks?.some((m) => /^(insertion|deletion|comment|link)$/.test(m.type)) ? FIRST_LETTER.exec(first.text!)?.[0] : undefined;
        if (letter) {
          const size = (parseFloat(String(first!.marks?.find((m) => m.type === 'textStyle')?.attrs?.fontSize ?? '')) || meta.fontSize), step = size * 1.22 * (typeof n.attrs?.lineHeight === 'number' ? n.attrs.lineHeight : PARAGRAPH.line), big = Math.round(((lines! - 1) * step + size * 0.64) / 0.64), rest = first!.text!.slice(letter.length);
          out.push(new Paragraph({ keepNext: true, frame: { type: 'absolute', position: { x: 0, y: 0 }, dropCap: DropCapType.DROP, lines: lines!, wrap: FrameWrap.AROUND, space: { horizontal: 80, vertical: 0 }, anchor: { horizontal: FrameAnchorType.TEXT, vertical: FrameAnchorType.TEXT } }, spacing: { before: 0, after: 0, line: twips(lines! * step), lineRule: LineRuleType.EXACT }, children: [new TextRun({ ...runOptions(first!, around), size: `${big}pt`, text: printable(letter) })] }));
          const left: Node = { ...n, content: [...(rest ? [{ ...first!, text: rest }] : []), ...n.content!.slice(1)] }; out.push(new Paragraph({ ...paragraphOptions(n, around), children: await inline(left.content, around) })); break;
        }
        out.push(new Paragraph({ ...paragraphOptions(n, around), children: await named(n, around) })); break;
      }
      case 'heading': out.push(new Paragraph({ ...paragraphOptions(n, around), ...(meta.headingNumbers === 'none' ? {} : nos.has(n) ? { numbering: { reference: 'headings', level: (Number(n.attrs?.level) || 1) - 1 } } : { numbering: false as const }), heading: LEVELS[(Number(n.attrs?.level) || 1) - 1], children: await named(n, around) })); break;
      case 'blockquote': out.push(...await blocks(n.content, { ...around, quote: true })); break;
      case 'codeBlock':
        for (const line of (n.content ?? []).map((c) => c.text ?? '').join('').split('\n')) out.push(new Paragraph({ style: 'Code', children: [new TextRun({ children: withTabs(line) })] }));
        break;
      case 'horizontalRule': out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'A0AEC0', space: 1 } }, children: [] })); break;
      // Only between the main paragraphs does the end of a part count; elsewhere, as in a table, it is a new page.
      case 'pageBreak': case 'sectionBreak': out.push(new Paragraph({ spacing: { before: 0, after: 0 }, children: [new PageBreak()] })); break;
      case 'tableOfContents':
        if (n.attrs?.of) {
          const label = cleanLabel(n.attrs.of), mine = listed.filter((l) => l.label === label); if (options.pdf) for (const l of mine) out.push(line(l.words, capped.get(l.n)!, 1, around));
          else out.push(new TableOfContents('', { hyperlink: true, captionLabelIncludingNumbers: label.replace(/ /g, '_'), cachedEntries: mine.map((l) => ({ title: l.words, level: 1 })) })); break;
        }
        out.push(new Paragraph({ style: 'TOCHeading', children: [new TextRun(own.contents)] }));
        if (options.pdf) { for (const [h, id] of marked) out.push(line(`${nos.has(h) ? `${nos.get(h)} ` : ''}${plainText(h)}`, id, Number(h.attrs?.level) || 1, around)); break; }
        out.push(new TableOfContents('Contents', { hyperlink: true, headingStyleRange: '1-3', cachedEntries: outline(doc, meta.headingNumbers).filter((h) => h.level <= 3).map((h) => ({ title: printable(h.number ? `${h.number} ${h.text}` : h.text), level: h.level })) }));
        break;
      case 'wordIndex': out.push(...indexBlock()); break;
      case 'bibliography': for (const e of sources.entries) out.push(new Paragraph({ indent: { left: 480, hanging: 480 }, children: e.runs.map((r) => new TextRun({ text: printable(r.text), italics: r.italic })) })); break;
      case 'bulletList': case 'orderedList': {
        const level = around.list ? around.list.level + 1 : 0, depth = Math.min(level, 8);
        const ordered = n.type === 'orderedList', type = n.attrs?.type as string | null, chain = ordered && (!!around.list?.chain || n.attrs?.chain === true), goesOn = chain && !!around.list?.chain;
        const reference = goesOn ? around.list!.reference : `list${numbering.length + 1}`, close = closeOf(n.attrs?.close), sign = bulletOf(n.attrs?.sign);
        // Each list gets its own definition, so that numbering starts where the editor shows it starting.
        if (!goesOn) numbering.push({ reference, levels: Array.from({ length: 9 }, (_, i): ILevelsOptions => ({
          level: i, format: ordered ? FORMATS[chain ? '' : type ?? ''] ?? LevelFormat.DECIMAL : LevelFormat.BULLET, text: chain ? `${Array.from({ length: i + 1 }, (_, k) => `%${k + 1}`).join('.')}.` : ordered ? `${close === '()' ? '(' : ''}%${i + 1}${close ? ')' : '.'}` : sign ?? ['•', '◦', '▪'][i % 3]!,
          start: ordered && i === depth ? Number(n.attrs?.start) || 1 : 1, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 + i * 360, hanging: chain ? 360 + i * 180 : 360 } } },
        })) });
        for (const item of n.content ?? []) {
          const [first, ...rest] = item.content ?? [];
          if (first && first.type !== 'paragraph') out.push(new Paragraph({ numbering: { reference, level: depth }, children: [] }));
          for (const c of first ? [first] : []) out.push(...await blocks([c], { ...around, list: { reference, level: depth, chain } }));
          for (const c of rest) out.push(...await blocks([c], /List$/.test(c.type) ? { ...around, list: { reference, level: depth, chain } } : { ...around, list: undefined, depth: depth + 2 }));
        }
        break;
      }
      case 'table': out.push(await table(n, around)); break;
      case 'textBox': out.push(await textBox(n, around)); break;
    }
    return out;
  };

  /** A box is a table of one cell in Word. Unlike a drawn text box it grows with its words in every program, and text runs past it just the same. */
  const textBox = async (n: Node, around: Around): Promise<Table> => {
    const a = cleanBox(n.attrs), full = a.side === 'full', width = full ? around.width : (around.width * a.width) / 100, size = Math.round(width * 15), children = await blocks(n.content, { depth: 0, width: Math.max(20, width - 24) }), edge = a.line ? { style: BorderStyle.SINGLE, size: 8, color: bare(a.line)! } : { style: BorderStyle.NONE, size: 0, color: 'auto' };
    if (!(children.at(-1) instanceof Paragraph)) children.push(new Paragraph({}));
    return new Table({
      style: BOX_STYLE, columnWidths: [size], layout: TableLayoutType.FIXED, width: { size, type: WidthType.DXA }, borders: { top: edge, bottom: edge, left: edge, right: edge }, margins: { top: 100, bottom: 60, left: 160, right: 160 },
      float: { horizontalAnchor: TableAnchorType.TEXT, verticalAnchor: TableAnchorType.TEXT, relativeHorizontalPosition: a.side === 'right' ? RelativeHorizontalPosition.RIGHT : RelativeHorizontalPosition.LEFT, absoluteVerticalPosition: 1, topFromText: 0, bottomFromText: 160, leftFromText: a.side === 'right' ? 220 : 0, rightFromText: a.side === 'left' ? 220 : 0 },
      rows: [new TableRow({ cantSplit: true, children: [new TableCell({ children: children as (Paragraph | Table)[], width: { size, type: WidthType.DXA }, ...(a.fill ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: bare(a.fill)! } } : {}) })] })],
    });
  };

  const table = async (t: Node, around: Around): Promise<Table> => {
    const count = Math.max(1, ...(t.content ?? []).slice(0, 1).map((r) => (r.content ?? []).reduce((s, c) => s + (Number(c.attrs?.colspan) || 1), 0)));
    const widths: number[] = Array(count).fill(0);
    for (const row of t.content ?? []) {
      let col = 0;
      for (const c of row.content ?? []) {
        const span = Number(c.attrs?.colspan) || 1;
        if (Array.isArray(c.attrs?.colwidth) && row === t.content![0]) c.attrs.colwidth.forEach((w: number, i: number) => { if (w) widths[col + i] = w; });
        col += span;
      }
    }
    const known = widths.reduce((s, w) => s + w, 0), empty = widths.filter((w) => !w).length;
    const share = empty ? Math.max(40, (around.width - known) / empty) : 0;
    let final = widths.map((w) => w || share);
    const total = final.reduce((s, w) => s + w, 0);
    if (total > around.width) final = final.map((w) => (w * around.width) / total);
    const twip = final.map((w) => Math.round(w * 15));
    const line = t.attrs?.borders === false ? { style: BorderStyle.NONE, size: 0, color: 'auto' } : { style: BorderStyle.SINGLE, size: 4, color: 'A0AEC0' };

    const rows: TableRow[] = [];
    const occupied: number[] = Array(count).fill(0); // how many more rows a cell above covers, per column
    for (const row of t.content ?? []) {
      let col = 0;
      const cells: TableCell[] = [];
      for (const c of row.content ?? []) {
        while (occupied[col]) { occupied[col]!--; col++; }
        const span = Number(c.attrs?.colspan) || 1, down = Number(c.attrs?.rowspan) || 1, fill = bare(c.attrs?.background);
        const width = final.slice(col, col + span).reduce((s, w) => s + w, 0);
        const children = await blocks(c.content, { depth: 0, width: Math.max(20, width - 16), header: c.type === 'tableHeader' });
        if (!(children.at(-1) instanceof Paragraph)) children.push(new Paragraph({}));
        const comes = signed(c.attrs?.added), goes = signed(c.attrs?.gone);
        cells.push(new TableCell({ ...(comes ? { insertion: by(comes) } : {}), ...(goes ? { deletion: by(goes) } : {}), children: children as (Paragraph | Table)[], columnSpan: span, rowSpan: down, width: { size: Math.round(width * 15), type: WidthType.DXA }, verticalAlign: VerticalAlignTable.TOP, ...(fill ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill } } : {}) }));
        for (let i = 0; i < span; i++) occupied[col + i] = down - 1;
        col += span;
      }
      for (; col < count; col++) if (occupied[col]) occupied[col]!--;
      const added = signed(row.attrs?.added), gone = signed(row.attrs?.gone);
      rows.push(new TableRow({ ...(added ? { insertion: by(added) } : {}), ...(gone ? { deletion: by(gone) } : {}), children: cells, tableHeader: !!row.content?.length && row.content.every((c) => c.type === 'tableHeader'), cantSplit: true }));
    }
    return new Table({
      rows, columnWidths: twip, layout: TableLayoutType.FIXED, width: { size: twip.reduce((s, w) => s + w, 0), type: WidthType.DXA },
      borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line }, margins: { top: 40, bottom: 40, left: 100, right: 100 },
    });
  };

  const parts = partsOf(doc, meta), sections: ISectionOptions[] = [];
  const look = { size: `${meta.edgeSize}pt` as const, color: meta.edgeColor.slice(1).toUpperCase(), ...(meta.edgeBold ? { bold: true } : {}), ...(meta.edgeItalic ? { italics: true } : {}) }, today = new Date().toISOString().slice(0, 10);
  const logoData = meta.logo ? await options.asset(meta.logo) : null, logoType = logoData && imageType(logoData), logoKind = logoType === 'image/png' ? 'png' : logoType === 'image/jpeg' ? 'jpg' : logoType === 'image/gif' ? 'gif' : null;
  const logo = (margin: number): ParagraphChild[] => { if (!logoData || !logoKind) return meta.logo ? [] : [new TextRun({ ...look, text: LOGO })]; const [w, h] = imageSize(logoData) ?? [100, 100], high = (logoHeight(meta.logoHeight, margin) / 25.4) * 96; return [new ImageRun({ type: logoKind, data: logoData, transformation: { width: Math.round((high * w) / h), height: Math.round(high) }, altText: { name: 'Logo', title: '', description: '' } })]; };
  /** With a picture in it, a header begins as high as the picture needs. */
  const away = (p: PartSettings, foot: boolean) => { const margin = foot ? p.marginBottom : p.marginTop, usual = Math.min(12.5, margin / 2); return mm(logoData && EDGE_KEYS.some((k) => /footer/i.test(k) === foot && p[k].includes(LOGO)) ? Math.min(usual, (margin - logoHeight(meta.logoHeight, margin)) / 2) : usual); };
  const edge = (p: PartSettings, zones: Zones, side: 'top' | 'bottom', before: ParagraphChild[] = []) => {
    const runs = (s: string) => edgePieces(s).flatMap((x): ParagraphChild | ParagraphChild[] => ('text' in x ? new TextRun({ ...look, text: printable(x.text) }) : x.field === 'logo' ? logo(side === 'top' ? p.marginTop : p.marginBottom) : x.field === 'page' ? new TextRun({ ...look, children: [PageNumber.CURRENT] }) : x.field === 'pages' ? new TextRun({ ...look, children: [PageNumber.TOTAL_PAGES] }) : new SimpleField(x.field === 'title' ? 'TITLE' : 'DATE \\@ "d MMMM yyyy"', { ...look, text: x.field === 'title' ? printable(meta.title) : today })));
    const last = zones.findLastIndex(Boolean), width = twips(((paperOf(p)[0] - p.marginLeft - p.marginRight) / 25.4) * 72), some = last >= 0;
    return new Paragraph({ spacing: { after: 0 }, ...(last > 0 ? { tabStops: [{ type: TabStopType.CENTER, position: Math.round(width / 2) }, { type: TabStopType.RIGHT, position: Math.round(width) }] } : {}), ...(meta.edgeLine && some ? { border: { [side === 'top' ? 'bottom' : 'top']: { style: BorderStyle.SINGLE, size: 4, space: 4, color: 'A0AEC0' } } } : {}), children: [...before, ...zones.slice(0, last + 1).flatMap((z, i) => [...(i ? [new TextRun({ ...look, children: [new Tab()] })] : []), ...runs(z)])] });
  };
  // Word repeats the last part's header where a part has none, so an empty one is written.
  const even: boolean = parts.some((p) => p.settings.evenOwn), any = (...keys: (keyof PartSettings)[]) => parts.some((p) => keys.some((k) => p.settings[k])), firsts = any('firstOwn');
  const heads = !!meta.watermark.trim() || !!meta.watermarkPicture || any('header', 'firstHeader', 'evenHeader') || firsts || even, feet = heads || any('footer', 'firstFooter', 'evenFooter') || parts.some((p) => p.settings.pageNumbers !== 'none');
  /** A watermark as Word writes it itself: big letters drawn behind the text, held by the header. */
  const behindData = meta.watermarkPicture ? await options.asset(meta.watermarkPicture) : null, behindType = behindData && imageType(behindData), behindKind = behindType === 'image/png' ? 'png' : behindType === 'image/jpeg' ? 'jpg' : behindType === 'image/gif' ? 'gif' : null;
  /** The same with a picture, as Word writes it too. */
  const pictured = (p: PartSettings): ParagraphChild[] => {
    if (!behindData || !behindKind) return []; const [w, h] = paperOf(p), [pw, ph] = imageSize(behindData) ?? [100, 100], s = pictureMark(pw / ph || 1, w - p.marginLeft - p.marginRight, h - p.marginTop - p.marginBottom, [w, h], meta.watermarkWide), pt = (v: number) => `${Math.round((v / 25.4) * 720) / 10}pt`, id = 2050 + ++marks, name = `watermark.${behindKind}`, shown = { type: behindKind, data: behindData as Uint8Array<ArrayBuffer>, fileName: name, transformation: { pixels: { x: pw, y: ph }, emus: { x: pw * 9525, y: ph * 9525 } } } as const;
    // LibreOffice fades a washed out picture more than Word does. For a PDF it gets numbers that leave three tenths of the picture, so that paper and screen are the same.
    if (options.pdf) { const emu = (v: number) => Math.round(v * 36000), size = `cx="${emu(s.w)}" cy="${emu(s.h)}"`; return [new Shown(ImportedXmlComponent.fromXmlString(`<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:drawing><wp:anchor xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" behindDoc="1" locked="0" layoutInCell="0" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="margin"><wp:align>center</wp:align></wp:positionH><wp:positionV relativeFrom="margin"><wp:align>center</wp:align></wp:positionV><wp:extent ${size}/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="WordPictureWatermark${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="Watermark"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId{${name}}">${meta.watermarkPale ? '<a:lum bright="53000" contrast="-70000"/>' : ''}</a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`) as ImportedXmlComponent, shown) as unknown as ParagraphChild]; }
    return [new Shown(ImportedXmlComponent.fromXmlString(`<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:pict><v:shapetype xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype><v:shape xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" id="WordPictureWatermark${id}" o:spid="_x0000_s${id}" type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;width:${pt(s.w)};height:${pt(s.h)};z-index:-251658752;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f"><v:imagedata xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId{${name}}" o:title="Watermark"${meta.watermarkPale ? ' gain="19661f" blacklevel="22938f"' : ''}/></v:shape></w:pict></w:r>`) as ImportedXmlComponent, shown) as unknown as ParagraphChild];
  };
  let marks = 0; const markOf = (p: PartSettings): ParagraphChild[] => {
    if (meta.watermarkPicture) return pictured(p);
    const text = meta.watermark.trim(); if (!text) return []; const [w, h] = paperOf(p), s = watermarkSize(text, w - p.marginLeft - p.marginRight, h - p.marginTop - p.marginBottom, meta.watermarkFlat), pt = (v: number) => `${Math.round((v / 25.4) * 720) / 10}pt`, id = 2050 + ++marks;
    return [ImportedXmlComponent.fromXmlString(`<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:pict><v:shapetype xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e"><v:formulas><v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/><v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/><v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/></v:formulas><v:path textpathok="t" o:connecttype="custom" o:connectlocs="@9,0;@10,10800;@11,21600;@12,10800" o:connectangles="270,180,90,0"/><v:textpath on="t" fitshape="t"/></v:shapetype><v:shape xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" id="PowerPlusWaterMarkObject${id}" o:spid="_x0000_s${id}" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:${pt(s.w)};height:${pt(s.h)};${meta.watermarkFlat ? '' : 'rotation:315;'}z-index:-251658752;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f" fillcolor="${meta.watermarkColor}" stroked="f"><v:fill opacity=".5"/><v:textpath style="font-family:&#34;Calibri&#34;;font-size:1pt" string="${quoted(text)}"/></v:shape></w:pict></w:r>`) as unknown as ParagraphChild];
  };
  const frame = meta.pageBorder === 'none' ? null : { style: { single: BorderStyle.SINGLE, thick: BorderStyle.SINGLE, double: BorderStyle.DOUBLE, dashed: BorderStyle.DASHED, dotted: BorderStyle.DOTTED }[meta.pageBorder], size: { single: 8, thick: 24, double: 6, dashed: 12, dotted: 16 }[meta.pageBorder], space: 24, color: bare(meta.pageBorderColor)! };
  const top = (p: PartSettings, words: string) => new Header({ children: [edge(p, zonesOf(words), 'top', markOf(p))] }), bottom = (p: PartSettings, words: string, where: PartSettings['pageNumbers']) => new Footer({ children: [edge(p, footZones(words, where, p.pageTotal), 'bottom')] });
  for (const { settings: p, here, content } of parts) {
    const children = await blocks(content, { depth: 0, width: textWidth(p) }), [shortSide, longSide] = PAGE_MM[p.pageSize]; if (children.at(-1) instanceof Table) children.push(new Paragraph({})); if (options.ask && content === parts.at(-1)!.content) indexed.forEach((_, i) => children.push(new Paragraph({ pageBreakBefore: !i, children: [new TextRun(`#${i}=`), new PageReference(`_Ix${i}`), new TextRun(';')] })));
    sections.push({
      properties: { ...(sections.length ? { type: here ? SectionType.CONTINUOUS : SectionType.NEXT_PAGE } : {}), page: {
        // The library swaps width and height itself for landscape pages.
        size: { width: mm(shortSide), height: mm(longSide), orientation: p.landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
        margin: { top: mm(p.marginTop), right: mm(p.marginRight), bottom: mm(p.marginBottom), left: mm(p.marginLeft), header: away(p, false), footer: away(p, true) },
        ...(frame ? { borders: { pageBorders: { display: PageBorderDisplay.ALL_PAGES, offsetFrom: PageBorderOffsetFrom.PAGE, zOrder: PageBorderZOrder.FRONT }, pageBorderTop: frame, pageBorderLeft: frame, pageBorderBottom: frame, pageBorderRight: frame } } : {}),
        ...(p.pageFrom !== null ? { pageNumbers: { start: p.pageFrom } } : {}),
      }, ...(meta.lineNumbers !== 'none' ? { lineNumbers: { countBy: meta.lineEvery, restart: meta.lineNumbers === 'page' ? LineNumberRestartFormat.NEW_PAGE : LineNumberRestartFormat.CONTINUOUS } } : {}), ...(p.firstOwn ? { titlePage: true } : {}), ...(p.columns > 1 ? { column: { count: p.columns, space: 720, equalWidth: true } } : {}) },
      ...(heads ? { headers: { default: top(p, p.header), ...(firsts ? { first: top(p, p.firstOwn ? p.firstHeader : p.header) } : {}), ...(even ? { even: top(p, p.evenOwn ? p.evenHeader : p.header) } : {}) } } : {}),
      ...(feet ? { footers: { default: bottom(p, p.footer, p.pageNumbers), ...(firsts ? { first: p.firstOwn ? bottom(p, p.firstFooter, p.firstNumber ? p.pageNumbers : 'none') : bottom(p, p.footer, p.pageNumbers) } : {}), ...(even ? { even: p.evenOwn ? bottom(p, p.evenFooter, otherSide(p.pageNumbers)) : bottom(p, p.footer, p.pageNumbers) } : {}) } } : {}),
      children,
    });
  }
  const replies = (id: string) => comments.filter((c) => c.parent === id);

  const file = new Document({
    evenAndOddHeaderAndFooters: even,
    title: printable(meta.title), creator: options.author ?? 'Baobab Office', lastModifiedBy: options.author ?? 'Baobab Office', description: '',
    features: { updateFields: false, trackRevisions: meta.tracking },
    styles: {
      default: {
        document: { run: { font: meta.font, size: `${meta.fontSize}pt` }, paragraph: { spacing: { after: twips(PARAGRAPH.after), line: Math.round(PARAGRAPH.line * 240), lineRule: LineRuleType.AUTO } } },
        ...Object.fromEntries(HEADINGS.map((h, i) => [`heading${i + 1}`, {
          run: { bold: true, italics: h.italic, color: bare(h.color), size: `${h.size}pt`, font: meta.font }, paragraph: { spacing: { before: twips(h.before), after: twips(h.after) }, keepNext: true },
        }])),
      },
      paragraphStyles: [
        { id: 'Quote', name: 'Quote', basedOn: 'Normal', quickFormat: true, run: { italics: true, color: '4A5568' }, paragraph: { indent: { left: 480 }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: '2E8B57', space: 10 } } } },
        { id: 'Code', name: 'Code', basedOn: 'Normal', quickFormat: true, run: { font: 'Courier New', size: '9.5pt' }, paragraph: { spacing: { before: 0, after: 0, line: 240 }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' } } },
        { id: 'Caption', name: 'caption', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { italics: true, color: CAPTION.color.slice(1), size: `${CAPTION.size}pt` } },
        { id: 'TOCHeading', name: 'TOC Heading', basedOn: 'Normal', run: { bold: true }, paragraph: { spacing: { after: 60 }, keepNext: true } },
        ...[1, 2, 3].map((n) => ({ id: `TOC${n}`, name: `toc ${n}`, basedOn: 'Normal', paragraph: { spacing: { after: 60 }, indent: { left: (n - 1) * 240 } } })),
        { id: 'IndexTitle', name: 'Index Title', basedOn: 'TOCHeading' }, { id: 'IndexHeading', name: 'index heading', basedOn: 'Normal', run: { bold: true }, paragraph: { spacing: { before: 120, after: 20 }, keepNext: true } },
        ...[1, 2].map((n) => ({ id: `Index${n}`, name: `index ${n}`, basedOn: 'Normal', paragraph: { spacing: { after: 20 }, indent: { left: n * 240, hanging: 240 } } })),
      ],
    },
    numbering: { config: numbering }, footnotes,
    ...(threads.length ? { comments: { children: threads.map((c, i) => ({ id: i, author: printable(c.author), date: new Date(c.at), initials: c.author.slice(0, 2).toUpperCase(), children: [c.text, ...replies(c.id).map((r) => `${r.author}: ${r.text}`)].flatMap((t) => t.split('\n')).map((t) => new Paragraph({ children: [new TextRun(printable(t))] })) })) } } : {}),
    sections,
  });
  const bytes = new Uint8Array(await Packer.toArrayBuffer(file)), locked = meta.fillOnly && !options.pdf; const counted = nos.size > 0; if (!locked && !charts.length && !counted && !formed) return bytes;
  const files = unzipSync(bytes), change = (at: string, from: string, to: string) => { files[at] = strToU8(strFromU8(files[at]!).replace(from, () => to)); };
  // The library has no way to say that only the form may be filled in, and none to hold charts.
  if (locked) change('word/settings.xml', '<w:defaultTabStop', '<w:documentProtection w:edit="forms" w:enforcement="1"/><w:defaultTabStop');
  // The numbers belong to the styles as well, so that a heading somebody adds in Word counts too.
  if (counted) {
    const doc = strFromU8(files['word/document.xml']!), id = /<w:pStyle w:val="Heading\d"\/>.*?<w:numId w:val="([1-9]\d*)"\/>/.exec(doc)?.[1], num = strFromU8(files['word/numbering.xml']!), at = id && new RegExp(`<w:num w:numId="${id}"[^>]*>.*?<w:abstractNumId w:val="(\\d+)"/>`).exec(num)?.[1], from = at ? num.indexOf(`<w:abstractNum w:abstractNumId="${at}"`) : -1;
    if (id && from >= 0) {
      const to = num.indexOf('</w:abstractNum>', from); let level = 0; files['word/numbering.xml'] = strToU8(num.slice(0, from) + num.slice(from, to).replace(/<w:numFmt [^>]*\/>/g, (m) => { level++; return level <= 6 ? `${m}<w:pStyle w:val="Heading${level}"/>` : m; }) + num.slice(to));
      files['word/styles.xml'] = strToU8(strFromU8(files['word/styles.xml']!).replace(/(<w:style [^>]*w:styleId="Heading([1-6])"[^>]*>.*?<w:pPr>)(.*?)(<\/w:pPr>)/g, (_, a: string, n: string, held: string, z: string) => { const put = `<w:numPr><w:ilvl w:val="${Number(n) - 1}"/><w:numId w:val="${id}"/></w:numPr>`, after = /<w:(spacing|ind|jc|outlineLvl)\b/.exec(held); return a + (after ? held.slice(0, after.index) + put + held.slice(after.index) : held + put) + z; }));
    }
  }
  // Nor can it give a picture another outline than a square one.
  if (formed) files['word/document.xml'] = strToU8(strFromU8(files['word/document.xml']!).replace(/<w:drawing>(?:(?!<\/w:drawing>).)*? name="Picture (round|oval)"(?:(?!<\/w:drawing>).)*<\/w:drawing>/gs, (d, f: string) => d.replace('prst="rect"', `prst="${f === 'oval' ? 'ellipse' : 'roundRect'}"`)));
  if (charts.length) {
    const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', KIND = 'application/vnd.openxmlformats-officedocument';
    charts.forEach(({ xml, workbook }, i) => { files[`word/charts/chart${i + 1}.xml`] = strToU8(HEAD + xml); files[`word/embeddings/chart${i + 1}.xlsx`] = new Uint8Array(workbook); files[`word/charts/_rels/chart${i + 1}.xml.rels`] = strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/package" Target="../embeddings/chart${i + 1}.xlsx"/></Relationships>`); });
    change('word/_rels/document.xml.rels', '</Relationships>', `${charts.map((_, i) => `<Relationship Id="rIdChart${i + 1}" Type="${REL}/chart" Target="charts/chart${i + 1}.xml"/>`).join('')}</Relationships>`);
    change('[Content_Types].xml', '</Types>', `<Default Extension="xlsx" ContentType="${KIND}.spreadsheetml.sheet"/>${charts.map((_, i) => `<Override PartName="/word/charts/chart${i + 1}.xml" ContentType="${KIND}.drawingml.chart+xml"/>`).join('')}</Types>`);
  }
  return zipSync(files, { level: 6 });
}
