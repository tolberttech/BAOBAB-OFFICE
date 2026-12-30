/**
 * DOCX → Baobab document. Runs in the browser (so importing works offline) and on the server.
 *
 * Whatever cannot be represented is reported in `warnings`, so the person can decide before relying on the result.
 * The caller keeps the original file, so nothing is ever truly lost.
 */
import { lookIn } from './picturexml.ts';
import { pictureAttrs, roomOf, type PictureLook } from '../picture.ts';
import { bulletOf, HEADING_FORMS, type HeadingNumbers } from '../lists.ts';
import { cleanStops, frameText } from '../frame.ts';
import { unzipSync, strFromU8 } from 'fflate';
import { readMark, cleanLabel, newPlaceId, type Shows, BOX_STYLE, chartWords, plainText, walk, cleanBox, type BoxAttrs, numberPlace, otherSide, type Zones, zonesText, shapeKey, shapeOf, sign, styleKey, type Choice, choiceOf, cleanEntry, cleanFont, isDay, cleanMeta, DEFAULT_META, HEADINGS, imageType, PARAGRAPH, paperOf, partOf, type PartSettings, safeLink, sha256Hex, type Comment, type DocumentContent, type Mark, type Meta, type Node } from '../index.ts';
import { all, child, find, findAll, parseXml, textOf, val, type El } from './xml.ts';
import { readOmml } from './omml.ts';
import { mathSource } from '../math.ts';

export interface ImportWarning { code: string; message: string; count: number }
export interface ImportResult extends DocumentContent { assets: Map<string, Uint8Array>; warnings: ImportWarning[] }
export class DocxError extends Error {}

const mergeName = (instr: string) => { const m = /^\s*MERGEFIELD\s+(?:"([^"]+)"|(\S+))/i.exec(instr); return m ? (m[1] ?? m[2]!).slice(0, 100) : null; };
/** An IF field about a column, with that column written as {Name}. Other IF fields keep what they show. */
function ifChoice(instr: string): Choice | null {
  const word = String.raw`(?:"((?:[^"\\]|\\.)*)"|([^\s"]+))`, m = new RegExp(String.raw`^\s*IF\s+"?\{([^{}]+)\}"?\s*(=|<>|>|<)\s*${word}\s+${word}(?:\s+${word})?\s*(?:\\\*\s*\w+\s*)*$`, 'is').exec(instr); if (!m) return null;
  const s = (i: number) => (m[i] ?? m[i + 1] ?? '').replace(/\\(.)/gs, '$1'), value = s(3), sign = m[2]!, part = /^\*([^*?]+)\*$/.exec(value); if (/\{/.test(value) || (part && sign !== '=') || (!part && /[*?]/.test(value))) return null;
  return choiceOf({ name: m[1], test: part ? 'has' : sign === '=' ? (value ? 'is' : 'empty') : sign === '<>' ? (value ? 'not' : 'filled') : sign === '>' ? 'more' : 'less', value: part ? part[1] : value, yes: s(5), no: s(7) });
}
const LIMIT_BYTES = 200 * 1024 * 1024, LIMIT_ENTRIES = 5000;

const WARNINGS = {
  tracked: 'Tracked changes to single cells and columns of tables were accepted. Other changes are still marked.',
  textbox: 'Text boxes stand at the side of the text or across it, not exactly where they were.',
  chart: 'Some charts and diagrams could not be brought in.',
  scales: 'Charts with two scales, or of several kinds at once, became one chart for each.',
  chartStyle: 'Charts keep their numbers, kind and colours, but not their fonts, effects and the colours of single columns.',
  picture: 'Some pictures use a format browsers cannot show (such as EMF or WMF) and were left out.',
  floating: 'Pictures that stood freely on the page now stand in the text or at its side.',
  equation: 'Some signs or frames in equations were left out.',
  columns: 'Some parts had more than three newspaper-style columns. They now have three.',
  endnote: 'Endnotes became footnotes.',
  noteStyle: 'Formatting inside footnotes was removed.',
  numbering: 'Custom list numbering was simplified.',
  headingNumbers: 'Automatic heading numbers were simplified.',
  headerFooter: 'Headers and footers keep their words, one picture and one look for all of them, but not tables, drawings and further pictures.',
  form: 'Some form fields became plain text.',
  embedded: 'Embedded files were left out.',
} as const;
type WarningCode = keyof typeof WARNINGS;

interface RunProps { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string | null; size?: number; font?: string; highlight?: string | null; background?: string | null; script?: 'sub' | 'super' | null; caps?: boolean; hidden?: boolean }
interface ParaProps { align?: string; before?: number; after?: number; line?: number; indent?: number; indentRight?: number; firstLine?: number; numId?: string; level?: number; outline?: number; fill?: string | null; frame?: string | null; stops?: Record<number, string | null> }
interface Style { name: string; basedOn?: string; run: RunProps; para: ParaProps; borders?: El }
interface Level { ordered: boolean; type: string | null; start: number; simple: boolean; fmt: string; text: string; chain: boolean; close: string | null; sign: string | null }

const HIGHLIGHT: Record<string, string> = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff' };
const QUOTE = /^(intense )?quote$/i, CODE = /^(code|source code|html preformatted)$/i;
/** Numbers that tell those above them as well: 1.1 or 1.1.1. */
const CHAIN = /^%1(?:\.%\d)+\.?$/;
const LIST_TYPES: Record<string, string | null> = { decimal: null, decimalZero: null, lowerLetter: 'a', upperLetter: 'A', lowerRoman: 'i', upperRoman: 'I' };

const on = (e: El | undefined): boolean | undefined => e && !['0', 'false', 'off', 'none'].includes(e.attrs.val ?? '1');
const hex = (v: string | undefined): string | undefined => (v && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : undefined);
/** Twentieths of a point, or a measurement with a unit as newer files write it, in points. */
const points = (v: string | undefined): number | undefined => {
  if (v === undefined) return undefined;
  const m = /^(-?[\d.]+)(pt|in|cm|mm)?$/.exec(v);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Math.round((m[2] === 'pt' ? n : m[2] === 'in' ? n * 72 : m[2] === 'cm' ? n * 28.3465 : m[2] === 'mm' ? n * 2.83465 : n / 20) * 100) / 100;
};
const defined = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

function resolvePath(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const p of target.split('/')) if (p === '..') parts.pop(); else if (p !== '.') parts.push(p);
  return parts.join('/');
}

export interface ImportOptions { /** Turns the drawing of a chart into the text a document keeps it as: several when it has two scales. `lost` when something of it cannot be drawn, `plain` when some of its look is left out. The theme is the colours of the file, first the four of background and words, then the accents. */ chart?: (root: El | undefined, theme: string[]) => Promise<{ charts: string[]; lost: boolean; plain: boolean }>; /** Gives what finds the diagrams that Baobab wrote. It is asked for only when there is one. */ diagram?: () => Promise<FindDiagram> }
type FindDiagram = (drawing: El) => { data: string; width: number; height: number } | null;
export async function importDocx(bytes: Uint8Array, fileName = 'document.docx', options: ImportOptions = {}): Promise<ImportResult> {
  let files: Record<string, Uint8Array>;
  try {
    let total = 0, entries = 0;
    files = unzipSync(bytes, { filter: (f) => {
      total += f.originalSize;
      if (++entries > LIMIT_ENTRIES || total > LIMIT_BYTES) throw new DocxError('This file is too large to open safely.');
      return true;
    } });
  } catch (error) {
    if (error instanceof DocxError) throw error;
    // Old .doc files, and password-protected .docx files, start with this signature.
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new DocxError('This is an older .doc file, or it is protected with a password. Open it in the program that made it, save it as .docx without a password, and try again.');
    throw new DocxError('This is not a Word document, or it is damaged.');
  }
  try {
    const charts = new Map<string, { charts: string[]; lost: boolean; plain: boolean }>(), scheme = files['word/theme/theme1.xml'] && find(parseXml(strFromU8(files['word/theme/theme1.xml']).replace(/^\uFEFF/, '')), 'clrScheme'), theme = !scheme ? [] : ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].map((n) => { const c = child(scheme, n)?.children.find((x) => x.name !== '#text'); return c?.attrs.lastClr ?? c?.attrs.val ?? '000000'; }); if (options.chart) for (const at of Object.keys(files).filter((f) => /(^|\/)charts\/chart[^/]*\.xml$/.test(f)).slice(0, 300)) { const made = await options.chart(parseXml(strFromU8(files[at]!).replace(/^\uFEFF/, '')), theme); charts.set(at, made); }
    const mine = options.diagram && Object.entries(files).some(([n, f]) => /^word\/document/.test(n) && strFromU8(f).includes('urn:baobab-office:slides')) ? await options.diagram() : null;
    return await new Importer(files, charts, mine).run(fileName);
  } catch (error) {
    if (error instanceof DocxError) throw error;
    throw new DocxError('This document could not be read. It may be damaged.', { cause: error });
  }
}

/** What a paragraph turned into, before list items are gathered into lists. */
interface Block { node: Node; /** Belongs into a quotation, or is a line of code. */ inside?: 'quote' | 'code'; list?: { numId: string; level: number }; /** The end of this paragraph is new, or goes. */ border?: { parted?: string; joins?: string } }
const authorOf = (e: El) => { const date = new Date(e.attrs.date ?? ''); return { author: (e.attrs.author ?? '').slice(0, 100) || 'Unknown', authorId: null, at: Number.isNaN(date.getTime()) ? '' : date.toISOString() }; };

/** Fields that number a caption or refer to a place. */
const POINTS = /^\s*(SEQ|REF|PAGEREF)\s/;
/** Such a field as a part of our text, or what it showed when it does more than we can. */
function pointing(instr: string, held: Node[]): Node[] {
  const marks = held[0]?.marks?.length ? { marks: held[0].marks } : {}, seq = /^\s*SEQ\s+"?([^\s"\\]+)"?\s*(?:\\\*\s*(?:ARABIC|MERGEFORMAT)\s*)*$/i.exec(instr), ref = /^\s*(PAGE)?REF\s+"?([^\s"\\]+)"?\s*(?:\\h\s*|\\[rnw]\s*|\\\*\s*MERGEFORMAT\s*)*$/i.exec(instr);
  if (seq) return [{ type: 'counter', attrs: { label: seq[1]! }, content: held, ...marks }]; if (ref) return [{ type: 'crossRef', attrs: { target: ref[2]!, shows: ref[1] ? 'page' : /\\[rnw]/.test(instr) ? 'number' : 'label' }, content: held, ...marks }]; return held;
}
/** What a table of contents lists when it is not the headings. */
const LISTING = /^\s*(TOC|INDEX)\b/;
/** A table of contents, or the index of words. */
const listing = (instr: string): Node => (/^\s*INDEX\b/.test(instr) ? { type: 'wordIndex' } : { type: 'tableOfContents', ...listOf(instr) });
const listOf = (instr: string) => { const m = /\\[ac]\s+"?([^"\\]+)"?/.exec(instr); return m ? { attrs: { of: m[1]!.trim() } } : {}; };

class Importer {
  private files: Record<string, Uint8Array>;
  private main = 'word/document.xml';
  private styles = new Map<string, Style>();
  private defaultStyle = '';
  private base: { run: RunProps; para: ParaProps } = { run: {}, para: {} };
  private theme: Record<string, string> = {};
  private nums = new Map<string, Map<number, Level>>();
  private notes = new Map<string, string>();
  private counts = new Map<WarningCode, number>();
  private assets = new Map<string, Uint8Array>();
  private pictures = new Map<string, { asset: string } | null>();
  private listCounters = new Map<string, number>();
  private openComments = new Set<string>();
  /** Suggested changes around the place that is being read. */
  private changes: Mark[] = [];
  private commentIds = new Map<string, string>();
  private fields: { instr: string; showing: boolean; form?: El; list?: Node[]; at?: number; choice?: Choice | null }[] = [];
  private meta: Meta = { ...DEFAULT_META };
  private relations = new Map<string, Map<string, { type: string; target: string; external: boolean }>>();

  private charts: Map<string, { charts: string[]; lost: boolean; plain: boolean }>;
  private mine: FindDiagram | null;
  constructor(files: Record<string, Uint8Array>, charts: Map<string, { charts: string[]; lost: boolean; plain: boolean }>, mine: FindDiagram | null) { this.files = files; this.charts = charts; this.mine = mine; }

  private names(instr: string) { for (const m of instr.matchAll(/\b(?:PAGE)?REF\s+"?([^\s"\\]+)/g)) this.pointed.add(m[1]!); }
  private warn(code: WarningCode) { this.counts.set(code, (this.counts.get(code) ?? 0) + 1); }
  private part(path: string): El | undefined { const f = this.files[path]; return f && parseXml(strFromU8(f).replace(/^\uFEFF/, '')); }
  private rels(path: string) {
    let map = this.relations.get(path);
    if (!map) {
      const at = path.lastIndexOf('/');
      const xml = this.part(`${path.slice(0, at)}/_rels/${path.slice(at + 1)}.rels`);
      map = new Map(all(xml, 'Relationship').map((r) => [r.attrs.Id ?? '', { type: (r.attrs.Type ?? '').split('/').pop()!, target: r.attrs.TargetMode === 'External' ? r.attrs.Target ?? '' : resolvePath(path, r.attrs.Target ?? ''), external: r.attrs.TargetMode === 'External' }]));
      this.relations.set(path, map);
    }
    return map;
  }
  private related(type: string): El | undefined {
    const rel = [...this.rels(this.main).values()].find((r) => r.type === type);
    return rel && this.part(rel.target);
  }

  async run(fileName: string): Promise<ImportResult> {
    const root = this.files['_rels/.rels'] && parseXml(strFromU8(this.files['_rels/.rels']));
    const target = all(root || undefined, 'Relationship').find((r) => r.attrs.Type?.endsWith('/officeDocument'))?.attrs.Target;
    if (target) this.main = target.replace(/^\//, '');
    const body = child(this.part(this.main), 'body');
    if (!body) throw new DocxError('This is not a Word document. It may be a spreadsheet or a presentation.');

    for (const e of findAll(body, 'fldSimple')) this.names(e.attrs.instr ?? ''); for (const p of findAll(body, 'p')) if (find(p, 'instrText')) this.names(findAll(p, 'instrText').map(textOf).join(''));
    await this.loadPictures();
    this.loadTheme(); this.loadStyles(); this.loadNumbering();
    this.loadNotes('footnotes', 'footnote'); this.loadNotes('endnotes', 'endnote');
    const comments = this.loadComments();
    this.loadPage(body, fileName);
    const guard = child(this.related('settings'), 'documentProtection'); this.meta.fillOnly = guard?.attrs.edit === 'forms' && ['1', 'true', 'on'].includes(guard.attrs.enforcement ?? '');
    this.meta.tracking = !!on(child(this.related('settings'), 'trackRevisions'));

    this.opener = body.children.find((c) => c.name !== 'sectPr')?.name === 'p' ? body.children.find((c) => c.name === 'p') : undefined; const content = this.blocks(body.children, this.main); this.point({ type: 'doc', content });
    if (!content.length) content.push({ type: 'paragraph' });
    // The editor needs somewhere to type after a final table or page break.
    if (!['paragraph', 'heading'].includes(content.at(-1)!.type)) content.push({ type: 'paragraph' });
    const doc: Node = { type: 'doc', content }; this.numberHeadings(doc);
    return {
      doc, meta: cleanMeta(this.meta as unknown as Record<string, unknown>), comments, assets: this.assets,
      warnings: [...this.counts].map(([code, count]) => ({ code, count, message: WARNINGS[code] })),
    };
  }

  // ---- Parts read before the body ----------------------------------------------------------------------------------

  private async loadPictures() {
    for (const [path, data] of Object.entries(this.files)) {
      if (!/\/media\//.test(path)) continue;
      if (!imageType(data)) { this.pictures.set(path, null); continue; }
      const asset = await sha256Hex(data);
      this.assets.set(asset, data);
      this.pictures.set(path, { asset });
    }
  }

  private loadTheme() {
    const scheme = find(this.related('theme'), 'fontScheme');
    const latin = (which: string) => child(child(scheme, which), 'latin')?.attrs.typeface ?? '';
    this.theme = { major: latin('majorFont'), minor: latin('minorFont') }; for (const c of find(this.related('theme'), 'clrScheme')?.children ?? []) { const v = child(c, 'srgbClr')?.attrs.val ?? child(c, 'sysClr')?.attrs.lastClr; if (v) this.theme[c.name] = v; }
  }

  private loadStyles() {
    const xml = this.related('styles');
    const defaults = child(xml, 'docDefaults');
    this.base = { run: this.runProps(child(child(defaults, 'rPrDefault'), 'rPr')), para: this.paraProps(child(child(defaults, 'pPrDefault'), 'pPr')) };
    for (const s of all(xml, 'style')) {
      const id = s.attrs.styleId ?? '';
      this.styles.set(id, {
        name: (val(s, 'name') ?? id).toLowerCase(), basedOn: val(s, 'basedOn'),
        run: this.runProps(child(s, 'rPr')), para: this.paraProps(child(s, 'pPr')), borders: child(child(s, 'tblPr'), 'tblBorders'),
      });
      if (s.attrs.type === 'paragraph' && on({ ...s, attrs: { val: s.attrs.default ?? '0' } })) this.defaultStyle = id;
    }
    const normal = this.resolved(this.defaultStyle);
    this.meta.font = cleanFont(normal.run.font) ?? 'Times New Roman';
    this.meta.fontSize = normal.run.size ?? 10;
  }

  private chain(id: string | undefined): Style[] {
    const out: Style[] = [];
    for (const seen = new Set<string>(); id && !seen.has(id);) { seen.add(id); const s = this.styles.get(id); if (!s) break; out.unshift(s); id = s.basedOn; }
    return out;
  }
  /** Document defaults, then the style and everything it is based on. */
  private resolved(id: string | undefined) {
    const chain = this.chain(id);
    return { run: Object.assign({}, this.base.run, ...chain.map((s) => s.run)) as RunProps, para: Object.assign({}, this.base.para, ...chain.map((s) => s.para)) as ParaProps, chain };
  }

  private loadNumbering() {
    const xml = this.related('numbering');
    const abstract = new Map(all(xml, 'abstractNum').map((a) => [a.attrs.abstractNumId, a]));
    const readLevel = (l: El): Level => {
      const fmt = val(l, 'numFmt') ?? 'decimal', text = val(l, 'lvlText') ?? '';
      const ordered = !['bullet', 'none'].includes(fmt);
      return { ordered, type: LIST_TYPES[fmt] ?? null, start: Number(val(l, 'start') ?? 1), fmt, text, simple: !ordered || (fmt in LIST_TYPES && (/^\(?%\d[.)]?$/.test(text) || (fmt === 'decimal' && CHAIN.test(text)))), chain: ordered && CHAIN.test(text), close: /^\(%\d\)$/.test(text) ? '()' : /^%\d\)$/.test(text) ? ')' : null, sign: ordered ? null : bulletOf(({ '\uf0d8': '➤', '\uf0fc': '✓', '\uf0a7': '■', 'o': '○', '-': '–', '—': '–', '>': '➤', '✔': '✓', '▪': null } as Record<string, string | null>)[text] ?? text) };
    };
    for (const n of all(xml, 'num')) {
      let a = abstract.get(val(n, 'abstractNumId'));
      const link = val(a, 'numStyleLink');
      if (link) a = all(xml, 'abstractNum').find((x) => val(x, 'styleLink') === link) ?? a;
      const levels = new Map(all(a, 'lvl').map((l) => [Number(l.attrs.ilvl), readLevel(l)]));
      for (const o of all(n, 'lvlOverride')) {
        const i = Number(o.attrs.ilvl), full = child(o, 'lvl'), start = val(o, 'startOverride');
        if (full) levels.set(i, readLevel(full));
        if (start && levels.has(i)) levels.set(i, { ...levels.get(i)!, start: Number(start) });
      }
      this.nums.set(n.attrs.numId ?? '', levels);
    }
  }

  private loadNotes(part: string, name: string) {
    for (const n of all(this.related(part), name)) {
      if (n.attrs.type && n.attrs.type !== 'normal') continue;
      this.notes.set(`${name}:${n.attrs.id}`, all(n, 'p').map((p) => findAll(p, 't').map(textOf).join('')).join('\n').trim());
      if (findAll(n, 'r').some((r) => { const p = child(r, 'rPr'); return on(child(p, 'b')) || on(child(p, 'i')); })) this.warn('noteStyle');
    }
  }

  private loadComments(): Comment[] {
    return all(this.related('comments'), 'comment').map((c) => {
      const id = `c${crypto.randomUUID()}`;
      this.commentIds.set(c.attrs.id ?? '', id);
      const at = new Date(c.attrs.date ?? '');
      return { id, author: (c.attrs.author || 'Unknown').slice(0, 100), text: all(c, 'p').map((p) => findAll(p, 't').map(textOf).join('')).join('\n'), at: (Number.isNaN(at.getTime()) ? new Date() : at).toISOString() };
    });
  }

  private loadPage(body: El, fileName: string) {
    const meta = this.meta;
    const props = this.files['docProps/core.xml'] ? this.part('docProps/core.xml') : undefined;
    const title = child(props, 'title');
    meta.title = fileName.replace(/\.docx$/i, '') || (title && textOf(title).trim()) || meta.title;
    // What a section says about its header it takes from the one before when it says nothing.
    let settings = partOf(this.meta); const sections: El[] = [], gather = (e: El) => { for (const c of e.children) if (c.name === 'sectPr') sections.push(c); else if (c.name !== 'sectPrChange') gather(c); }; gather(body);
    const made = sections.map((s) => { settings = this.page(s, settings); return { s, settings, here: val(s, 'type') === 'continuous' }; }), last = child(body, 'sectPr') ? made.pop()! : null;
    Object.assign(meta, last?.settings ?? settings);
    made.forEach((m, i) => this.ends.set(m.s, { type: 'sectionBreak', attrs: { part: m.settings, here: (made[i + 1] ?? last)?.here ?? false } }));
  }
  /** Names in the file that references use: which place each is, and what of it. */
  private spots = new Map<string, { id: string; shows: Shows }>();
  /** The labels of captions by the names Word counts them with. */
  private series = new Map<string, string>();
  /** Notes the bookmarks around a caption or heading, and gives the number that stands for it here. */
  private spot(p: El, caption: boolean): string | null {
    const open = new Map<string, { name: string; seq: boolean; before: boolean; after: boolean }>(), done: { name: string; seq: boolean; before: boolean; after: boolean }[] = []; let counted = false, instr = '', depth = 0, telling = false;
    const seen = (what: 'seq' | 'before' | 'after') => { for (const o of open.values()) o[what] = true; }, seq = () => { counted = true; seen('seq'); };
    const visit = (e: El) => {
      if (e.name === 'bookmarkStart') { if (e.attrs.name) open.set(e.attrs.id ?? '', { name: e.attrs.name, seq: false, before: false, after: false }); return; } if (e.name === 'bookmarkEnd') { const o = open.get(e.attrs.id ?? ''); if (o) { open.delete(e.attrs.id ?? ''); done.push(o); } return; }
      if (e.name === 'fldSimple' && /^\s*SEQ\b/.test(e.attrs.instr ?? '')) { seq(); return; } if (e.name === 'fldChar') { if (e.attrs.fldCharType === 'begin') { depth++; instr = ''; telling = true; } else if (e.attrs.fldCharType === 'separate') telling = false; else { depth--; telling = false; if (/^\s*SEQ\b/.test(instr)) seq(); } return; }
      if (e.name === 'instrText') { if (telling) instr += textOf(e); return; } if (e.name === 't') { if (!depth && textOf(e).trim()) seen(counted ? 'after' : 'before'); return; } e.children.forEach(visit);
    }; p.children.forEach(visit);
    const id = done.map((o) => /^_Ref(\d{1,12})/.exec(o.name)?.[1]).find(Boolean) ?? (done.length || caption ? newPlaceId() : null); if (!id) return null; let any = caption;
    for (const o of done) { const shows = !caption ? (o.before ? 'text' : null) : o.seq ? (o.after ? null : o.before ? 'label' : 'number') : o.after ? 'text' : null; if (shows && this.pointed.has(o.name)) { any = true; this.spots.set(o.name, { id, shows }); } } return any ? id : null;
  }
  /** The names that a reference somewhere in the text uses. */
  private pointed = new Set<string>();
  /** Every reference gets its place, now that all are known. One to anything else keeps the words it showed. */
  private point(n: Node) {
    if (!n.content) return; if (n.type === 'tableOfContents') return;
    n.content = merge(n.content.flatMap((c) => { if (c.type === 'tableOfContents' && c.attrs?.of) c.attrs.of = this.series.get(c.attrs.of) ?? cleanLabel(String(c.attrs.of).replace(/_/g, ' ')); if (c.type !== 'crossRef') { this.point(c); return [c]; } const spot = this.spots.get(c.attrs!.target); if (!spot) return c.content ?? []; const { content: _, ...rest } = c; return [{ ...rest, attrs: { target: spot.id, shows: c.attrs!.shows === 'label' ? spot.shows : c.attrs!.shows } }]; }));
  }
  /** Headings with a number of their own, and what it looks like. */
  private counted: { level: number; at: number; l: Level }[] = [];
  /** Finds the kind of numbers that comes closest. A heading without one says so when others have one. */
  private numberHeadings(doc: Node) {
    if (!this.counted.length) return; const first = this.counted.find((c) => c.at === 0)?.l ?? this.counted[0]!.l, style: Exclude<HeadingNumbers, 'none'> = /Letter/.test(first.fmt) ? 'letters' : /Roman/.test(first.fmt) ? 'roman' : 'decimal', { forms, chain } = HEADING_FORMS[style]; this.meta.headingNumbers = style;
    if (this.counted.some(({ level, at, l }) => at !== level - 1 || l.fmt !== forms[at] || !(chain ? new RegExp(`^${Array.from({ length: at + 1 }, (_, k) => `%${k + 1}`).join('\\.')}\\.?$`) : new RegExp(`^%${at + 1}[.)]?$`)).test(l.text))) this.warn('headingNumbers');
    for (const n of walk(doc)) if (n.type === 'heading') { if (n.attrs!.plain) delete n.attrs!.plain; else n.attrs!.plain = true; }
  }
  private ends = new Map<El, Node>();
  /** How wide the text is, in pixels. */
  private room = 602;
  /** A box of this width, whose left edge stands there. What is nearly as wide as the text goes across. */
  private box(content: Node[], width: number, at: 'left' | 'right' | null, more: Partial<BoxAttrs>): Node { const part = (width / this.room) * 100, held = (n: Node): Node[] => (/^(paragraph|heading|bulletList|orderedList|blockquote|codeBlock|table|horizontalRule)$/.test(n.type) ? [n] : n.type === 'textBox' ? (n.content ?? []) : []), inner = content.flatMap(held); return { type: 'textBox', attrs: { ...cleanBox({ ...more, side: !at || !(part <= 85) ? 'full' : at, width: Math.max(15, part) }) }, content: inner.length ? inner : [{ type: 'paragraph' }] }; }

  /** The margins of the page in pixels, and whether the paragraph that is read is the first one. */
  private corner = { left: 96, top: 96 }; private first = false; private opener: El | undefined;
  private page(s: El, before: PartSettings): PartSettings {
    const cols = Number(child(s, 'cols')?.attrs.num ?? 1), out: PartSettings = { ...before, columns: cols }; if (cols > 3) this.warn('columns'); const count = child(s, 'lnNumType')?.attrs; if (count && this.meta.lineNumbers === 'none') { this.meta.lineNumbers = count.restart === 'continuous' ? 'all' : 'page'; this.meta.lineEvery = Math.min(100, Math.max(1, Math.round(Number(count.countBy)) || 1)); }
    const size = child(s, 'pgSz')?.attrs, mar = child(s, 'pgMar')?.attrs;
    const w = points(size?.w) ?? 595, h = points(size?.h) ?? 842;
    out.landscape = w > h; this.corner = { left: (points(mar?.left) ?? 72) / 0.75, top: (points(mar?.top) ?? 72) / 0.75 }; this.room = Math.max(100, (w - (points(mar?.left) ?? 72) - (points(mar?.right) ?? 72)) / 0.75);
    out.pageSize = Math.abs(Math.min(w, h) - 612) < Math.abs(Math.min(w, h) - 595) ? 'Letter' : 'A4';
    const mm = (v: string | undefined, d: number) => { const p = points(v); return p === undefined ? d : Math.round(Math.abs(p) * 0.352778 * 10) / 10; };
    out.marginTop = mm(mar?.top, 25.4); out.marginBottom = mm(mar?.bottom, 25.4); out.marginLeft = mm(mar?.left, 25.4); out.marginRight = mm(mar?.right, 25.4);
    const line = child(child(s, 'pgBorders'), 'top') ?? child(child(s, 'pgBorders'), 'left'), kind = line?.attrs.val ?? 'none'; if (this.meta.pageBorder === 'none' && !/^(none|nil)$/.test(kind)) { this.meta.pageBorder = /dot/i.test(kind) ? 'dotted' : /dash/i.test(kind) ? 'dashed' : /double|triple|thinThick|thickThin/i.test(kind) ? 'double' : Number(line!.attrs.sz) >= 18 ? 'thick' : 'single'; this.meta.pageBorderColor = hex(line!.attrs.color) ?? '#000000'; }
    // Unlike the words themselves, these are not taken from the part before.
    out.firstOwn = !!on(child(s, 'titlePg')); out.evenOwn = !!on(child(this.related('settings'), 'evenAndOddHeaders')); const from = child(s, 'pgNumType')?.attrs.start; out.pageFrom = from !== undefined && Number.isFinite(Number(from)) ? Number(from) : null;
    for (const [kind, which, words] of [['header', 'default', 'header'], ['header', 'first', 'firstHeader'], ['header', 'even', 'evenHeader'], ['footer', 'default', 'footer'], ['footer', 'first', 'firstFooter'], ['footer', 'even', 'evenFooter']] as const) {
      if ((which === 'first' && !out.firstOwn) || (which === 'even' && !out.evenOwn)) continue;
      const ref = all(s, `${kind}Reference`).find((r) => (r.attrs.type ?? 'default') === which);
      const rel = ref && this.rels(this.main).get(ref.attrs.id ?? '');
      const xml = rel && this.part(rel.target);
      if (!xml) continue;
      if (kind === 'footer') { if (which === 'default') { out.pageNumbers = 'none'; out.pageTotal = false; } else if (which === 'first') out.firstNumber = false; }
      if (find(xml, 'tbl')) this.warn('headerFooter');
      const zones = this.edge(xml, kind, rel!.target, Math.max(20, paperOf(out)[0] - out.marginLeft - out.marginRight)), number = (place: number, total?: boolean) => { const m = place < 0 ? null : /^\{page\}( \/ \{pages\})?$/.exec(zones[place]!); if (!m || (total !== undefined && !!m[1] !== total)) return false; zones[place] = ''; if (!place && !zones[1]) { zones[0] = zones[2]; zones[2] = ''; } return true; };
      // A number that stands alone at its place is the page number of the document. Anywhere else it is part of the words.
      if (kind === 'footer') {
        if (which === 'default') { const total = zones.includes('{page} / {pages}'), at = zones.findIndex((z) => z === '{page}' || z === '{page} / {pages}'); if (at >= 0 && number(at)) { out.pageNumbers = (['left', 'center', 'right'] as const)[at]!; out.pageTotal = total; } }
        else if (which === 'first') out.firstNumber = number(numberPlace(out.pageNumbers), out.pageTotal);
        else number(numberPlace(otherSide(out.pageNumbers)), out.pageTotal);
      }
      out[words] = zonesText(zones).slice(0, 500);
    }
    return partOf(out);
  }

  /** The word behind the pages, which Word keeps in the headers. */
  private watermark(e: El): boolean {
    const shape = findAll(e, 'shape').find((s) => find(s, 'textpath')), text = find(shape, 'textpath')?.attrs.string?.replace(/\s+/g, ' ').trim(); if (!text || !shape) return /watermark/i.test(find(e, 'shape')?.attrs.id ?? '') && !find(e, 'imagedata');
    const c = (shape.attrs.fillcolor ?? '').split(' ')[0]!, m = this.meta; m.watermark = text.slice(0, 60); m.watermarkFlat = !/rotation:\s*-?(?!0[;p]|360)\d/.test(shape.attrs.style ?? ''); m.watermarkColor = hex(c.replace('#', '')) ?? ({ silver: '#c0c0c0', gray: '#808080', red: '#ff0000', blue: '#0000ff', black: '#000000', green: '#008000', yellow: '#ffff00' } as Record<string, string>)[c] ?? '#c0c0c0'; return true;
  }
  /** A picture behind the pages: one that Word made as a watermark, or a large one behind the text, as on printed letter paper. */
  private behind(e: El, part: string, room: number): boolean {
    const shape = findAll(e, 'shape').find((s) => find(s, 'imagedata')), old = find(shape, 'imagedata'), anchor = find(e, 'anchor'), blip = anchor && find(anchor, 'blip'), named = /PictureWatermark/i.test(`${shape?.attrs.id ?? ''} ${find(anchor, 'docPr')?.attrs.name ?? ''}`), lum = find(blip, 'lum'), alpha = Number(find(blip, 'alphaModFix')?.attrs.amt ?? 100_000);
    const style = shape?.attrs.style ?? '', size = (k: string) => { const m = new RegExp(`(?:^|;)\\s*${k}:\\s*([\\d.]+)(pt|in|mm|cm)`).exec(style); return m ? Number(m[1]) * { pt: 0.352778, in: 25.4, mm: 1, cm: 10 }[m[2] as 'pt'] : 0; };
    const wide = anchor ? Number(find(anchor, 'extent')?.attrs.cx) / 36000 : size('width'), high = anchor ? Number(find(anchor, 'extent')?.attrs.cy) / 36000 : size('height'), under = anchor ? on({ attrs: { val: anchor.attrs.behindDoc ?? '0' } } as unknown as El) === true : /z-index:\s*-/.test(style), pale = anchor ? Number(lum?.attrs.bright ?? 0) >= 30_000 || alpha < 60_000 : !!(old?.attrs.gain && old.attrs.blacklevel);
    if (!(wide > 0) || !(high > 0) || (!named && !(under && (high > 80 || (pale && high > 30))))) return false; const rel = this.rels(part).get((anchor ? blip?.attrs.embed : old?.attrs.id) ?? ''), found = rel && !rel.external ? this.pictures.get(rel.target) : null; if (!found) return false;
    const m = this.meta; if (m.watermarkPicture && m.watermarkPicture !== found.asset) return false; if (!m.watermarkPicture) { m.watermarkPicture = found.asset; m.watermarkPale = pale; m.watermarkWide = Math.min(200, Math.max(10, Math.round((wide / room) * 100))); } return true;
  }
  private edgeSeen = false;
  /** The words of a header or footer by their place in the line. The look of the first words becomes that of all. */
  private edge(xml: El, kind: 'header' | 'footer', part: string, room: number): Zones {
    /** The first picture is kept as that of the document. A frame around the whole page is not one that stands in a line. */
    const picture = (e: El): 0 | 1 | 2 | null | undefined => {
      const ref = find(e, 'blip')?.attrs.embed ?? find(e, 'imagedata')?.attrs.id, rel = this.rels(part).get(ref ?? ''), found = rel && !rel.external ? this.pictures.get(rel.target) : null, high = Number(find(e, 'extent')?.attrs.cy) / 36000 || (Number(/height:([\d.]+)pt/.exec(find(e, 'shape')?.attrs.style ?? '')?.[1]) || 0) * 0.352778;
      if (!found || !high || high > 80 || (this.meta.logo && this.meta.logo !== found.asset)) { this.warn('headerFooter'); return undefined; }
      if (!this.meta.logo) { this.meta.logo = found.asset; this.meta.logoHeight = Math.round(high * 10) / 10; }
      const across = find(e, 'positionH'), align = across && textOf(find(across, 'align') ?? across).trim(), shift = find(across, 'posOffset'), off = shift ? Number(textOf(shift)) / 36000 : 0; return !across ? null : align === 'right' || align === 'outside' || off > 100 ? 2 : align === 'center' || off > 50 ? 1 : 0;
    };
    const zones: Zones = ['', '', ''], NAMES: [RegExp, string][] = [[/^\s*PAGE\b/i, '{page}'], [/^\s*(NUMPAGES|SECTIONPAGES)\b/i, '{pages}'], [/^\s*TITLE\b/i, '{title}'], [/^\s*(DATE|TIME)\b/i, '{date}']], named = (instr: string) => NAMES.find(([re]) => re.test(instr))?.[1];
    for (const p of findAll(xml, 'p')) {
      const pPr = child(p, 'pPr'), base = this.resolved(val(pPr, 'pStyle')), jc = child(pPr, 'jc')?.attrs.val ?? base.para.align, stops = all(child(pPr, 'tabs'), 'tab').map((x) => x.attrs.val), line: Zones = ['', '', ''], fields: { instr: string; showing: boolean; name?: string | undefined }[] = []; let at = jc === 'center' ? 1 : jc === 'right' || jc === 'end' ? 2 : 0;
      const put = (s: string, rPr?: El) => {
        if (fields.some((f) => !f.showing || f.name)) return; line[at] += s; if (this.edgeSeen || !s.trim()) return; this.edgeSeen = true;
        const look: RunProps = Object.assign({}, base.run, ...this.chain(val(rPr, 'rStyle')).map((x) => x.run), this.runProps(rPr)); this.meta.edgeBold = !!look.bold; this.meta.edgeItalic = !!look.italic; this.meta.edgeSize = Math.min(36, Math.max(6, look.size ?? this.meta.fontSize)); this.meta.edgeColor = /^#[0-9a-f]{6}$/i.test(look.color ?? '') ? look.color!.toLowerCase() : '#000000'; this.meta.edgeLine = !!child(child(pPr, 'pBdr'), kind === 'header' ? 'bottom' : 'top');
      };
      const visit = (e: El, rPr?: El) => {
        for (const c of e.children) switch (c.name) {
          case 'r': visit(c, child(c, 'rPr')); break;
          case 'AlternateContent': { const c0 = child(c, 'Choice') ?? c; if (find(c0, 'blip') || !find(c, 'imagedata')) visit(c0); else visit(child(c, 'Fallback') ?? c0); break; }
          case 'drawing': case 'pict': { if (this.watermark(c) || this.behind(c, part, room)) break; const to = picture(c); if (to !== undefined && !line[to ?? at]!.includes('{logo}')) line[to ?? at] += '{logo}'; break; }
          case 'p': case 'pPr': case 'rPr': case 'del': break;
          case 'fldSimple': { const name = named(c.attrs.instr ?? ''); if (name) put(name, child(find(c, 'r'), 'rPr')); else visit(c); break; }
          case 'fldChar': { const type = c.attrs.fldCharType, f = fields.at(-1); if (type === 'begin') fields.push({ instr: '', showing: false }); else if (f && type === 'separate') { f.showing = true; f.name = named(f.instr); } else if (f && type === 'end') { fields.pop(); const name = f.name ?? named(f.instr); if (name) put(name, rPr); } break; }
          case 'instrText': { const f = fields.at(-1); if (f) f.instr += textOf(c); break; }
          case 't': put(textOf(c), rPr); break;
          case 'noBreakHyphen': put('\u2011', rPr); break;
          case 'br': case 'cr': put(' ', rPr); break;
          case 'tab': if (!fields.some((f) => !f.showing || f.name)) at = !at && stops.includes('right') && !stops.includes('center') ? 2 : Math.min(2, at + 1); break;
          case 'ptab': at = c.attrs.alignment === 'right' ? 2 : c.attrs.alignment === 'center' ? 1 : 0; break;
          default: visit(c, rPr);
        }
      };
      visit(p); line.forEach((w, i) => { const s = w.replace(/[\t\n]/g, ' ').trim(); if (s) zones[i] = zones[i] ? `${zones[i]} ${s}` : s; });
    }
    return zones;
  }

  // ---- Properties --------------------------------------------------------------------------------------------------

  private runProps(p: El | undefined): RunProps {
    if (!p) return {};
    const fonts = child(p, 'rFonts')?.attrs, u = child(p, 'u'), color = val(p, 'color'), size = val(p, 'sz'), high = val(p, 'highlight'), shd = child(p, 'shd'), va = val(p, 'vertAlign');
    const themed = fonts?.asciiTheme ?? fonts?.hAnsiTheme;
    return defined<RunProps>({
      bold: on(child(p, 'b')), italic: on(child(p, 'i')), underline: u && (u.attrs.val ?? 'single') !== 'none', strike: on(child(p, 'strike')) ?? on(child(p, 'dstrike')),
      color: color === 'auto' ? null : hex(color), size: size ? points(/[a-z]/.test(size) ? size : `${Number(size) / 2}pt`) : undefined,
      font: (themed ? this.theme[themed.startsWith('major') ? 'major' : 'minor'] : undefined) || fonts?.ascii || fonts?.hAnsi || undefined,
      highlight: high === 'none' ? null : high ? HIGHLIGHT[high] : undefined, background: shd ? hex(shd.attrs.fill) ?? null : undefined,
      script: va === 'subscript' ? 'sub' : va === 'superscript' ? 'super' : va ? null : undefined, caps: on(child(p, 'caps')), hidden: on(child(p, 'vanish')),
    });
  }

  private paraProps(p: El | undefined): ParaProps {
    if (!p) return {};
    const sp = child(p, 'spacing')?.attrs, ind = child(p, 'ind')?.attrs, num = child(p, 'numPr'), jc = val(p, 'jc'), out = val(p, 'outlineLvl');
    const shade = child(p, 'shd')?.attrs, edges = child(p, 'pBdr'), tabs = all(child(p, 'tabs'), 'tab');
    // One kind of line goes around a paragraph: that of the first side that has one.
    const lined = edges && (['top', 'bottom', 'left', 'right'] as const).map((s) => ({ s, e: (child(edges, s) ?? (s === 'left' ? child(edges, 'start') : s === 'right' ? child(edges, 'end') : undefined))?.attrs })).filter(({ e }) => e && !/^(nil|none)$/.test(e.val ?? 'none')), one = lined?.[0]?.e;
    const hanging = points(ind?.hanging);
    return defined<ParaProps>({
      align: jc && ({ center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify', left: 'left', start: 'left' } as Record<string, string>)[jc],
      before: points(sp?.before), after: points(sp?.after),
      line: sp?.line && (sp.lineRule ?? 'auto') === 'auto' ? Math.round((Number(sp.line) / 240) * 100) / 100 : undefined,
      indent: points(ind?.left ?? ind?.start), indentRight: points(ind?.right ?? ind?.end), firstLine: hanging !== undefined ? -hanging : points(ind?.firstLine),
      fill: shade && (hex(shade.fill) ?? null), frame: edges && (one ? frameText({ sides: lined!.map((x) => x.s[0]).join(''), style: /doub|thin|thick.*Gap|triple/.test(one.val!) ? 'double' : /^dotted/.test(one.val!) ? 'dotted' : /dash|dot/i.test(one.val!) ? 'dashed' : 'solid', width: (Number(one.sz) || 4) / 8, color: hex(one.color) ?? '#000000' }) : null),
      stops: tabs.length ? Object.fromEntries(tabs.map((t) => [points(t.attrs.pos) ?? 0, t.attrs.val === 'clear' ? null : `${({ center: 'c', right: 'r', end: 'r', decimal: 'd', left: 'l', start: 'l' } as Record<string, string>)[t.attrs.val ?? ''] ?? ''}${({ dot: '.', middleDot: '.', hyphen: '-', underscore: '_', heavy: '_' } as Record<string, string>)[t.attrs.leader ?? ''] ?? ''}`])) : undefined,
      numId: val(num, 'numId'), level: num && Number(val(num, 'ilvl') ?? 0), outline: out ? Number(out) : undefined,
    });
  }

  // ---- Body --------------------------------------------------------------------------------------------------------

  private blocks(elements: El[], part: string): Node[] {
    const flat: Block[] = []; let cap: { letter: string; lines: number } | null = null;
    const visit = (list: El[]) => {
      for (const [i, e] of list.entries()) {
        // The editor writes the title of a table of contents itself.
        if (e.name === 'p' && val(child(e, 'pPr'), 'pStyle') === 'TOCHeading' && list[i + 1]?.name === 'sdt') continue; if (e.name === 'p' && val(child(e, 'pPr'), 'pStyle') === 'IndexTitle') continue;
        // A large first letter stands in a frame of its own; here it belongs to the paragraph behind it.
        const frame = e.name === 'p' ? child(child(e, 'pPr'), 'framePr') : undefined; if (/^(drop|margin)$/.test(frame?.attrs.dropCap ?? '')) { const letter = findAll(e, 't').map(textOf).join('').trim(); if (letter && letter.length < 9) { cap = { letter, lines: Math.min(5, Math.max(2, Number(frame!.attrs.lines) || 3)) }; continue; } }
        if (e.name === 'p') { const made = this.paragraph(e, part), to = cap && made.find((b) => b.node.type === 'paragraph'); if (cap && to) { const next = to.node.content?.[0], joined = next?.type === 'text'; to.node.attrs = { ...to.node.attrs, drop: cap.lines }; to.node.content = [{ type: 'text', text: cap.letter + (joined ? next.text! : ''), ...(joined && next.marks ? { marks: next.marks } : {}) }, ...(to.node.content ?? []).slice(joined ? 1 : 0)]; cap = null; } flat.push(...made); }
        else if (e.name === 'tbl') flat.push({ node: this.table(e, part) });
        else if (e.name === 'sdt') {
          const gallery = find(child(e, 'sdtPr'), 'docPartGallery')?.attrs.val;
          if (gallery === 'Table of Contents' || (find(e, 'instrText') && LISTING.test(textOf(find(e, 'instrText')!)))) flat.push({ node: listing(findAll(e, 'instrText').map(textOf).find((s) => LISTING.test(s)) ?? '') });
          else {
            // A field that is a whole paragraph stands around that paragraph; here it goes inside it.
            const inside = child(e, 'sdtContent')?.children ?? [], p = inside[0], pr = child(e, 'sdtPr');
            if (inside.length === 1 && p?.name === 'p' && ['checkbox', 'dropDownList', 'comboBox', 'date', 'text'].some((n) => child(pr, n))) { const own = p.children.filter((c) => c.name === 'pPr'); visit([{ ...p, children: [...own, { ...e, children: [pr!, { name: 'sdtContent', attrs: {}, text: '', children: p.children.filter((c) => c.name !== 'pPr') }] }] }]); } else visit(inside);
          }
        } else if (['ins', 'moveTo', 'del', 'moveFrom'].includes(e.name)) this.changed(e, () => visit(e.children)); else if (e.name === 'customXml') visit(e.children);
        else if (e.name === 'AlternateContent') visit((child(e, 'Choice') ?? child(e, 'Fallback'))?.children ?? []);
        else if (e.name === 'commentRangeStart') this.openComments.add(e.attrs.id ?? '');
        else if (e.name === 'commentRangeEnd') this.openComments.delete(e.attrs.id ?? '');
      }
    };
    visit(elements);
    for (const [i, b] of flat.entries()) if (b.border) { const words = (x: Block | undefined) => (x && (x.node.type === 'paragraph' || x.node.type === 'heading') ? x : undefined), at = words(flat[i + 1]) ?? (words(flat[i - 1]) ? undefined : b); if (at) at.node.attrs = { ...at.node.attrs, ...b.border }; }
    // A table of contents written as a bare field gives one node per line; one is enough.
    return this.gatherLists(flat.filter((b, i) => (b.node.type !== 'tableOfContents' && b.node.type !== 'wordIndex') || flat[i - 1]?.node.type !== b.node.type || flat[i - 1]!.node.attrs?.of !== b.node.attrs?.of));
  }

  private gatherLists(flat: Block[]): Node[] {
    const out: Node[] = [];
    const stack: { node: Node; numId: string; level: number }[] = [];
    for (const [i, { node, list, inside }] of flat.entries()) {
      if (!list) {
        stack.length = 0; const goesOn = inside && flat[i - 1]?.inside === inside ? out.at(-1) : undefined, text = (node.content ?? []).map((c) => c.text ?? '').join('');
        if (inside === 'code') { if (goesOn) goesOn.content = [{ type: 'text', text: `${goesOn.content?.[0]?.text ?? ''}\n${text}` }]; else out.push({ type: 'codeBlock', ...(text ? { content: [{ type: 'text', text }] } : {}) }); }
        else if (inside) { if (goesOn) goesOn.content!.push(node); else out.push({ type: 'blockquote', content: [node] }); }
        else out.push(node); continue;
      }
      const { numId, level } = list;
      const def = this.nums.get(numId)?.get(level) ?? { ordered: false, type: null, start: 1, simple: true, fmt: 'bullet', text: '', chain: false, close: null, sign: null };
      while (stack.length && (stack.at(-1)!.level > level || (stack.at(-1)!.level === level && stack.at(-1)!.numId !== numId))) stack.pop();
      if (stack.at(-1)?.level !== level) {
        const key = `${numId}:${level}`, nested = stack.length > 0;
        // The same list picked up again after a paragraph goes on counting, as it does in Word.
        const start = def.ordered ? (nested ? def.start : this.listCounters.get(key) ?? def.start) : 1;
        const made: Node = def.ordered ? { type: 'orderedList', attrs: { start, type: def.type, ...(def.close ? { close: def.close } : {}) }, content: [] } : { type: 'bulletList', ...(def.sign ? { attrs: { sign: def.sign } } : {}), content: [] };
        if (def.chain && stack[0]?.node.type === 'orderedList') stack[0].node.attrs = { ...stack[0].node.attrs, chain: true };
        if (nested) stack.at(-1)!.node.content!.at(-1)!.content!.push(made); else out.push(made);
        if (def.ordered) this.listCounters.set(key, start);
        stack.push({ node: made, numId, level });
      }
      if (def.ordered) this.listCounters.set(`${numId}:${level}`, (this.listCounters.get(`${numId}:${level}`) ?? def.start) + 1);
      stack.at(-1)!.node.content!.push({ type: 'listItem', content: [node] });
    }
    return out;
  }

  /** What a paragraph looks like: its own settings on top of those of its style. */
  private form(pPr: El | undefined) {
    const style = this.resolved(val(pPr, 'pStyle') ?? this.defaultStyle), props: ParaProps = { ...style.para, ...this.paraProps(pPr) };
    let level = 0;
    for (const s of style.chain) { const m = /^heading ([1-6])$/.exec(s.name); if (m) level = Number(m[1]); }
    if (!level && props.outline !== undefined && props.outline < 6) level = props.outline + 1;
    const heading = HEADINGS[level - 1], usual = { before: heading?.before ?? 0, after: heading?.after ?? PARAGRAPH.after, line: PARAGRAPH.line };
    const inList = !!props.numId && props.numId !== '0' && !level, before = props.before ?? 0, after = props.after ?? 0, line = props.line ?? 1;
    // What a style says about tabs adds up; what a quotation looks like, the editor knows by itself.
    const stops = Object.entries(Object.assign({}, this.base.para.stops, ...style.chain.map((s) => s.para.stops), this.paraProps(pPr).stops) as Record<string, string | null>).map(([at, s]) => (s ? `${at}${s}` : '')).join(' '), quote = !level && !inList && style.chain.some((s) => QUOTE.test(s.name)), own = quote ? this.paraProps(pPr) : props;
    const attrs: Record<string, unknown> = defined({
      frame: own.frame ?? undefined, fill: own.fill && own.fill !== '#ffffff' ? own.fill : undefined, stops: cleanStops(stops) ?? undefined,
      ...(level ? { level } : {}),
      textAlign: props.align && props.align !== 'left' ? props.align : undefined,
      spaceBefore: before !== usual.before ? before : undefined, spaceAfter: after !== usual.after ? after : undefined, lineHeight: line !== usual.line ? line : undefined,
      // List indentation comes from the list itself.
      indent: !inList && props.indent ? props.indent : undefined, indentRight: !inList && (props.indentRight ?? 0) > 0 ? props.indentRight : undefined, firstLine: !inList && props.firstLine ? props.firstLine : undefined,
    });
    if (quote) for (const k of ['indent', 'indentRight', 'firstLine'] as const) { if (own[k]) attrs[k] = own[k]; else delete attrs[k]; }
    return { quote, code: !level && !inList && style.chain.some((s) => CODE.test(s.name)), props, level, inList, attrs };
  }

  private paragraph(p: El, part: string): Block[] {
    this.first = p === this.opener; let pPr = child(p, 'pPr');
    // Baobab gives numbered captions their look by itself.
    if (pPr && this.resolved(val(pPr, 'pStyle')).chain.some((s) => /^caption$/i.test(s.name)) && (findAll(p, 'instrText').some((e) => /^\s*SEQ\b/.test(textOf(e))) || findAll(p, 'fldSimple').some((e) => /^\s*SEQ\b/.test(e.attrs.instr ?? '')))) pPr = { ...pPr, children: pPr.children.filter((c) => c.name !== 'pStyle') };
    const style = this.resolved(val(pPr, 'pStyle') ?? this.defaultStyle);
    const { quote, code, props, level, inList, attrs } = this.form(pPr), change = child(pPr, 'pPrChange'), mark = child(pPr, 'rPr');
    if (change) { const was = this.form(child(change, 'pPr')), before = shapeOf(was.level ? 'heading' : 'paragraph', was.attrs); if (shapeKey(before) !== shapeKey(shapeOf(level ? 'heading' : 'paragraph', attrs))) attrs.reshaped = sign(authorOf(change), before); }

    const inline: Node[] = [], extra: Block[] = [], boxes: Node[] = [];
    let toc: string | undefined;
    const ctx = { part, style: style.run, heading: level, inline, extra, boxes, link: null as string | null, onToc: (instr: string) => { toc = instr; } };
    this.inlines(p.children, ctx);
    const lists = toc ?? this.fields.find((f) => LISTING.test(f.instr))?.instr; if (lists !== undefined) return [{ node: listing(lists) }];
    const count = inline.findIndex((n) => n.type === 'counter'); if (count >= 0) {
      // The word before the number belongs to it. Without such a word the number stays as it is.
      const before = inline.slice(0, count), words = before.map((n) => n.text ?? '\u0000').join(''), label = words.replace(/\u00a0/g, ' ').trim(), c = inline[count]!, name = String(c.attrs!.label);
      if (level || !label || cleanLabel(label) !== label || inline.some((n, i) => n.type === 'counter' && i !== count)) inline.splice(0, inline.length, ...inline.flatMap((n) => (n.type === 'counter' ? n.content! : [n])));
      else { this.series.set(name, label); inline.splice(0, count + 1, { type: 'counter', attrs: { label, id: this.spot(p, true) }, ...(c.marks ? { marks: c.marks } : {}) }); }
    } else if (level) { const id = this.spot(p, false); if (id) attrs.ref = id; }

    if (props.numId && props.numId !== '0' && level) { const l = this.nums.get(props.numId)?.get(props.level ?? 0); if (l?.ordered) { attrs.plain = 'counts'; this.counted.push({ level, at: props.level ?? 0, l }); } }
    if (inList && this.nums.get(props.numId!)?.get(props.level ?? 0)?.simple === false) this.warn('numbering');
    // An empty paragraph with a line below it is a line across the page.
    if (!inline.length && !level && !inList && /^b /.test(String(attrs.frame ?? '')) && !attrs.fill) return [{ node: { type: 'horizontalRule' } }];
    // What a quotation looks like is not said again for its words.
    if (quote) { const { bold, italic, color } = style.run; for (const n of inline) if (n.marks) { const left = n.marks.flatMap((m) => { if ((italic && m.type === 'italic') || (bold && m.type === 'bold')) return []; if (m.type !== 'textStyle' || !color || m.attrs?.color !== color) return [m]; const { color: _, ...rest } = m.attrs; return Object.keys(rest).length ? [{ ...m, attrs: rest }] : []; }); if (left.length) n.marks = left; else delete n.marks; } }
    const lineOfCode = code && !attrs.reshaped && inline.every((n) => n.type === 'text' && !n.marks?.some((m) => ['insertion', 'deletion', 'comment', 'restyled'].includes(m.type)));
    // A page break splits the paragraph it sits in.
    const groups: Node[][] = [[]];
    for (const n of merge(inline)) if (n.type === 'pageBreak') groups.push([]); else groups.at(-1)!.push(n);
    const make = (content: Node[]): Block => ({ ...(quote ? { inside: 'quote' as const } : lineOfCode ? { inside: 'code' as const } : {}),
      node: { type: level ? 'heading' : 'paragraph', ...(Object.keys(attrs).length ? { attrs } : {}), ...(content.length ? { content } : {}) },
      ...(inList ? { list: { numId: props.numId!, level: props.level ?? 0 } } : {}),
    });
    const result: Block[] = [];
    if (on(child(pPr, 'pageBreakBefore'))) result.push({ node: { type: 'pageBreak' } });
    groups.forEach((g, i) => {
      if (i) result.push({ node: { type: 'pageBreak' } });
      if (g.length || groups.length === 1) result.push(make(g));
    });
    // Word notes at the end of a paragraph that it is new or goes; here the one behind it says so.
    const last = result.at(-1); if (last) for (const [k, name] of [['parted', 'ins'], ['joins', 'del']] as const) { const m = child(mark, name) ?? child(mark, name === 'ins' ? 'moveTo' : 'moveFrom'); if (m) (last.border ??= {})[k] = sign(authorOf(m)); }
    const end = this.ends.get(child(pPr, 'sectPr')!); if (end) { if (result.length === 1 && !inline.length && !extra.length) return [{ node: end }]; extra.push({ node: end }); }
    // A box stands before the paragraph it belongs to, so that the words run past it.
    if (boxes.length && result.length === 1 && !inline.length) return [...boxes.map((node) => ({ node })), ...extra];
    return [...boxes.map((node) => ({ node })), ...result, ...extra];
  }

  private changed(e: El, read: () => void) {
    const type = e.name === 'ins' || e.name === 'moveTo' ? 'insertion' : 'deletion';
    const mark: Mark = { type, attrs: authorOf(e) }, outer = this.changes;
    this.changes = [...outer.filter((m) => m.type !== type), mark]; read(); this.changes = outer;
  }

  private inlines(elements: El[], ctx: { part: string; style: RunProps; heading: number; inline: Node[]; extra: Block[]; boxes: Node[]; link: string | null; onToc: (instr: string) => void }) {
    for (const e of elements) switch (e.name) {
      case 'r': this.textRun(e, ctx); break;
      case 'hyperlink': {
        const rel = this.rels(ctx.part).get(e.attrs.id ?? '');
        this.inlines(e.children, { ...ctx, link: rel?.external ? safeLink(rel.target) : null });
        break;
      }
      case 'fldSimple':
        if (LISTING.test(e.attrs.instr ?? '')) ctx.onToc(e.attrs.instr!); else if (/^\s*XE\b/.test(e.attrs.instr ?? '')) { const mark = readMark(e.attrs.instr!); if (mark) ctx.inline.push({ type: 'indexMark', attrs: { ...mark } }); } else if (POINTS.test(e.attrs.instr ?? '')) { const inline: Node[] = []; this.inlines(e.children, { ...ctx, inline }); ctx.inline.push(...pointing(e.attrs.instr!, inline)); } else { const name = mergeName(e.attrs.instr ?? ''), inline: Node[] = []; if (!name) { this.inlines(e.children, ctx); break; } this.inlines(e.children, { ...ctx, inline }); ctx.inline.push({ type: 'field', attrs: { name }, ...(inline[0]?.marks ? { marks: inline[0].marks } : {}) }); }
        break;
      case 'ins': case 'moveTo': case 'del': case 'moveFrom': this.changed(e, () => this.inlines(e.children, ctx)); break;
      case 'sdt':
        { const inline: Node[] = [], inside = child(e, 'sdtContent')?.children ?? []; this.inlines(inside, { ...ctx, inline }); const one = this.entry(child(e, 'sdtPr')!, inline); ctx.inline.push(...(one ? [one] : inline)); } break;
      case 'smartTag': case 'customXml': case 'dir': case 'bdo': this.inlines(e.children, ctx); break;
      case 'commentRangeStart': this.openComments.add(e.attrs.id ?? ''); break;
      case 'commentRangeEnd': this.openComments.delete(e.attrs.id ?? ''); break;
      case 'oMath': case 'oMathPara': {
        const display = e.name === 'oMathPara', marks = this.marks(ctx.style, ctx.heading, null).filter((m) => m.type === 'insertion' || m.type === 'deletion');
        for (const one of display ? all(e, 'oMath') : [e]) { const source = mathSource(readOmml(one, () => this.warn('equation'))); if (source) ctx.inline.push({ type: 'equation', attrs: { source, display }, ...(marks.length ? { marks } : {}) }); }
        break;
      }
      case 'AlternateContent': this.inlines((child(e, 'Choice') ?? child(e, 'Fallback'))?.children ?? [], ctx); break;
    }
  }

  /** A form field from what it holds now, or null when that is more than plain words. */
  private entry(pr: El, held: Node[]): Node | null {
    const box = child(pr, 'checkbox'), list = child(pr, 'dropDownList') ?? child(pr, 'comboBox'), date = child(pr, 'date'), kind = box ? 'check' : list ? 'choice' : date ? 'date' : child(pr, 'text') ? 'text' : null;
    if (!kind || !held.every((n) => n.type === 'text' || n.type === 'hardBreak')) return null;
    const words = held.map((n) => n.text ?? '\n').join(''), empty = on(child(pr, 'showingPlcHdr')) ?? false, day = (date?.attrs.fullDate ?? '').slice(0, 10), name = val(pr, 'alias') ?? (empty && !/^(Click|Choose|Enter|Type)\b/i.test(words) ? words : '');
    // A date that Word only knows as words stays as words.
    if (kind === 'date' && !empty && words.trim() && !isDay(day)) return this.made({ kind: 'text', label: name, value: words }, held);
    return this.made({ kind, label: name, value: kind === 'check' ? (on(child(box, 'checked')) ? 'yes' : '') : empty ? '' : kind === 'date' ? day : words, options: all(list, 'listItem').filter((i) => i.attrs.value).map((i) => i.attrs.displayText || i.attrs.value) }, empty || box ? held.map((n) => ({ ...n, marks: n.marks?.filter((m) => m.type !== 'textStyle') ?? [] })) : held);
  }
  private made(raw: Record<string, unknown>, held: Node[]): Node { const marks = held[0]?.marks ?? this.changes; return { type: 'entry', attrs: { ...cleanEntry(raw) }, ...(marks.length ? { marks } : {}) }; }
  /** The form fields of older Word files. */
  private oldEntry(f: { form?: El; list?: Node[]; at?: number }, list: Node[]) {
    const { form, at } = f; if (!form || at === undefined) return; const held = f.list === list ? list.slice(at) : [], given = val(form, 'name') ?? '', label = val(form, 'helpText') ?? val(form, 'statusText') ?? (/^(text|check|dropdown)\d*$/i.test(given) ? '' : given), box = child(form, 'checkBox'), choice = child(form, 'ddList');
    if (f.list !== list || !held.every((n) => n.type === 'text' || n.type === 'hardBreak')) { this.warn('form'); return; }
    const options = all(choice, 'listEntry').map((o) => o.attrs.val ?? ''), words = held.map((n) => n.text ?? '\n').join('');
    list.splice(at, held.length, this.made(box ? { kind: 'check', label, value: on(child(box, 'checked') ?? child(box, 'default')) ? 'yes' : '' } : choice ? { kind: 'choice', label, options, value: options[Number(val(choice, 'result') ?? val(choice, 'default') ?? 0)] } : { kind: 'text', label, value: words.trim() ? words : '' }, held));
  }

  private textRun(r: El, ctx: Parameters<Importer['inlines']>[1]) {
    const rPr = child(r, 'rPr');
    const props: RunProps = Object.assign({}, ctx.style, ...this.chain(val(rPr, 'rStyle')).map((s) => s.run), this.runProps(rPr));
    // Word hides the fields that mark words for the index.
    if (props.hidden) r = { ...r, children: r.children.filter((c) => c.name === 'fldChar' || c.name === 'instrText') }; if (props.hidden && !r.children.length) return;
    const field = this.fields.at(-1);
    const link = ctx.link ?? (field?.showing ? safeLink(/^\s*HYPERLINK\s+"([^"]+)"/.exec(field.instr)?.[1]) : null);
    const marks = this.marks(props, ctx.heading, link), change = child(rPr, 'rPrChange');
    if (change) {
      const old = child(change, 'rPr'), was: RunProps = Object.assign({}, ctx.style, ...this.chain(val(old, 'rStyle')).map((s) => s.run), this.runProps(old)), before = styleKey(this.marks(was, ctx.heading, link));
      if (before !== styleKey(marks)) marks.push({ type: 'restyled', attrs: { ...authorOf(change), before } });
    }
    const push = (n: Node) => ctx.inline.push(n);
    const text = (t: string) => { if (t) push({ type: 'text', text: props.caps ? t.toUpperCase() : t, ...(marks.length ? { marks } : {}) }); };
    const visit = (children: El[]) => {
      for (const c of children) {
        if (c.name === 'fldChar') {
          const type = c.attrs.fldCharType;
          if (type === 'begin') { this.fields.push({ instr: '', showing: false, form: child(c, 'ffData'), list: ctx.inline, at: ctx.inline.length }); } else if (type === 'separate' && this.fields.at(-1)) {
            const f = this.fields.at(-1)!; f.showing = true; f.choice = ifChoice(f.instr);
          } else if (type === 'end') { const f = this.fields.pop(); if (f && LISTING.test(f.instr)) ctx.onToc(f.instr); const word = f && /^\s*XE\b/.test(f.instr) ? readMark(f.instr) : null; if (word) push({ type: 'indexMark', attrs: { ...word }, ...(this.changes.length ? { marks: [...this.changes] } : {}) }); if (props.hidden) continue; if (f) this.oldEntry(f, ctx.inline); if (f && f.list === ctx.inline && POINTS.test(f.instr)) ctx.inline.push(...pointing(f.instr, ctx.inline.splice(f.at!))); const name = f && mergeName(f.instr), outer = this.fields.at(-1), choice = f && (f.choice ?? (f.showing ? null : ifChoice(f.instr))); if (name && outer && !outer.showing) outer.instr += `{${name}}`; else if (this.fields.some((x) => x.choice)) { /* What another field shows. */ } else if (choice) push({ type: 'field', attrs: { ...choice }, ...(marks.length ? { marks } : {}) }); else if (name) push({ type: 'field', attrs: { name }, ...(marks.length ? { marks } : {}) }); }
          continue;
        }
        if (c.name === 'instrText') { if (this.fields.at(-1)) this.fields.at(-1)!.instr += textOf(c); continue; }
        // What a merge field shows is only its own name, or the last person's.
        if (this.fields.some((f) => !f.showing || f.choice || mergeName(f.instr))) continue;
        switch (c.name) {
          case 't': case 'delText': text(textOf(c)); break;
          case 'tab': case 'ptab': text('\t'); break;
          case 'noBreakHyphen': text('\u2011'); break;
          case 'softHyphen': text('\u00ad'); break;
          case 'sym': { const code = parseInt(c.attrs.char ?? '', 16); if (code) text(SYMBOLS[code & 0xff] ?? String.fromCodePoint(code)); break; }
          case 'cr': push({ type: 'hardBreak' }); break;
          case 'br': push({ type: c.attrs.type === 'page' ? 'pageBreak' : 'hardBreak' }); break;
          case 'footnoteReference': push({ type: 'footnote', attrs: { text: this.notes.get(`footnote:${c.attrs.id}`) ?? '' } }); break;
          case 'endnoteReference': this.warn('endnote'); push({ type: 'footnote', attrs: { text: this.notes.get(`endnote:${c.attrs.id}`) ?? '' } }); break;
          case 'drawing': case 'pict': this.drawing(c, ctx); break;
          case 'object': this.warn('embedded'); break;
          case 'AlternateContent': visit((child(c, 'Choice') ?? child(c, 'Fallback'))?.children ?? []); break;
        }
      }
    };
    const first = ctx.inline.length;
    visit(r.children);
    if (this.changes.length) for (const n of ctx.inline.slice(first)) if (n.type !== 'text' && n.type !== 'pageBreak') n.marks = [...(n.marks ?? []), ...this.changes];
  }

  private marks(p: RunProps, heading: number, link: string | null): Mark[] {
    const marks: Mark[] = [], h = HEADINGS[heading - 1];
    // Headings are bold and coloured by the editor's own style, so only differences are written down.
    if (p.bold && !h) marks.push({ type: 'bold' });
    if (p.italic && !h?.italic) marks.push({ type: 'italic' });
    if (p.underline && !link) marks.push({ type: 'underline' });
    if (p.strike) marks.push({ type: 'strike' });
    if (p.script) marks.push({ type: p.script === 'sub' ? 'subscript' : 'superscript' });
    const color = p.color ?? '#000000', size = p.size ?? 10, font = cleanFont(p.font);
    const style = defined({
      color: color !== (h?.color ?? '#000000') && !link ? color : undefined,
      fontSize: size !== (h?.size ?? this.meta.fontSize) ? `${size}pt` : undefined,
      fontFamily: font && font !== this.meta.font ? font : undefined,
    });
    if (Object.keys(style).length) marks.push({ type: 'textStyle', attrs: style });
    const highlight = p.highlight ?? p.background;
    if (highlight) marks.push({ type: 'highlight', attrs: { color: highlight } });
    if (link) marks.push({ type: 'link', attrs: { href: link } });
    marks.push(...this.changes);
    for (const id of this.openComments) { const mapped = this.commentIds.get(id); if (mapped) marks.push({ type: 'comment', attrs: { id: mapped } }); }
    return marks;
  }

  /** A colour of a drawing: written out, or one of the theme that is made lighter or darker. */
  private paint(f: El | undefined): string | null {
    const own = child(f, 'srgbClr'), named = child(f, 'schemeClr'), s = named?.attrs.val ?? '', base = hex(own?.attrs.val) ?? hex(this.theme[{ bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }[s] ?? s]); if (!base) return null;
    const part = (name: string, usual: number) => { const v = Number(val(own ?? named, name)); return Number.isFinite(v) ? v / 100_000 : usual; }, mod = part('lumMod', 1), off = part('lumOff', 0);
    return `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(base.slice(i, i + 2), 16) * mod + 255 * off))).toString(16).padStart(2, '0')).join('')}`;
  }
  private drawing(d: El, ctx: Parameters<Importer['inlines']>[1]) {
    const diagram = this.mine?.(d); if (diagram) { const alt = find(d, 'docPr')?.attrs.descr ?? '', { data, width, height } = diagram; ctx.inline.push({ type: 'chart', attrs: { data, width, height, alt: alt === chartWords(data) ? '' : alt.slice(0, 1000) } }); return; }
    const found = findAll(d, 'txbxContent'); if (found.length) {
      this.warn('textbox'); const across = Number(find(d, 'extent')?.attrs.cx) / 9525, spot = find(d, 'positionH'), css = find(d, 'shape')?.attrs.style ?? '', wide = across || Number(/(?:^|;)width:([\d.]+)pt/.exec(css)?.[1]) / 0.75 || this.room;
      const far = child(spot, 'posOffset'), from = far ? Number(textOf(far)) / 9525 - (spot!.attrs.relativeFrom === 'page' ? 96 : 0) : (Number(/margin-left:(-?[\d.]+)pt/.exec(css)?.[1]) || 0) / 0.75, how = child(spot, 'align'), align = how ? textOf(how).trim() : /mso-position-horizontal:(\w+)/.exec(css)?.[1], side = find(d, 'wrapTopAndBottom') || align === 'center' ? null : align === 'right' || align === 'outside' || from + wide / 2 > this.room / 2 ? 'right' : 'left';
      for (const text of found) {
        const shape = findAll(d, 'wsp').find((s) => findAll(s, 'txbxContent').includes(text)), pr = child(shape, 'spPr'), paint = (e: El | undefined) => this.paint(child(e, 'solidFill'));
        const content = this.blocks(text.children, ctx.part); if (!content.some((n) => plainText(n) || [...walk(n)].some((x) => x.type === 'image' || x.type === 'chart'))) continue;
        ctx.boxes.push(this.box(content, found.length > 1 ? this.room : wide, found.length > 1 ? null : side, { fill: paint(pr), line: child(child(pr, 'ln'), 'noFill') ? null : paint(child(pr, 'ln')) ?? (pr ? null : '#4a5568') }));
      }
    }
    const chart = find(d, 'chart'), link = chart && this.rels(ctx.part).get(chart.attrs.id ?? ''), made = link && !link.external ? this.charts.get(link.target) : undefined;
    if (made?.charts.length) { if (made.lost) this.warn('chart'); const several = made.charts.length; if (several > 1) this.warn('scales'); const box = find(d, 'extent')?.attrs, px = (v: string | undefined, usual: number) => Math.round(Math.max(60, Math.min(2000, Number(v) / 9525 || usual))); const alt = find(d, 'docPr')?.attrs.descr ?? ''; if (made.plain) this.warn('chartStyle'); if (child(d, 'anchor')) this.warn('floating'); for (const one of made.charts) ctx.inline.push({ type: 'chart', attrs: { data: one, width: px(box?.cx, 560), height: several > 1 ? Math.max(160, Math.round(px(box?.cy, 320) / several)) : px(box?.cy, 320), alt: alt === chartWords(one) ? '' : alt.slice(0, 1000) } }); return; }
    if (chart || find(d, 'relIds')) this.warn('chart');
    if (find(d, 'OLEObject')) this.warn('embedded');
    const anchored = !!child(d, 'anchor'), extent = find(d, 'extent')?.attrs, alt = find(d, 'docPr')?.attrs.descr;
    const refs = [...findAll(d, 'blip').map((b) => b.attrs.embed), ...findAll(d, 'imagedata').map((i) => i.attrs.id)];
    const pic = find(d, 'pic'), size = Number(child(child(child(pic, 'spPr'), 'xfrm'), 'ext')?.attrs.cx) || Number(extent?.cx);
    const spot = find(d, 'positionH'), across = (Number(extent?.cx) || 0) / 9525, far = child(spot, 'posOffset'), from = far ? Number(textOf(far)) / 9525 - (spot!.attrs.relativeFrom === 'page' ? 96 : 0) : 0, how = child(spot, 'align') ? textOf(child(spot, 'align')!).trim() : null, wraps = ['wrapSquare', 'wrapTight', 'wrapThrough'].some((w) => find(d, w));
    const side = !anchored || !wraps || across > this.room * 0.9 ? null : how === 'right' || how === 'outside' || (!how && from + across / 2 > this.room / 2) ? 'right' : 'left', placed = side && how !== 'center' && (how || Math.min(Math.abs(from), Math.abs(from + across - this.room)) < 20);
    const shape = lookIn(pic, (f) => this.paint(f)), free = this.freely(d, anchored, size / 9525, shape.turn ?? 0), look = { ...pictureAttrs(free ?? { side }), ...shape };
    for (const ref of refs) {
      const rel = this.rels(ctx.part).get(ref ?? '');
      const picture = rel && !rel.external ? this.pictures.get(rel.target) : null;
      if (!picture) { this.warn('picture'); continue; }
      if (anchored && !placed && !free) this.warn('floating');
      let width = size ? Math.round(size / 9525) : undefined;
      if (!width) { const css = /width:([\d.]+)pt/.exec(find(d, 'shape')?.attrs.style ?? ''); if (css) width = Math.round(Number(css[1]) / 0.75); }
      const made: Node = { type: 'image', attrs: { asset: picture.asset, alt: alt ?? '', ...(width ? { width } : {}), ...look } }; if (free) ctx.inline.unshift(made); else ctx.inline.push(made);
    }
  }
  /** The place of a picture that the text does not make room for, or null when it has none that Baobab can hold. */
  private freely(d: El, anchored: boolean, w: number, turn: number): Partial<PictureLook> | null {
    const anchor = child(d, 'anchor'); if (!anchored || !anchor || !find(d, 'wrapNone') || !w) return null;
    const extent = find(d, 'extent')?.attrs, h = Number(child(child(child(find(d, 'pic'), 'spPr'), 'xfrm'), 'ext')?.attrs.cy) / 9525 || Number(extent?.cy) / 9525 || 0, spot = (name: string) => { const p = find(d, name), off = child(p, 'posOffset'), how = child(p, 'align'); return { from: p?.attrs.relativeFrom ?? '', off: off ? Number(textOf(off)) / 9525 || 0 : null, how: how ? textOf(how).trim() : null }; };
    const across = spot('positionH'), down = spot('positionV'), { left, top } = this.corner, [rw, rh] = roomOf(w, h, turn); let x: number, y: number;
    if (across.off !== null) { if (across.from === 'page') x = across.off - left; else if (/^(column|margin|character)$/.test(across.from)) x = across.off; else return null; } else x = across.how === 'right' || across.how === 'outside' ? this.room - w : across.how === 'center' ? (this.room - w) / 2 : 0;
    // From the top of the page the place is only known in the first paragraph.
    if (/^(paragraph|line)$/.test(down.from)) y = down.off ?? 0; else if (this.first && down.off !== null && /^(page|margin)$/.test(down.from)) y = down.off - (down.from === 'page' ? top : 0); else return null;
    return { side: ['1', 'true'].includes(anchor.attrs.behindDoc ?? '') ? 'behind' : 'front', x: Math.round(x - (rw - w) / 2), y: Math.round(y - (rh - h) / 2) };
  }

  private table(t: El, part: string): Node {
    const tblPr = child(t, 'tblPr'), grid = all(child(t, 'tblGrid'), 'gridCol').map((g) => Math.round((points(g.attrs.w) ?? 0) / 0.75));
    const borders = child(tblPr, 'tblBorders') ?? this.chain(val(tblPr, 'tblStyle')).findLast((s) => s.borders)?.borders;
    const visible = (b: El | undefined) => !!b?.children.some((s) => s.attrs.val && !['nil', 'none'].includes(s.attrs.val));
    const cellBorders = findAll(t, 'tcBorders').some(visible);
    interface Cell { node: Node; col: number; span: number }
    const open = new Map<number, Node>(); // cells still growing downwards, by column
    const rows: Node[] = [];
    let columns = grid.length;
    const rowEls: El[] = [];
    const collect = (list: El[]) => { for (const e of list) { if (e.name === 'tr') rowEls.push(e); else if (e.name === 'sdt') collect(child(e, 'sdtContent')?.children ?? []); else if (e.name === 'ins') collect(e.children); } };
    collect(t.children);
    const ends: number[] = [], byColumn: { cell: Node; row: Record<string, unknown> }[][] = [];
    for (const tr of rowEls) {
      const trPr = child(tr, 'trPr'), header = on(child(trPr, 'tblHeader'));
      const waits = Object.fromEntries(([['added', 'ins'], ['gone', 'del']] as const).flatMap(([k, name]) => { const m = child(trPr, name); return m ? [[k, sign(authorOf(m))]] : []; }));
      const cells: Cell[] = [];
      let col = 0;
      const blank = (n: number) => { for (let i = 0; i < n; i++) cells.push({ node: { type: 'tableCell', content: [{ type: 'paragraph' }] }, col: col++, span: 1 }); };
      blank(Number(val(trPr, 'gridBefore') ?? 0));
      const tcs = tr.children.flatMap((e) => (e.name === 'tc' ? [e] : e.name === 'sdt' ? all(child(e, 'sdtContent'), 'tc') : []));
      for (const tc of tcs) {
        const tcPr = child(tc, 'tcPr'), span = Math.max(1, Number(val(tcPr, 'gridSpan') ?? 1)), merge = child(tcPr, 'vMerge'); if (child(tcPr, 'cellMerge')) this.warn('tracked');
        if (merge && merge.attrs.val !== 'restart' && open.has(col)) {
          const above = open.get(col)!;
          above.attrs = { ...above.attrs, rowspan: (above.attrs?.rowspan ?? 1) + 1 };
          col += span;
          continue;
        }
        const fill = hex(child(tcPr, 'shd')?.attrs.fill), content = this.blocks(tc.children, part);
        const widths = grid.slice(col, col + span);
        const node: Node = {
          type: header ? 'tableHeader' : 'tableCell',
          attrs: defined({ colspan: span, rowspan: 1, colwidth: widths.length === span && widths.every((w) => w > 0) ? widths : null, background: fill, ...(span === 1 ? Object.fromEntries(([['added', 'cellIns'], ['gone', 'cellDel']] as const).flatMap(([k, name]) => { const m = child(tcPr, name); return m ? [[k, sign(authorOf(m))]] : []; })) : {}) }),
          content: content.length ? content : [{ type: 'paragraph' }],
        };
        if (merge) open.set(col, node); else for (let c = col; c < col + span; c++) open.delete(c);
        cells.push({ node, col, span }); if (span === 1) (byColumn[col] ??= []).push({ cell: node, row: waits });
        col += span;
      }
      ends.push(col);
      columns = Math.max(columns, col);
      if (cells.length) rows.push({ type: 'tableRow', ...(Object.keys(waits).length ? { attrs: waits } : {}), content: cells.map((c) => c.node) });
      else {
        // Every cell of this row belongs to a cell above. Such a row has no height of its own, so take it back out.
        for (const node of new Set(open.values())) if ((node.attrs?.rowspan ?? 1) > 1) node.attrs!.rowspan--;
        ends.pop();
      }
    }
    // Cells can wait only as a whole column. Single ones that came or go stay as they are.
    for (const list of byColumn) for (const k of ['added', 'gone'] as const) if (list?.some((x) => x.cell.attrs?.[k]) && !list.every((x) => x.cell.attrs?.[k] || x.row.added || x.row.gone)) { this.warn('tracked'); for (const x of list) delete x.cell.attrs?.[k]; }
    // Rows that stop short are filled, because the editor needs every row to be the same width.
    rows.forEach((row, i) => { for (let c = ends[i]!; c < columns; c++) row.content!.push({ type: 'tableCell', content: [{ type: 'paragraph' }] }); });
    if (!rows.length) return { type: 'paragraph' };
    // A single cell that stands freely, with the text running past it, is a box. So is every one that Baobab wrote.
    const free = child(tblPr, 'tblpPr'), only = rows.length === 1 && rows[0]!.content?.length === 1 ? rows[0]!.content[0]! : null; if (only && (val(tblPr, 'tblStyle') === BOX_STYLE || free)) {
      const top = [child(borders, 'top'), find(find(t, 'tcBorders'), 'top')].find((b) => b && !['nil', 'none'].includes(b.attrs.val ?? 'nil')), x = (points(free?.attrs.tblpX) ?? 0) / 0.75 - (free?.attrs.horzAnchor === 'page' ? 96 : 0), wide = grid[0] ?? this.room;
      return this.box(only.content ?? [], wide, /right|outside/.test(free?.attrs.tblpXSpec ?? '') || x + wide / 2 > this.room / 2 ? 'right' : free ? 'left' : null, { fill: only.attrs?.background ?? null, line: top ? hex(top.attrs.color) ?? '#4a5568' : null });
    }
    return { type: 'table', attrs: { borders: visible(borders) || cellBorders }, content: rows };
  }
}

/** The symbol-font characters Word uses most, as ordinary Unicode. */
const SYMBOLS: Record<number, string> = { 0xb7: '•', 0xa7: '▪', 0xfc: '✓', 0xfb: '✗', 0xe0: '→', 0xdf: '←', 0xa8: '□', 0xfe: '☑', 0x6f: '□', 0x4a: '☺' };

/** Joins neighbouring pieces of text that look the same; Word splits sentences into many runs. */
function merge(nodes: Node[]): Node[] {
  const out: Node[] = [];
  for (const n of nodes) {
    const last = out.at(-1);
    if (n.type === 'text' && last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(n.marks ?? [])) last.text += n.text!;
    else out.push({ ...n });
  }
  return out;
}
