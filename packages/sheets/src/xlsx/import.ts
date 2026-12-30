/** Opens Excel files. Everything that cannot be kept is reported, never dropped in silence. */
import { cleanScenario, fromDataTable, MOST_SCENARIOS } from '../whatif.ts';
import { strFromU8, unzipSync } from 'fflate';
import { imageType, sha256Hex, SIDES, spotSide } from '@baobab/docs';
import { all, child, find, findAll, parseXml, textOf, val, type El } from '@baobab/docs/xml';
import { runsFrom, type PartLook } from '../runs.ts';
import { colorIn, readShape, ungroup } from './shapes.ts';
import { lookIn } from '@baobab/docs/picturexml';
import { ownColors } from '../chart.ts';
import '../arrays.ts';
import { FUNCTIONS } from '../functions.ts';
import { encode, parse, plainPlaces, shift, tokens, visit } from '../formula.ts';
import type { Thing } from '../things.ts';
import { address, columnNames, TABLE_LOOKS, chartCan, CHART_KINDS, cleanLook, type ChartLook, type Table, type TableLook, cleanStyle, COL_WIDTH, colName, quoteSheet, type EntryKind, type EntryTest, type ListRule, DEFAULT_COLS, DEFAULT_ROWS, emptySheet, inside, MAX_CELLS, MAX_COLS, MAX_ROWS, parseAddress, parseRange, rangeName, ROW_HEIGHT, rodEnds, dockOn, sideOf, type Post, type BorderKind, type Cell, type Chart, type ChartKind, type IconSet, type Line, type Rect, type Rule, type RuleKind, type Scalar, type Shape, type Sheet, type Style, type Workbook } from '../model.ts';
import { ERROR_CODES, isDateFormat, show } from '../values.ts';
import { validName } from '../names.ts';
import { safeLink } from '../tools.ts';
import { cleanPaper, MARGINS, marginsOf, PAPERS, PX, zonesIn, type Margins, type PaperLogo, type SheetPaper } from '../paper.ts';

export class XlsxError extends Error {}
/** Takes away the marks Excel puts before newer functions and the names inside LET, and writes A1# and @ the way people type them. */
const plainer = (f: string) => f.replace(/_xlfn\.ANCHORARRAY\(([^()]*)\)/gi, '$1#').replace(/_xlfn\.SINGLE\(([^()]*)\)/gi, '@$1').replace(/_xlfn\.SINGLE\(/gi, '@(').replace(/_xlfn\.|_xlws\.|_xlpm\.|_xleta\./g, '');
/** A plain formula such as A1:A9*2 means the cell beside it, unless the file says that it fills several cells. */
function beside(f: string): string {
  let t; try { t = tokens(f); } catch { return f; }
  let depth = 0; const calls: boolean[] = [];
  return t.map((x, i) => { if (x.s === '(') { calls.push(t[i - 1]?.k === 'call' || t[i - 1]?.s === '@'); if (calls.at(-1)) depth++; } else if (x.s === ')' && calls.pop()) depth--; return !depth && (x.k === 'cols' || x.k === 'rows' || (x.k === 'table' && !/@|#(?:this row|totals|headers)/i.test(x.s)) || (x.k === 'a1' && t[i + 1]?.s === ':')) && t[i - 1]?.s !== ':' && t[i - 1]?.s !== '@' ? `@${x.s}` : x.s; }).join('');
}
interface Said { text: string; parts?: { text: string; look: PartLook | null }[] }
const WARNINGS = {
  functions: 'Some formulas use functions Baobab Sheets does not have yet. The results saved in the file are shown, and they do not change.',
  formulas: 'Some formulas use tables, other files or places Baobab Sheets does not know. Their last results were kept as plain values.',
  charts: 'Some charts are of a kind Baobab Sheets cannot draw. They were left out.',
  scales: 'Charts with two scales, or of several kinds at once, became one chart for each.',
  chartStyle: 'Charts keep their numbers, kind and colours, but not their fonts, effects and the colours of single columns.',
  pictures: 'Some shapes and pictures were left out.',
  shapes: 'Shapes and text boxes keep their words, form and colours, but some lost an effect, their exact form or words in several styles.',
  pivot: 'Pivot tables became plain cells.',
  tables: 'A table without a heading row became plain cells.',
  validation: 'Some rules about what may be typed were left out.',
  conditional: 'Some conditional formats were left out.',
  filter: 'Some filter conditions were left out. The rows they hid are still hidden.',
  protection: 'The password of a locked sheet or file was left out. Locked sheets stay locked, but anyone who may change the file can unlock them.',
  macros: 'Macros were left out.',
  paper: 'Some settings for printing were made simpler.',
  links: 'Some links could not be kept. The cells they were on keep their text.',
  large: 'Colours and lines beyond row 100 000 or column 1000 were left out. There was nothing written there.',
} as const;
type Code = keyof typeof WARNINGS;
export interface SheetWarning { code: string; message: string }

const LIMIT_BYTES = 400 * 1024 * 1024, LIMIT_ENTRIES = 5000;
/** Formats Excel refers to by number alone. */
const FORMATS: Record<number, string> = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '"$"#,##0;-"$"#,##0', 6: '"$"#,##0;[Red]-"$"#,##0', 7: '"$"#,##0.00;-"$"#,##0.00', 8: '"$"#,##0.00;[Red]-"$"#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm', 37: '#,##0;(#,##0)', 38: '#,##0;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 41: '#,##0;(#,##0);"-"', 42: '"$"#,##0;("$"#,##0);"-"', 43: '#,##0.00;(#,##0.00);"-"', 44: '"$"#,##0.00;("$"#,##0.00);"-"', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@' };
const INDEXED = '000000 ffffff ff0000 00ff00 0000ff ffff00 ff00ff 00ffff 000000 ffffff ff0000 00ff00 0000ff ffff00 ff00ff 00ffff 800000 008000 000080 808000 800080 008080 c0c0c0 808080 9999ff 993366 ffffcc ccffff 660066 ff8080 0066cc ccccff 000080 ff00ff ffff00 00ffff 800080 800000 008080 0000ff 00ccff ccffff ccffcc ffff99 99ccff ff99cc cc99ff ffcc99 3366ff 33cccc 99cc00 ffcc00 ff9900 ff6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ');

export async function importXlsx(bytes: Uint8Array, fileName = 'spreadsheet.xlsx'): Promise<{ workbook: Workbook; warnings: SheetWarning[]; assets: Map<string, Uint8Array> }> {
  let files: Record<string, Uint8Array>;
  try {
    let total = 0, entries = 0;
    files = unzipSync(bytes, { filter: (f) => { total += f.originalSize; if (++entries > LIMIT_ENTRIES || total > LIMIT_BYTES) throw new XlsxError('This file is too large to open safely.'); return !/\.(bin|emf|wmf)$/i.test(f.name) || /vbaProject/.test(f.name); } });
  } catch (error) {
    if (error instanceof XlsxError) throw error;
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new XlsxError('This is an older .xls file, or it is protected with a password. Open it in the program that made it, save it as .xlsx without a password, and try again.');
    throw new XlsxError('This is not an Excel spreadsheet, or it is damaged.');
  }
  try { const reader = new Reader(files), out = reader.read(fileName.replace(/\.[^.]+$/, '').slice(0, 200) || 'Untitled spreadsheet'), assets = new Map<string, Uint8Array>(), ids = new Map<string, string>(); for (const p of out.workbook.sheets.flatMap((s): { asset: string }[] => [...(s.pictures ?? []), ...(s.paper?.logo ? [s.paper.logo] : [])])) { let id = ids.get(p.asset); if (!id) { const b = files[p.asset]!; ids.set(p.asset, id = await sha256Hex(b)); assets.set(id, b); } p.asset = id; } return { ...out, assets }; } catch (error) {
    if (error instanceof XlsxError) throw error;
    throw new XlsxError('This spreadsheet could not be read. It may be damaged.', { cause: error });
  }
}

const on = (v: string | undefined, missing = false) => (v === undefined ? missing : v === '1' || v === 'true');
const resolve = (base: string, target: string) => { if (target.startsWith('/')) return target.slice(1); const parts = base.split('/').slice(0, -1); for (const p of target.split('/')) if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); return parts.join('/'); };
const unescape = (s: string) => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));

class Reader {
  private files: Record<string, Uint8Array>; private warnings = new Set<Code>(); private theme: string[] = []; private shared: Said[] = []; private looks: Style[] = []; private diffs: Style[] = []; private base1904 = false; private names: string[] = []; private digit = 7;
  constructor(files: Record<string, Uint8Array>) { this.files = files; }
  private places = new Map<string, string>();
  /** The cells behind a name Excel hides, which its newer charts use. */
  private hidden(name: string) { return this.places.get(name); }
  private warn(c: Code) { this.warnings.add(c); }
  private part(path: string): El | undefined { const f = this.files[path] ?? this.files[Object.keys(this.files).find((k) => k.toLowerCase() === path.toLowerCase()) ?? '']; return f && parseXml(strFromU8(f)); }
  private links(path: string): { id: string; type: string; target: string; outside?: string }[] {
    const cut = path.lastIndexOf('/') + 1, rels = this.part(`${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`);
    return all(rels, 'Relationship').map((r) => ({ id: r.attrs.Id ?? '', type: (r.attrs.Type ?? '').split('/').pop()!, target: r.attrs.TargetMode === 'External' ? '' : resolve(path, r.attrs.Target ?? ''), ...(r.attrs.TargetMode === 'External' ? { outside: r.attrs.Target ?? '' } : {}) }));
  }

  read(title: string): { workbook: Workbook; warnings: SheetWarning[] } {
    const main = this.links('').find((r) => r.type === 'officeDocument')?.target ?? 'xl/workbook.xml', book = this.part(main);
    if (!book || book.name !== 'workbook') throw new XlsxError('This is not an Excel spreadsheet. It may be a document or a presentation.');
    const links = this.links(main), by = (type: string) => links.find((r) => r.type === type)?.target;
    this.base1904 = on(child(book, 'workbookPr')?.attrs.date1904);
    if (Object.keys(this.files).some((f) => /vbaProject/i.test(f))) this.warn('macros');
    if (child(book, 'workbookProtection')) this.warn('protection');
    this.readTheme(by('theme')); this.readStyles(by('styles')); this.readShared(by('sharedStrings'));
    const list = all(child(book, 'sheets'), 'sheet').map((s) => ({ s, link: links.find((r) => r.id === s.attrs.id) })).filter((x) => x.link?.type === 'worksheet');
    if (!list.length) throw new XlsxError('This file has no sheets with cells.');
    this.names = list.map(({ s }) => s.attrs.name ?? 'Sheet');
    // Formulas on any sheet can name the tables of another, so all tables are read first.
    for (const { link } of list) for (const l of this.links(link!.target)) if (l.type === 'table') this.table(l.target);
    const names: Record<string, string> = {}, listed = all(child(book, 'definedNames'), 'definedName');
    for (const n of listed) if (/^(?:_xlfn\.)?LAMBDA\(/i.test(textOf(n)) && n.attrs.name) this.called.add(n.attrs.name.toUpperCase());
    for (const p of links) if (p.type === 'person') for (const x of all(this.part(p.target), 'person')) this.people.set(x.attrs.id ?? '', x.attrs.displayName ?? '');
    for (const n of listed) if (n.attrs.name && !/^_xlnm\./.test(n.attrs.name) && !on(n.attrs.hidden) && n.attrs.localSheetId === undefined && this.readable(textOf(n)) === 'yes') names[n.attrs.name] = plainer(textOf(n));
    for (const n of listed) if (/^_xlchart\./.test(n.attrs.name ?? '')) this.places.set(n.attrs.name!, textOf(n));
    // What is printed, and what stands again on every page.
    for (const n of listed) { const what = /^_xlnm\.(Print_Area|Print_Titles)$/.exec(n.attrs.name ?? '')?.[1], sheet = this.names[Number(n.attrs.localSheetId)]; if (!what || !sheet) continue; const parts = textOf(n).split(/,(?=(?:[^']*'[^']*')*[^']*$)/).map((x) => x.slice(x.lastIndexOf('!') + 1).replaceAll('$', '')), now = this.printed.get(sheet) ?? {}; if (what === 'Print_Area') { if (parts.length > 1) this.warn('paper'); now.area = parts[0]; } else for (const x of parts) if (/^\d+:\d+$/.test(x)) now.rows = x; else if (/^[A-Z]+:[A-Z]+$/.test(x)) now.cols = x; this.printed.set(sheet, now); }
    let left = MAX_CELLS;
    const sheets = list.map(({ s, link }, i) => { const sheet = this.sheet(link!.target, s.attrs.name ?? `Sheet${i + 1}`, `s${i + 1}`, left); left -= Object.values(sheet.cells).filter((c) => c.v !== undefined || c.f !== undefined).length; if (s.attrs.state && s.attrs.state !== 'visible') sheet.hidden = 1; return sheet; });
    if (sheets.every((s) => s.hidden)) delete sheets[0]!.hidden;
    return { workbook: { meta: { title }, sheets, names }, warnings: [...this.warnings].map((code) => ({ code, message: WARNINGS[code] })) };
  }

  // ---- Looks --------------------------------------------------------------------------------------------------------------

  private readTheme(path: string | undefined) {
    const scheme = path ? find(this.part(path), 'clrScheme') : undefined, c = (n: string) => { const e = child(scheme, n), s = e?.children.find((x) => x.name !== '#text'); return (s?.attrs.lastClr ?? s?.attrs.val ?? '000000').toLowerCase(); };
    // Excel counts the light colours first, although the file lists the dark ones first.
    this.theme = scheme ? ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map(c) : ['ffffff', '000000', 'e7e6e6', '44546a', '5b9bd5', 'ed7d31', 'a5a5a5', 'ffc000', '4472c4', '70ad47', '0563c1', '954f72'];
  }
  private color(e: El | undefined): string | undefined {
    if (!e || on(e.attrs.auto)) return undefined;
    let hex = e.attrs.rgb ? e.attrs.rgb.slice(-6) : e.attrs.theme !== undefined ? this.theme[Number(e.attrs.theme)] : e.attrs.indexed !== undefined ? INDEXED[Number(e.attrs.indexed)] : undefined;
    if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;
    const tint = Number(e.attrs.tint ?? 0);
    if (tint) hex = tinted(hex, tint);
    return `#${hex.toLowerCase()}`;
  }
  private font(f: El | undefined, usual?: Style): Style {
    if (!f) return {};
    const flag = (n: string) => { const e = child(f, n); return e && on(e.attrs.val, true) ? 1 as const : undefined; }, size = Number(val(f, 'sz')), font = val(f, 'name') ?? val(f, 'rFont'), color = this.color(child(f, 'color'));
    const s: Style = { ...(flag('b') ? { b: 1 } : {}), ...(flag('i') ? { i: 1 } : {}), ...(child(f, 'u') && val(f, 'u') !== 'none' ? { u: 1 } : {}), ...(flag('strike') ? { s: 1 } : {}), ...(size ? { size } : {}), ...(font ? { font } : {}), ...(color && color !== '#000000' ? { color } : {}) };
    if (usual) { if (s.font === usual.font) delete s.font; if (s.size === usual.size) delete s.size; }
    return s;
  }
  private fill(f: El | undefined, diff = false): Style {
    const p = child(f, 'patternFill'); if (!p || (!diff && (p.attrs.patternType ?? 'none') === 'none')) return {};
    // In conditional formats a solid colour is written as the background.
    const c = this.color(child(p, diff ? 'bgColor' : 'fgColor')) ?? (diff ? this.color(child(p, 'fgColor')) : undefined);
    return c ? { fill: c } : p.attrs.patternType === 'gray125' ? {} : {};
  }
  private border(b: El | undefined): Style {
    const s: Style = {};
    for (const [side, k] of [['top', 'bt'], ['right', 'br'], ['bottom', 'bb'], ['left', 'bl']] as const) { const e = child(b, side), kind = e?.attrs.style; if (!kind || kind === 'none') continue; const as: BorderKind = /^thick$/.test(kind) ? 'thick' : /double/.test(kind) ? 'double' : /^medium/.test(kind) ? 'medium' : /dash/i.test(kind) ? 'dashed' : /dotted|hair/.test(kind) ? 'dotted' : 'thin'; s[k] = `${as} ${this.color(child(e, 'color')) ?? '#000000'}`; }
    return s;
  }
  private align(a: El | undefined): Style {
    if (!a) return {};
    const h = ({ left: 'left', center: 'center', right: 'right', centerContinuous: 'center' } as Record<string, Style['h']>)[a.attrs.horizontal ?? ''], v = ({ top: 'top', center: 'middle' } as Record<string, Style['v']>)[a.attrs.vertical ?? ''], indent = Number(a.attrs.indent);
    return { ...(h ? { h } : {}), ...(v ? { v } : {}), ...(on(a.attrs.wrapText) ? { wrap: 1 } : {}), ...(indent ? { indent } : {}) };
  }
  private readStyles(path: string | undefined) {
    const root = path ? this.part(path) : undefined, formats: Record<number, string> = { ...FORMATS };
    for (const f of all(child(root, 'numFmts'), 'numFmt')) formats[Number(f.attrs.numFmtId)] = simple(f.attrs.formatCode ?? '');
    const fonts = all(child(root, 'fonts'), 'font'), fills = all(child(root, 'fills'), 'fill'), borders = all(child(root, 'borders'), 'border'), usual = { font: val(fonts[0], 'name') ?? 'Calibri', size: Number(val(fonts[0], 'sz')) || 11 };
    // Baobab's own default is Calibri 11. Another default font is written on the cells, so that it is not lost.
    const keep: Style = { font: 'Calibri', size: 11 };
    this.digit = usual.size > 11 ? (usual.size / 11) * 7 : 7;
    this.looks = all(child(root, 'cellXfs'), 'xf').map((x) => { const nf = formats[Number(x.attrs.numFmtId ?? 0)]; return cleanStyle({ ...this.font(fonts[Number(x.attrs.fontId ?? 0)], keep), ...this.fill(fills[Number(x.attrs.fillId ?? 0)]), ...this.border(borders[Number(x.attrs.borderId ?? 0)]), ...this.align(child(x, 'alignment')), ...(nf ? { nf } : {}) }); });
    all(child(root, 'cellXfs'), 'xf').forEach((x, i) => { const p = child(x, 'protection'); if (p && !on(p.attrs.locked, true)) this.open.add(i); });
    this.diffs = all(child(root, 'dxfs'), 'dxf').map((d) => { const n = child(d, 'numFmt')?.attrs.formatCode, { size: _s, font: _f, ...font } = this.font(child(d, 'font')); return cleanStyle({ ...font, ...this.fill(child(d, 'fill'), true), ...this.border(child(d, 'border')), ...(n ? { nf: simple(n) } : {}) }); });
  }
  private open = new Set<number>();
  private readShared(path: string | undefined) {
    for (const si of all(path ? this.part(path) : undefined, 'si')) this.shared.push(this.rich(si));
  }
  /** A text, and its parts when it has several looks. */
  private rich(si: El): Said {
    const runs = all(si, 'r'); if (!runs.length) { const t = child(si, 't'); return { text: t ? unescape(textOf(t)) : '' }; }
    const parts = runs.map((r) => { const t = child(r, 't'), f = child(r, 'rPr'), up = val(f, 'vertAlign'); return { text: t ? unescape(textOf(t)) : '', look: f ? { ...this.font(f), ...(up === 'superscript' ? { up: 1 as const } : up === 'subscript' ? { up: -1 as const } : {}) } as PartLook : null }; }); return { text: parts.map((p) => p.text).join(''), parts };
  }

  // ---- Formulas --------------------------------------------------------------------------------------------------------------

  /** Whether Baobab understands a formula, lacks one of its functions, or cannot read it at all. */
  private called = new Set<string>(); private people = new Map<string, string>();
  private known = new Map<string, 'yes' | 'function' | 'no'>();
  private readable(f: string): 'yes' | 'function' | 'no' {
    f = plainer(f);
    // Formulas copied down a column differ only in their numbers.
    const k = f.replace(/\d+/g, '0'), before = this.known.get(k); if (before && !f.includes('"')) return before;
    let out: 'yes' | 'function' | 'no';
    try { const ast = parse(encode(f, plainPlaces(this.names, this.tables), '0')); out = [...visit(ast)].some((x) => x.t === 'call' && !FUNCTIONS[x.name] && !this.called.has(x.name)) ? 'function' : 'yes'; } catch { out = 'no'; }
    this.known.set(k, out);
    return out;
  }

  private tables: { name: string; cols: string[] }[] = []; private tableOf = new Map<string, Table>();
  private table(path: string) {
    const x = this.part(path), q = parseRange(x?.attrs.ref ?? ''), name = x?.attrs.displayName ?? x?.attrs.name ?? ''; if (!x || !q || q.c2 >= MAX_COLS || q.r2 >= MAX_ROWS) return;
    if (x.attrs.headerRowCount === '0' || !validName(name) || q.r2 === q.r1) { this.warn('tables'); return; }
    const info = child(x, 'tableStyleInfo'), style = info?.attrs.name ?? '', own = /^Baobab (\w+)$/.exec(style)?.[1], n = Number(/^TableStyle(?:Light|Medium|Dark)(\d+)$/.exec(style)?.[1]);
    const look: TableLook = own && Object.hasOwn(TABLE_LOOKS, own) ? own as TableLook : n ? (['grey', 'blue', 'gold', 'grey', 'gold', 'blue', 'green'] as const)[(n - 1) % 7]! : 'plain';
    this.tables.push({ name, cols: columnNames(all(child(x, 'tableColumns'), 'tableColumn').map((c) => unescape(c.attrs.name ?? ''))) });
    this.tableOf.set(path, { id: `t${this.tables.length}`, name, range: rangeName(q), look, ...(info && on(info.attrs.showRowStripes) ? { bands: 1 as const } : {}), ...(Number(x.attrs.totalsRowCount) ? { totals: 1 as const } : {}) });
  }

  // ---- One sheet ---------------------------------------------------------------------------------------------------------------

  private sheet(path: string, name: string, id: string, room: number): Sheet {
    const root = this.part(path), sheet = emptySheet(name, id);
    if (!root) return sheet;
    const links = this.links(path), shared = new Map<string, { f: string; r: number; c: number }>(), format = child(root, 'sheetFormatPr');
    let rows = 0, cols = 0, filled = 0; const spread: Rect[] = [], open: { r: number; c: number }[] = [];
    const tall = Number(format?.attrs.defaultRowHeight) || 0, wide = Number(format?.attrs.defaultColWidth) || 0;
    const width = (chars: number) => Math.max(1, Math.trunc(((256 * chars + Math.trunc(128 / this.digit)) / 256) * this.digit));
    // Rows of Excel's usual height get Baobab's, which leaves a little more air.
    const usual = (points: number) => [20, ROW_HEIGHT].includes(Math.round(points / 0.75));
    for (const row of all(child(root, 'sheetData'), 'row')) {
      const r = row.attrs.r ? Number(row.attrs.r) - 1 : rows;
      const line: Line = {}, h = Number(row.attrs.ht);
      if (h && (on(row.attrs.customHeight) || h > 30) && !usual(h)) line.size = Math.round(h / 0.75); if (on(row.attrs.hidden) || row.attrs.ht === '0') line.hidden = 1; if (on(row.attrs.customFormat) && Object.keys(this.looks[Number(row.attrs.s)] ?? {}).length) line.s = this.looks[Number(row.attrs.s)]!;
      if (Number(row.attrs.outlineLevel)) line.level = Math.min(7, Number(row.attrs.outlineLevel));
      let next = 0;
      for (const c of all(row, 'c')) {
        const p = c.attrs.r ? parseAddress(c.attrs.r) : { r, c: next }; if (!p) continue;
        next = p.c + 1; if (this.open.has(Number(c.attrs.s ?? 0)) && p.r < MAX_ROWS && p.c < MAX_COLS) open.push(p);
        const cell = this.cell(c, p, shared, spread);
        // What a formula elsewhere fills is worked out again, so only its look is kept.
        if (cell.v !== undefined && spread.some((q) => inside(q, p.r, p.c) && (q.r1 !== p.r || q.c1 !== p.c))) delete cell.v;
        const has = cell.v !== undefined || cell.f !== undefined;
        if (!has && !cell.s) continue;
        if (p.r >= MAX_ROWS || p.c >= MAX_COLS) { if (has) throw new XlsxError('This spreadsheet is too large. Baobab Sheets can hold 100 000 rows and 1000 columns on a sheet.'); this.warn('large'); continue; }
        if (has && ++filled > room) throw new XlsxError('This spreadsheet is too large. Baobab Sheets can hold 300 000 filled cells.');
        sheet.cells[address(p.r, p.c)] = cell; cols = Math.max(cols, p.c + 1); rows = Math.max(rows, p.r + 1);
      }
      if (r < MAX_ROWS && Object.keys(line).length) { sheet.rowInfo[r] = line; if (r < rows + 500) rows = Math.max(rows, r + 1); }
    }
    for (const c of all(child(root, 'cols'), 'col')) {
      const from = Number(c.attrs.min) - 1, to = Math.min(Number(c.attrs.max) - 1, MAX_COLS - 1, Math.max(cols + 5, from, DEFAULT_COLS - 1)), look = this.looks[Number(c.attrs.style ?? 0)], line: Line = { ...(Number(c.attrs.width) && width(Number(c.attrs.width)) !== COL_WIDTH ? { size: width(Number(c.attrs.width)) } : {}), ...(on(c.attrs.hidden) ? { hidden: 1 } : {}), ...(look && Object.keys(look).length ? { s: look } : {}) };
      if (Number(c.attrs.outlineLevel)) line.level = Math.min(7, Number(c.attrs.outlineLevel));
      if (Object.keys(line).length) for (let i = from; i <= to; i++) sheet.colInfo[i] = { ...line };
      if (to < 200) cols = Math.max(cols, to + 1);
    }
    if (wide && Math.abs(wide - 8.43) > 1.5 && width(wide) !== COL_WIDTH) for (let i = 0; i < Math.max(cols, DEFAULT_COLS); i++) sheet.colInfo[i] ??= { size: width(wide) };
    if (tall && on(format?.attrs.customHeight) && !usual(tall)) for (let i = 0; i < Math.min(Math.max(rows, DEFAULT_ROWS), 5000); i++) sheet.rowInfo[i] = { size: Math.round(tall / 0.75), ...sheet.rowInfo[i] };
    for (const m of all(child(root, 'mergeCells'), 'mergeCell')) { const q = parseRange(m.attrs.ref ?? ''); if (q && q.r2 < MAX_ROWS && q.c2 < MAX_COLS) { sheet.merges.push(rangeName(q)); rows = Math.max(rows, q.r2 + 1); cols = Math.max(cols, q.c2 + 1); } }
    const pane = find(child(root, 'sheetViews'), 'pane'); if (pane && /^frozen/.test(pane.attrs.state ?? '')) sheet.frozen = { rows: Math.min(50, Math.round(Number(pane.attrs.ySplit ?? 0))), cols: Math.min(20, Math.round(Number(pane.attrs.xSplit ?? 0))) };
    const tab = this.color(child(child(root, 'sheetPr'), 'tabColor')); if (tab) sheet.color = tab;
    for (const x of all(child(root, 'scenarios'), 'scenario').slice(0, MOST_SCENARIOS)) {
      const cells = all(x, 'inputCells').filter((c) => !on(c.attrs.deleted)).flatMap((c): [string, Scalar | null][] => { const v = c.attrs.val ?? '', a = (c.attrs.r ?? '').replaceAll('$', ''); return parseAddress(a) ? [[a, v === '' ? null : /^(TRUE|FALSE)$/i.test(v) ? /^t/i.test(v) : v.trim() && Number.isFinite(Number(v)) ? Number(v) : v]] : []; }), y = cleanScenario({ name: x.attrs.name, note: x.attrs.comment, cells }); if (y) (sheet.scenarios ??= []).push({ ...y, id: `c${sheet.scenarios?.length ?? 0}` });
    }
    const lock = child(root, 'sheetProtection');
    if (lock && on(lock.attrs.sheet)) {
      if (lock.attrs.password || lock.attrs.hashValue) this.warn('protection');
      // Runs of open cells in a column, joined with the same runs beside them.
      const list: Rect[] = [], by = new Map<number, number[]>(); for (const p of open) { const l = by.get(p.c); if (l) l.push(p.r); else by.set(p.c, [p.r]); }
      for (const x of all(child(root, 'cols'), 'col')) if (this.open.has(Number(x.attrs.style ?? -1))) for (let c = Number(x.attrs.min) - 1; c < Math.min(Number(x.attrs.max), cols, MAX_COLS); c++) { by.delete(c); list.push({ r1: 0, c1: c, r2: Math.min(MAX_ROWS, Math.max(DEFAULT_ROWS, rows + 50)) - 1, c2: c }); }
      const columns = list.length;
      for (const [c, all] of [...by].sort(([a], [b]) => a - b)) { all.sort((a, b) => a - b); let from = all[0]!; all.forEach((r, i) => { if (all[i + 1] === r + 1) return; const beside = list.find((q) => q.c2 === c - 1 && q.r1 === from && q.r2 === r); if (beside) beside.c2 = c; else list.push({ r1: from, c1: c, r2: r, c2: c }); from = all[i + 1] ?? 0; }); }
      for (const q of list.slice(columns)) { rows = Math.max(rows, Math.min(q.r2 + 1, rows + 50)); cols = Math.max(cols, q.c2 + 1); } sheet.protect = { open: list.slice(0, 2000).map(rangeName) };
    }
    this.hyperlinks(root, sheet, links); this.sparks(root, sheet);
    for (const l of links) { if (l.type === 'comments' && !links.some((x) => x.type === 'threadedComment')) this.comments(l.target, sheet); if (l.type === 'threadedComment') this.threads(l.target, sheet); if (l.type === 'table') { const x = this.tableOf.get(l.target); if (x) (sheet.tables ??= []).push(x); } if (l.type === 'pivotTable') this.warn('pivot'); if (l.type === 'drawing') this.drawing(l.target, sheet, !!wide && width(wide) === COL_WIDTH); }
    this.conditions(root, sheet); this.validation(root, sheet); this.filter(child(root, 'autoFilter') ?? child(this.part(links.find((l) => l.type === 'table')?.target ?? ''), 'autoFilter'), sheet);
    for (const c of sheet.charts) { const q = parseRange(c.range); if (q && !c.sheet) { rows = Math.max(rows, q.r2 + 1); cols = Math.max(cols, q.c2 + 1); } }
    sheet.rows = Math.min(MAX_ROWS, Math.max(DEFAULT_ROWS, rows + 50)); sheet.cols = Math.min(MAX_COLS, Math.max(DEFAULT_COLS, cols + 2));
    const paper = this.paper(root, sheet, links); if (paper) sheet.paper = paper;
    return sheet;
  }
  /** How the sheet is printed. A file that says nothing about it gets what Baobab does by itself. */
  private paper(root: El | undefined, sheet: Sheet, links: { id: string; target: string }[]): SheetPaper | undefined {
    const shown: string[] = [], setup = child(root, 'pageSetup'), a = setup?.attrs ?? {}, own = this.printed.get(sheet.name), edges = child(root, 'pageMargins')?.attrs, opts = child(root, 'printOptions')?.attrs ?? {}, hf = child(root, 'headerFooter'), fit = on(child(child(root, 'sheetPr'), 'pageSetUpPr')?.attrs.fitToPage), words = (n: string) => { const e = child(hf, n); if (!e) return undefined; const { zones, lost, pictures } = zonesIn(textOf(e)); if (lost) this.warn('paper'); for (const at of pictures ?? []) shown.push(`${'LCR'[at]}${n.endsWith('Header') ? 'H' : 'F'}${n.startsWith('first') ? 'FIRST' : n.startsWith('even') ? 'EVEN' : ''}`); return zones; };
    const stops = (n: string) => all(child(root, n), 'brk').filter((b) => on(b.attrs.man)).map((b) => Number(b.attrs.id)), size = ({ 1: 'Letter', 5: 'Legal', 8: 'A3', 9: 'A4', 11: 'A5' } as Record<string, keyof typeof PAPERS>)[a.paperSize ?? (setup ? '1' : '9')], mm = ['top', 'right', 'bottom', 'left'].map((k) => Number(edges?.[k]) * 25.4), margins = edges && mm.every(Number.isFinite) ? mm as Margins : undefined;
    if (!size || (fit && Number(a.fitToWidth ?? 1) === 0) || a.pageOrder === 'overThenDown') this.warn('paper');
    // The way the paper lies is kept only when Baobab would not choose it anyway.
    const side = a.orientation === 'landscape', used = Math.max(-1, ...Object.keys(sheet.cells).map((k) => parseAddress(k)!.c)), wide = Math.max(Array.from({ length: used + 1 }, (_, i) => (sheet.colInfo[i]?.hidden ? 0 : sheet.colInfo[i]?.size ?? COL_WIDTH)).reduce((x, y) => x + y, 0), ...[...sheet.charts, ...(sheet.pictures ?? []), ...(sheet.shapes ?? [])].map((o) => o.x + o.w)), room = PAPERS[size ?? 'A4'][0] * PX - ((margins?.[1] ?? MARGINS.usual[1]) + (margins?.[3] ?? MARGINS.usual[3])) * PX, near = (m: Margins) => (['narrow', 'wide'] as const).find((k) => MARGINS[k].every((n, i) => Math.abs(n - m[i]!) < 0.02)) ?? m;
    const header = words('oddHeader'), footer = words('oddFooter'), first = on(hf?.attrs.differentFirst), firstHeader = first ? words('firstHeader') : undefined, firstFooter = first ? words('firstFooter') : undefined, even = on(hf?.attrs.differentOddEven), evenHeader = even ? words('evenHeader') : undefined, evenFooter = even ? words('evenFooter') : undefined, logo = this.hung(shown, first, even, links.find((l) => l.id === child(root, 'legacyDrawingHF')?.attrs.id)?.target), same = (x?: string[], y?: string[]) => (x ?? []).join('\n').trim() === (y ?? []).join('\n').trim();
    const [across, down] = [Number(a.fitToWidth ?? 1), Number(a.fitToHeight ?? 1)], page = fit && across === 1 && down === 1, pages = fit && (across > 1 || down > 1), out = cleanPaper({ ...own, size, margins: margins && near(margins), ...(setup ? { turn: a.orientation && a.orientation !== 'default' && (!fit || page || side !== wide > room + 1) ? (side ? 'side' : 'upright') : undefined, fit: page ? 'page' : pages ? 'pages' : fit ? undefined : 'none', ...(pages ? { wide: across || 1, tall: down || undefined } : {}), scale: Number(a.scale ?? 100) } : {}), grid: on(opts.gridLines) ? 1 : undefined, heads: on(opts.headings) ? 1 : undefined, middle: on(opts.horizontalCentered) ? 1 : undefined, header, footer, ...(first && !(logo?.first && same(header, firstHeader) && same(footer, firstFooter)) ? { first: 1, firstHeader, firstFooter } : {}), ...(even ? { even: 1, evenHeader, evenFooter } : {}), rowBreaks: stops('rowBreaks'), colBreaks: stops('colBreaks') });
    // Its name becomes a fingerprint later. The room Baobab gave it is no margin of the person's own.
    if (logo) { out.logo = logo; for (const k of [undefined, 'narrow', 'wide'] as const) if (margins && marginsOf({ ...out, margins: k }).every((n, i) => Math.abs(n - margins[i]!) < 0.02)) { if (k) out.margins = k; else delete out.margins; break; } }
    return Object.keys(out).length ? out : undefined;
  }
  /** The picture of a header or footer. Its place is the name of its shape. */
  private hung(shown: string[], first: boolean, even: boolean, path: string | undefined): PaperLogo | undefined {
    if (!shown.length) return undefined; let root: El | undefined; try { root = path ? this.part(path) : undefined; } catch { /* Said below. */ }
    const links = path && root ? this.links(path) : [], found = shown.flatMap((name) => { const v = all(root, 'shape').find((x) => x.attrs.id === name), size = (k: string) => { const m = new RegExp(`(?:^|;)\\s*${k}:\\s*([\\d.]+)(pt|in|mm|cm|px)?`).exec(v?.attrs.style ?? ''); return m ? Number(m[1]) * ({ in: 25.4, mm: 1, cm: 10, px: 25.4 / 96 }[m[2] ?? ''] ?? 25.4 / 72) : 0; }, asset = links.find((l) => l.id === child(v, 'imagedata')?.attrs.relid)?.target, bytes = asset ? this.files[asset] : undefined, h = size('height'), w = size('width'); return v && asset && bytes && imageType(bytes) && h && w ? [{ name, asset, h, w, alt: v.attrs.alt ?? '' }] : []; });
    const l = found[0]; if (!l) { this.warn('paper'); return undefined; } const place = l.name.slice(0, 2), again = found.filter((x) => x.asset === l.asset && x.name.slice(0, 2) === place), everywhere = again.some((x) => x.name === place), h = Math.max(3, Math.min(72, l.h));
    if (again.length < shown.length || (everywhere && again.length < 1 + Number(first) + Number(even)) || h !== l.h) this.warn('paper');
    return { asset: l.asset, h, r: l.w / l.h, at: 'LCR'.indexOf(place[0]!) as 0 | 1 | 2, ...(place[1] === 'F' ? { foot: 1 } : {}), ...(everywhere ? {} : { first: 1 }), ...(l.alt ? { alt: l.alt } : {}) };
  }
  private printed = new Map<string, { area?: string; rows?: string; cols?: string }>();
  private cell(c: El, p: { r: number; c: number }, shared: Map<string, { f: string; r: number; c: number }>, spread: Rect[]): Cell {
    const type = c.attrs.t ?? 'n', v = child(c, 'v'), text = v ? textOf(v) : '', look = this.looks[Number(c.attrs.s ?? 0)], out: Cell = {};
    if (look && Object.keys(look).length) out.s = look;
    let value: Scalar | undefined, said: Said | undefined;
    if (type === 's') { said = this.shared[Number(text)]; value = said?.text ?? ''; } else if (type === 'inlineStr') { const is = child(c, 'is'); said = is ? this.rich(is) : undefined; value = said?.text ?? ''; } else if (type === 'str') value = unescape(text); else if (type === 'b') value = text === '1' || text === 'true'; else if (type === 'e') value = text; else if (type === 'd') { const t = Date.parse(text.endsWith('Z') ? text : `${text}Z`); if (!Number.isNaN(t)) value = t / 86_400_000 + 25_569; } else if (text !== '') { value = Number(text); if (!Number.isFinite(value)) value = undefined; else if (this.base1904 && isDateFormat(look?.nf)) value += 1462; }
    if (value === '') value = undefined;
    const f = child(c, 'f');
    if (f) {
      let source = textOf(f).trim(); const kind = f.attrs.t, si = f.attrs.si ?? '';
      if (kind === 'shared') { if (source) shared.set(si, { f: source, ...p }); else { const from = shared.get(si); if (from) try { source = shift(from.f, p.r - from.r, p.c - from.c); } catch { source = ''; } } }
      const many = kind === 'array' && (f.attrs.ref ?? '').includes(':'), state = source && kind !== 'dataTable' ? this.readable(source) : 'no';
      if (state === 'yes' || (state === 'function' && !many)) { out.f = kind === 'array' ? plainer(source) : beside(plainer(source)); const q = many && parseRange(f.attrs.ref!); if (q) spread.push(q); if (state === 'function') this.warn('functions'); if ((state === 'function' || /\bGETPIVOTDATA\(/i.test(source)) && value !== undefined) out.c = value; return out; }
      const table = kind === 'dataTable' ? parseRange(f.attrs.ref ?? '') : null, two = on(f.attrs.dt2D), one = (x?: string) => (x && parseAddress(x) ? x : null), made = table && fromDataTable(table, two ? { across: one(f.attrs.r1), down: one(f.attrs.r2) } : on(f.attrs.dtr) ? { across: one(f.attrs.r1), down: null } : { across: null, down: one(f.attrs.r1) });
      if (made && (!two || (one(f.attrs.r1) && one(f.attrs.r2))) && table!.r1 === p.r && table!.c1 === p.c) { out.f = made; spread.push(table!); return out; }
      this.warn('formulas');
    }
    if (type === 'e' && typeof value === 'string') { const code = ERROR_CODES.find((e) => e === value); if (code) out.f = code; else out.v = value; } else if (value !== undefined) { out.v = value; const runs = said?.parts && runsFrom(said.parts, out.s ?? {}); if (runs) out.s = { ...out.s, runs }; }
    return out;
  }

  /** The older comments, one text on a cell. Those Baobab wrote are taken apart again. */
  private comments(path: string, sheet: Sheet) {
    const root = this.part(path), who = all(child(root, 'authors'), 'author').map(textOf); let n = 0;
    for (const c of all(child(root, 'commentList'), 'comment')) {
      const p = parseAddress(c.attrs.ref ?? ''), body = child(c, 'text'); if (!p || p.r >= MAX_ROWS || p.c >= MAX_COLS || !body) continue;
      const runs = all(body, 'r'), text = unescape(runs.length ? runs.map((r) => { const t = child(r, 't'); return t ? textOf(t) : ''; }).join('') : textOf(body)).trim(), name = who[Number(c.attrs.authorId)] ?? ''; if (!text) continue;
      const parts = name && text.startsWith(`${name}:\n`) ? text.split(/\n(?=[^\n:]{1,80}:\n)/) : [text];
      parts.forEach((x, i) => { const m = parts.length > 1 || x.startsWith(`${name}:\n`) ? /^([^\n:]{1,80}):\n([\s\S]*)$/.exec(x) : null; (sheet.notes ??= []).push({ id: `${sheet.id}n${n++}`, cell: address(p.r, p.c), by: '', name: m ? m[1]! : name, at: i, text: (m ? m[2]! : x).slice(0, 10_000) }); });
    }
  }
  /** The newer comments, which are conversations. */
  private threads(path: string, sheet: Sheet) {
    let n = 0;
    for (const c of all(this.part(path), 'threadedComment')) { const p = parseAddress(c.attrs.ref ?? ''), t = child(c, 'text'), at = Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(c.attrs.dT ?? '') ? c.attrs.dT! : `${c.attrs.dT ?? ''}Z`); if (p && t && p.r < MAX_ROWS && p.c < MAX_COLS && textOf(t).trim()) (sheet.notes ??= []).push({ id: `${sheet.id}t${n++}`, cell: address(p.r, p.c), by: '', name: this.people.get(c.attrs.personId ?? '') ?? '', at: Number.isNaN(at) ? n : at, text: textOf(t).slice(0, 10_000), ...(on(c.attrs.done) ? { done: 1 as const } : {}) }); }
  }

  private conditions(root: El, sheet: Sheet) {
    let n = 0;
    const found: { rule: Rule; order: number }[] = [];
    for (const cf of all(root, 'conditionalFormatting')) for (const range of (cf.attrs.sqref ?? '').split(/\s+/)) {
      const q = parseRange(range), first = parseRange((cf.attrs.sqref ?? '').split(/\s+/)[0]!); if (!q || !first || q.c2 >= MAX_COLS) continue;
      q.r2 = Math.min(q.r2, Math.max(q.r1, DEFAULT_ROWS - 1, ...Object.keys(sheet.cells).length ? [Object.keys(sheet.cells).reduce((m, a) => Math.max(m, Number(/\d+$/.exec(a)![0]) - 1), 0)] : [0]));
      for (const r of all(cf, 'cfRule')) {
        // The formulas are written for the first cell of the first range.
        const f = all(r, 'formula').map((x) => { try { return shift(textOf(x), q.r1 - first.r1, q.c1 - first.c1); } catch { return textOf(x); } }), style = this.diffs[Number(r.attrs.dxfId)], add = (kind: RuleKind, more: Partial<Rule> = {}) => found.push({ rule: { id: `r${n++}`, range: rangeName(q), kind, ...(style && kind !== 'scale' ? { style } : {}), ...more }, order: Number(r.attrs.priority ?? 0) });
        const arg = (x: string | undefined) => { if (x === undefined) return ''; const t = /^"((?:[^"]|"")*)"$/.exec(x); return t ? t[1]!.replaceAll('""', '"') : /^-?[\d.]+$/.test(x) ? x : `=${x}`; };
        if (f.some((x) => this.readable(x) !== 'yes')) { this.warn('conditional'); continue; }
        switch (r.attrs.type) {
          case 'cellIs': { const kind = ({ greaterThan: 'greater', lessThan: 'less', between: 'between', equal: 'equal', notEqual: 'notEqual' } as Record<string, RuleKind>)[r.attrs.operator ?? '']; if (kind) add(kind, { a: arg(f[0]), ...(f[1] !== undefined ? { b: arg(f[1]) } : {}) }); else if (/OrEqual$/.test(r.attrs.operator ?? '') && f[0]) add('formula', { a: `=${address(q.r1, q.c1)}${r.attrs.operator!.startsWith('greater') ? '>=' : '<='}(${f[0]})` }); else this.warn('conditional'); break; }
          case 'expression': if (f[0]) add('formula', { a: `=${f[0]}` }); break;
          case 'containsText': add('contains', { a: r.attrs.text ?? '' }); break;
          case 'duplicateValues': add('duplicate'); break; case 'containsBlanks': add('blank'); break; case 'notContainsBlanks': add('notBlank'); break;
          case 'colorScale': { const colors = all(child(r, 'colorScale'), 'color').map((c) => this.color(c) ?? '#ffffff'); if (all(child(r, 'colorScale'), 'cfvo').some((c) => !['min', 'max', 'percentile'].includes(c.attrs.type ?? ''))) this.warn('conditional'); add('scale', { colors }); break; }
          case 'top10': if (on(r.attrs.percent)) this.warn('conditional'); else add(on(r.attrs.bottom) ? 'bottom' : 'top', { a: r.attrs.rank ?? '10' }); break;
          case 'aboveAverage': if (r.attrs.stdDev) this.warn('conditional'); else add(r.attrs.aboveAverage === '0' || r.attrs.aboveAverage === 'false' ? 'below' : 'above'); break;
          case 'dataBar': add('bar', { colors: [this.color(find(child(r, 'dataBar'), 'color') ?? undefined) ?? '#7db4ff'] }); break;
          case 'iconSet': { const x = child(r, 'iconSet'), name = x?.attrs.iconSet ?? '3TrafficLights1', set = ({ '3Arrows': 'arrows', '3ArrowsGray': 'arrows', '3TrafficLights1': 'lights', '3TrafficLights2': 'lights', '3Signs': 'lights', '3Symbols': 'signs', '3Symbols2': 'signs', '3Flags': 'flags' } as Record<string, IconSet>)[name]; if (!set || on(x?.attrs.reverse)) this.warn('conditional'); else add('icons', { icons: set }); break; }
          default: this.warn('conditional');
        }
      }
    }
    sheet.rules = found.sort((a, b) => a.order - b.order).map((x) => x.rule);
  }
  private validation(root: El, sheet: Sheet) {
    for (const v of all(child(root, 'dataValidations'), 'dataValidation')) {
      const type = v.attrs.type ?? 'none'; if (type === 'none' && !v.attrs.prompt) continue;
      const part = (n: string) => { const f = child(v, n); return f ? textOf(f).trim() : ''; }, text = part('formula1'), plain = /^"(.*)"$/.exec(text), kind = ({ whole: 'whole', decimal: 'number', date: 'date', time: 'date', textLength: 'length', custom: 'formula' } as Record<string, EntryKind>)[type];
      const test = ({ between: 'between', notBetween: 'notBetween', equal: 'equal', notEqual: 'notEqual', greaterThan: 'greater', lessThan: 'less', greaterThanOrEqual: 'atLeast', lessThanOrEqual: 'atMost' } as Record<string, EntryTest>)[v.attrs.operator ?? 'between'];
      const more = { ...(v.attrs.error ? { message: unescape(v.attrs.error).slice(0, 255) } : {}), ...(v.attrs.prompt ? { hint: unescape(v.attrs.prompt).slice(0, 255) } : {}), ...(/^(warning|information)$/.test(v.attrs.errorStyle ?? '') ? { soft: 1 as const } : {}) };
      const limit = (x: string) => { const n = Number(x); return x !== '' && Number.isFinite(n) ? (type === 'date' && n >= 1 ? show(n + (this.base1904 ? 1462 : 0), n % 1 ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd').text : type === 'time' && n < 1 ? show(n, 'hh:mm:ss').text : x) : `=${x}`; };
      let rule: Omit<ListRule, 'range'>;
      if (type === 'list') { if (!text || (!plain && this.readable(text) !== 'yes')) { this.warn('validation'); continue; } rule = { list: plain ? plain[1]!.replaceAll('""', '"') : `=${text}`, ...more }; }
      else {
        if (!kind || !text || !test || [text, part('formula2')].some((x) => x && !Number.isFinite(Number(x)) && this.readable(x) !== 'yes')) { this.warn('validation'); continue; }
        const b = part('formula2'); rule = { list: '', kind, ...(kind === 'formula' ? { a: `=${text}` } : { test, a: limit(text), ...(b && /etween/.test(test) ? { b: limit(b) } : {}) }), ...more };
      }
      for (const range of (v.attrs.sqref ?? '').split(/\s+/)) { const q = parseRange(range); if (q && q.c2 < MAX_COLS) { q.r2 = Math.min(q.r2, Math.max(q.r1, DEFAULT_ROWS - 1)); sheet.lists.push({ range: rangeName(q), ...rule }); } }
    }
  }
  /** Links Excel keeps beside a cell become part of it, as HYPERLINK. */
  private hyperlinks(root: El, sheet: Sheet, links: { id: string; type: string; target: string; outside?: string }[]) {
    for (const h of all(child(root, 'hyperlinks'), 'hyperlink')) {
      const q = parseRange(h.attrs.ref ?? ''), to = links.find((l) => l.id === h.attrs.id)?.outside, spot = h.attrs.location, address = to ? `${to}${spot ? `#${spot}` : ''}` : spot ? `#${spot}` : ''; if (!q) continue;
      const name = `${colName(q.c1)}${q.r1 + 1}`, cell = sheet.cells[name], safe = safeLink(address);
      if (!safe || address.length > 255 || cell?.f !== undefined || cell?.v === undefined || typeof cell.v === 'boolean' || String(cell.v).length > 255) { if (cell?.v !== undefined || cell?.f !== undefined) if (!/^HYPERLINK\(/i.test(cell.f ?? '')) this.warn('links'); continue; }
      const { v, ...rest } = cell; if (safeLink(String(v)) === safe) continue;
      sheet.cells[name] = { ...rest, f: `HYPERLINK("${safe.replaceAll('"', '""')}",${typeof v === 'number' ? v : `"${v.replaceAll('"', '""')}"`})` };
    }
  }
  private sparks(root: El, sheet: Sheet) {
    for (const g of all(find(child(root, 'extLst'), 'sparklineGroups'), 'sparklineGroup')) {
      const kind = g.attrs.type === 'column' ? 'column' : g.attrs.type === 'stacked' ? 'winloss' : 'line', color = this.color(child(g, 'colorSeries')) ?? '#1b63d1';
      for (const x of all(child(g, 'sparklines'), 'sparkline')) {
        const f = child(x, 'f'), at = child(x, 'sqref'), q = at && parseRange(textOf(at).trim()), from = f ? textOf(f).trim() : ''; if (!q || !from || this.readable(from) !== 'yes') continue;
        const a = `${colName(q.c1)}${q.r1 + 1}`, own = from.startsWith(`${quoteSheet(sheet.name)}!`) ? from.slice(quoteSheet(sheet.name).length + 1) : from, cell = sheet.cells[a]; if (cell?.v !== undefined || cell?.f !== undefined) continue;
        sheet.cells[a] = { ...cell, f: `SPARKLINE(${own},"${kind}","${color}")` };
      }
    }
  }
  private filter(f: El | undefined, sheet: Sheet) {
    const q = f && parseRange(f.attrs.ref ?? ''); if (!f || !q || q.r2 >= MAX_ROWS || q.c2 >= MAX_COLS) return;
    const columns = all(f, 'filterColumn').filter((c) => c.children.length), plain = columns.every((c) => child(c, 'filters') && !find(c, 'dateGroupItem')), keep: Record<number, string[]> = {};
    if (plain) { for (const c of columns) keep[Number(c.attrs.colId)] = [...all(child(c, 'filters'), 'filter').map((x) => x.attrs.val ?? ''), ...(on(child(c, 'filters')?.attrs.blank) ? [''] : [])]; for (let r = q.r1 + 1; columns.length && r <= q.r2; r++) if (sheet.rowInfo[r]?.hidden) { delete sheet.rowInfo[r]!.hidden; if (!Object.keys(sheet.rowInfo[r]!).length) delete sheet.rowInfo[r]; } } else this.warn('filter');
    sheet.filter = { range: rangeName(q), keep };
  }

  // ---- Charts -------------------------------------------------------------------------------------------------------------------

  private drawing(path: string, sheet: Sheet, own: boolean) {
    const root = this.part(path), links = this.links(path);
    const left = (c: number, usual = COL_WIDTH) => { let x = 0; for (let i = 0; i < c; i++) x += sheet.colInfo[i]?.hidden ? 0 : sheet.colInfo[i]?.size ?? usual; return x; }, top = (r: number, usual = ROW_HEIGHT) => { let y = 0; for (let i = 0; i < r; i++) y += sheet.rowInfo[i]?.hidden ? 0 : sheet.rowInfo[i]?.size ?? usual; return y; };
    // Charts keep the size they had over Excel's narrower columns.
    const wide = own ? COL_WIDTH : 64, tall = own ? ROW_HEIGHT : 20;
    const num = (e: El | undefined, n: string) => { const x = child(e, n); return x ? Number(textOf(x)) || 0 : 0; }, px = (emu: number) => Math.round(emu / 9525);
    type Spot = { x: number; y: number; w: number; h: number };
    const putShape = (sp: El, at: Spot, how?: Parameters<typeof readShape>[3]) => { const got = readShape(sp, at, this.theme, how); if (!got) this.warn('pictures'); else { if (got.lost) this.warn('shapes'); (sheet.shapes ??= []).push({ id: `s${sheet.shapes.length + 1}`, ...got.shape }); const x = sheet.shapes.at(-1)!, n = find(sp, 'cNvPr')?.attrs.id, about = find(sp, 'cNvCxnSpPr'), hold = (k: string) => child(about, k)?.attrs; if (!x.way) { if (n) numbered.set(n, x); } else if (about) rods.push([x, hold('stCxn'), hold('endCxn')]); } };
    const numbered = new Map<string, Post>(), post = (el: El | undefined, p: { id: string; x: number; y: number; w: number; h: number }) => { const n = find(el, 'cNvPr')?.attrs.id; if (n && !numbered.has(n)) numbered.set(n, { id: p.id, x: p.x, y: p.y, w: p.w, h: p.h, shape: 'rect' }); }, rods: [Shape, Record<string, string> | undefined, Record<string, string> | undefined][] = [];
    const imageOf = (pic: El | undefined) => { const blip = find(pic, 'blip')?.attrs.embed, image = blip ? links.find((l) => l.id === blip)?.target : undefined, bytes = image ? this.files[image] : undefined; return image && bytes && imageType(bytes) && bytes.length <= 10 * 1024 * 1024 ? image : undefined; };
    const putPicture = (pic: El | undefined, asset: string, { x, y, w, h }: Spot) => { (sheet.pictures ??= []).push({ id: `p${sheet.pictures.length + 1}`, asset, x: Math.max(0, x), y: Math.max(0, y), w: Math.max(8, w), h: Math.max(8, h), alt: find(pic, 'cNvPr')?.attrs.descr ?? '', ...lookIn(pic, (f) => { const own = child(f, 'srgbClr')?.attrs.val, named = child(f, 'schemeClr')?.attrs.val, i = ['bg1', 'tx1', 'bg2', 'tx2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].indexOf(named?.replace('lt', 'bg').replace('dk', 'tx') ?? ''); const hex = own ?? this.theme[i]; return hex && /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : named ? '#000000' : null; }) }); post(pic, sheet.pictures.at(-1)!); };
    for (const a of root?.children ?? []) {
      if (!/Anchor$/.test(a.name)) continue;
      const ref = find(a, 'chart')?.attrs.id, chart = ref && links.find((l) => l.id === ref), sp = child(a, 'sp') ?? child(a, 'cxnSp'), group = child(a, 'grpSp');
      const pic = child(a, 'pic'), image = imageOf(pic);
      if (!group && !chart && !sp && !image) { this.warn('pictures'); continue; }
      const from = child(a, 'from'), to = child(a, 'to'), ext = child(a, 'ext'), pos = child(a, 'pos'), x = from ? left(num(from, 'col')) + px(num(from, 'colOff')) : px(Number(pos?.attrs.x ?? 0)), y = from ? top(num(from, 'row')) + px(num(from, 'rowOff')) : px(Number(pos?.attrs.y ?? 0));
      const w = to && from ? left(num(to, 'col'), wide) + px(num(to, 'colOff')) - left(num(from, 'col'), wide) - px(num(from, 'colOff')) : px(Number(ext?.attrs.cx ?? 0)), h = to && from ? top(num(to, 'row'), tall) + px(num(to, 'rowOff')) - top(num(from, 'row'), tall) - px(num(from, 'rowOff')) : px(Number(ext?.attrs.cy ?? 0));
      if (group) {
        const before = [sheet.pictures?.length ?? 0, sheet.shapes?.length ?? 0] as const, near = (at: Spot): Spot => ({ x: Math.round(at.x), y: Math.round(at.y), w: Math.round(at.w), h: Math.round(at.h) });
        for (const g of ungroup(group, { x, y, w, h })) { const own = g.el.name === 'pic' ? imageOf(g.el) : undefined; if (own) { if (Math.round(g.how.turn) % 360 && !Number(find(g.el, 'xfrm')?.attrs.rot)) this.warn('shapes'); const { x, y, w, h } = g.at, side = Math.round((Number(find(g.el, 'xfrm')?.attrs.rot) || 0) / 5_400_000) % 2 !== 0; putPicture(g.el, own, near(side ? { x: x + (w - h) / 2, y: y + (h - w) / 2, w: h, h: w } : g.at)); } else if (g.el.name === 'sp' || g.el.name === 'cxnSp') putShape(g.el, near(g.at), g.how); else this.warn('pictures'); }
        const made: Thing[] = [...(sheet.pictures ?? []).slice(before[0]), ...(sheet.shapes ?? []).slice(before[1])]; if (made.length > 1) for (const one of made) one.group = `g${before[0]}-${before[1]}`; continue;
      }
      if (sp) { putShape(sp, { x: Math.max(0, x), y: Math.max(0, y), w: w || (h ? 0 : 200), h: h || (w ? 0 : 100) }); continue; }
      if (!chart) { putPicture(pic, image!, { x, y, w: w || 200, h: h || 200 }); continue; }
      const { made, lost, plain } = this.charts(chart.target, sheet.name); if (lost) this.warn('charts'); if (!made.length) continue; if (made.length > 1) this.warn('scales');
      if (plain) this.warn('chartStyle');
      // Several share the place of the one.
      const high = Math.max(140, Math.round((h || 280) / made.length)); made.forEach((c, i) => { sheet.charts.push({ ...c, id: `c${sheet.charts.length + 1}`, x: Math.max(0, x), y: Math.max(0, y) + i * high, w: Math.max(200, w || 460), h: high }); post(a, sheet.charts.at(-1)!); });
    }
    // Lines hang on their shapes again: where they touch its edge, or else on the side Excel names.
    for (const [x, from, to] of rods) { const ends = rodEnds(x); [from, to].forEach((h, k) => { const on = h && numbered.get(h.id ?? ''); if (!on) return; const [px, py] = ends[k]!, far = (s: (typeof SIDES)[number]) => { const p = sideOf(on, s); return Math.hypot(p[0] - px, p[1] - py); }; const side = spotSide(on.shape, Number(h.idx)) ?? [...SIDES].sort((a, b) => far(a) - far(b))[0]!, own = far(side) > 3 ? dockOn(on, [px, py], 3) : null; x[k ? 'to' : 'from'] = own ? { id: on.id, side: own.side, ...(own.at === undefined ? {} : { at: own.at }) } : { id: on.id, side }; }); }
  }
  private charts(path: string, home: string) { const root = modern(this.part(path), (n) => this.hidden(n)), { looks, lost } = readLooks(root, this.theme), made = looks.flatMap((x) => this.chart(root, x, home, looks.length > 1) ?? []); return { made, plain: dressed(root), lost: lost || made.length < looks.length }; }
  private chart(root: El | undefined, { kind, series, look, paint }: Read, home: string, one: boolean): Pick<Chart, 'kind' | 'title' | 'range' | 'sheet' | 'byRow' | 'skip' | 'first' | keyof ChartLook> | null {
    const refs: string[] = [];
    const f = (e: El | undefined) => { const x = find(e, 'f'); return x && textOf(x); };
    for (const s of series) for (const n of ['tx', 'cat', 'val', 'xVal', 'yVal']) { const r = f(child(s, n)); if (r) refs.push(r); }
    const places = refs.map((r) => { const m = /^(?:(?:'((?:[^']|'')+)'|([^'!]+))!)?(\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?)$/.exec(r); return m ? { sheet: m[1]?.replaceAll("''", "'") ?? m[2] ?? home, q: parseRange(m[3]!)! } : null; });
    // Numbers that stand in no cell cannot be shown.
    if (series.some((s) => !f(child(s, 'val') ?? child(s, 'yVal')))) return null;
    if (!places.length || places.some((p) => !p || p.sheet !== places[0]!.sheet)) return null;
    const q = places.reduce((a, p) => ({ r1: Math.min(a.r1, p!.q.r1), c1: Math.min(a.c1, p!.q.c1), r2: Math.max(a.r2, p!.q.r2), c2: Math.max(a.c2, p!.q.c2) }), places[0]!.q);
    const values = series.map((s) => f(child(s, 'val') ?? child(s, 'yVal'))).map((r) => r && parseRange(r.slice(r.lastIndexOf('!') + 1))), across = values.length > 0 && values.every((v) => v && v.r1 === v.r2 && v.c2 > v.c1);
    const at = values.map((v, i) => (v ? (across ? v.r1 : v.c1) : i)), rank = (i: number) => at.filter((x) => x < at[i]!).length;
    // The names have to stand first, or another column would be taken for them.
    const cat = child(series[0], kind === 'scatter' ? 'xVal' : 'cat'), names = f(cat), first = names ? parseRange(names.slice(names.lastIndexOf('!') + 1)) : null; if (first && (across ? first.r1 !== q.r1 : first.c1 !== q.c1)) return null;
    const numbers = kind !== 'scatter' && first && child(cat, 'numRef') && !isDateFormat(textOf(find(cat, 'formatCode') ?? { name: '', attrs: {}, children: [], text: '' }));
    const lines = new Set(places.flatMap((p) => Array.from({ length: across ? p!.q.r2 - p!.q.r1 + 1 : p!.q.c2 - p!.q.c1 + 1 }, (_, i) => (across ? p!.q.r1 : p!.q.c1) + i))); const skip = Array.from({ length: (across ? q.r2 - q.r1 : q.c2 - q.c1) + 1 }, (_, i) => i).filter((i) => !lines.has((across ? q.r1 : q.c1) + i)); if (skip.length > 1000) return null;
    const title = child(find(root, 'chart'), 'title'), whole = title ? findAll(title, 't').map(textOf).join('') : '', said = textOf(find(child(series[0], 'tx'), 'v') ?? { name: '', attrs: {}, children: [], text: '' }), name = one && whole && said && series.length === 1 ? `${whole} – ${said}` : whole;
    return { kind, title: name || (series.length === 1 && !on(val(find(root, 'chart'), 'autoTitleDeleted')) ? said : ''), range: rangeName(q), ...(places[0]!.sheet !== home ? { sheet: places[0]!.sheet } : {}), ...(across ? { byRow: 1 as const } : {}), ...(skip.length ? { skip } : {}), ...(numbers ? { first: 'names' as const } : {}), ...look, ...(look.lines ? { lines: look.lines.map((i) => rank(i)).sort((a, b) => a - b) } : {}), ...(look.spots ? cleanLook({ spots: look.spots.map(([k, i, c]) => [rank(k), i, c]) }) : {}), ...(chartCan(kind).apart ? {} : ownColors(chartCan(kind).round ? paint : series.reduce<(string | undefined)[]>((o, _s, i) => { o[rank(i)] = paint[i]; return o; }, new Array(series.length).fill(undefined)))) };
  }
}

/** Drops parts of a number format that only matter to Excel's own windows, such as the language and spaces as wide as a bracket. */
const simple = (nf: string) => (nf === 'General' ? '' : nf.replace(/\[\$([^\]-]*)(?:-[0-9A-Fa-f]+)?\]/g, (_m, sign: string) => (sign ? `"${sign}"` : '')).replace(/_./g, '').replace(/\*./g, '').replace(/\\([ -])/g, '$1'));
function tinted(hex: string, tint: number): string {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number], max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let l = (max + min) / 2, h = 0; const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1)), m = l - c / 2, rgb = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return rgb.map((v) => Math.round((v! + m) * 255).toString(16).padStart(2, '0')).join('');
}

/** The kind, the series and the look of a chart in an Office file. Null when it is not one Baobab can draw: another kind, or series with a second scale. */
interface Read { kind: ChartKind; series: El[]; look: ChartLook; /** The colour of each series, or of each slice. */ paint: (string | undefined)[] }
/** The same, but one with two scales, or of kinds that Baobab does not mix, comes apart into charts that can be drawn. `lost` when a part cannot. */
export function readLooks(root: El | undefined, theme: string[] = []): { looks: Read[]; lost: boolean } {
  const whole = readLook(root, theme); if (whole) return { looks: [whole], lost: false };
  const kinds = (find(root, 'plotArea')?.children ?? []).filter((c) => /Chart$/.test(c.name)), by = new Map<string, El[]>(); if (kinds.length < 2) return { looks: [], lost: true };
  for (const k of kinds) { const id = axesOf(k); by.set(id, [...(by.get(id) ?? []), k]); }
  const looks = [...by.values()].flatMap((g) => { const x = readLook(root, theme, g); return x ? [x] : g.map((k) => readLook(root, theme, [k])); }), fine = looks.filter((x) => x !== null); return { looks: fine, lost: fine.length < looks.length };
}
const axesOf = (e: El) => all(e, 'axId').map((x) => x.attrs.val).sort().join();
/** Charts of the newer kinds of Excel are kept in another way. Those Baobab knows are told in the older one; others stay as they are, and are then not found. `where` tells the cells behind a hidden name. */
export function modern(root: El | undefined, where: (name: string) => string | undefined = () => undefined): El | undefined {
  const region = find(root, 'plotAreaRegion'); if (!root || !region) return root; const s = all(region, 'series').find((x) => x.attrs.hidden !== '1'), form = s?.attrs.layoutId, binning = find(s, 'binning'), kind = form === 'waterfall' || form === 'funnel' || form === 'treemap' || form === 'sunburst' ? form : form === 'boxWhisker' ? 'box' : form === 'clusteredColumn' ? (binning ? 'histogram' : 'column') : null; if (!s || !kind) return root;
  const el = (name: string, attrs: Record<string, string> = {}, children: El[] = [], text = ''): El => ({ name, attrs, children: text ? [...children, { name: '#text', attrs: {}, children: [], text }] : children, text: '' }), words = (e: El | undefined) => (e ? textOf(e) : '');
  const ref = (e: El | undefined) => { const f = words(child(e, 'f')).replace(/^=/, ''); return el('f', {}, [], where(f) ?? f); }, points = (l: El | undefined) => all(l, 'pt').map((p) => el('pt', { idx: p.attrs.idx ?? '0' }, [el('v', {}, [], words(p))])), cache = (name: string, e: El | undefined) => { const l = child(e, 'lvl'); return el(name, {}, l ? [...(l.attrs.formatCode ? [el('formatCode', {}, [], l.attrs.formatCode)] : []), ...points(l)] : []); };
  const made = (s: El): El | null => { const data = all(find(root, 'chartData'), 'data').find((x) => x.attrs.id === (val(s, 'dataId') ?? '0'));
  const cats = all(data, 'strDim').find((x) => x.attrs.type === 'cat') ?? all(data, 'numDim').find((x) => x.attrs.type === 'cat'), vals = all(data, 'numDim').find((x) => x.attrs.type === 'val' || x.attrs.type === 'size'); if (!vals) return null; const tx = child(child(s, 'tx'), 'txData');
  return el('ser', {}, [...(tx ? [el('tx', {}, [el('strRef', {}, [...(child(tx, 'f') ? [ref(tx)] : []), el('strCache', {}, [el('pt', { idx: '0' }, [el('v', {}, [], words(child(tx, 'v')))])])])])] : []), ...(cats ? [el('cat', {}, [cats.name === 'strDim' && all(cats, 'lvl').length > 1 ? el('multiLvlStrRef', {}, [ref(cats), el('multiLvlStrCache', {}, all(cats, 'lvl').map((l) => el('lvl', {}, points(l))))]) : cats.name === 'strDim' ? el('strRef', {}, [ref(cats), cache('strCache', cats)]) : el('numRef', {}, [ref(cats), cache('numCache', cats)])])] : []), el('val', {}, [el('numRef', {}, [ref(vals), cache('numCache', vals)])])]); }; const sers = (kind === 'box' ? all(region, 'series').filter((x) => x.attrs.hidden !== '1') : [s]).map(made); if (sers.some((x) => !x)) return root; const list = sers as El[];
  const title = child(find(root, 'chart'), 'title'), said = title ? findAll(title, 't').map(textOf).join('') || words(find(title, 'v')) : '', labels = child(s, 'dataLabels') && find(child(s, 'dataLabels'), 'visibility')?.attrs.value !== '0', totals = all(find(s, 'subtotals'), 'idx').map((x) => x.attrs.val ?? '').join(' '), bins = val(binning, 'binCount');
  const chart = el('chart', {}, [...(said ? [el('title', {}, [el('t', {}, [], said)])] : []), el('autoTitleDeleted', { val: '1' }), el('plotArea', {}, kind === 'column' ? [el('barChart', {}, [el('barDir', { val: 'col' }), ...list])] : [])]);
  return el('chartSpace', {}, [chart, ...(kind === 'column' ? [] : [el('source', { kind, ...(labels ? { labels: '1' } : {}), ...(totals ? { totals } : {}), ...(bins ? { bins } : {}) }, list)])]);
}
/** Whether a chart has a look that Baobab leaves out. */
export const dressed = (root: El | undefined): boolean => !find(root, 'source') && ( ['txPr', 'latin', 'gradFill', 'pattFill', 'blipFill', 'outerShdw', 'sp3d'].some((n) => find(root, n)) || findAll(root ?? { name: '', attrs: {}, children: [], text: '' }, 'ser').some((s) => child(child(s, 'spPr'), 'noFill') && findAll(root!, 'barChart').some((p) => p.children.includes(s)) || child(s, 'dPt') && !['pieChart', 'pie3DChart', 'doughnutChart'].some((k) => findAll(root!, k).some((p) => p.children.includes(s))) && (['areaChart', 'area3DChart', 'radarChart'].some((k) => findAll(root!, k).some((p) => p.children.includes(s))) || all(s, 'dPt').some((d) => (['lineChart', 'line3DChart', 'scatterChart'].some((k) => findAll(root!, k).some((p) => p.children.includes(s))) ? child(d, 'spPr') && !child(d, 'marker') : find(child(d, 'spPr'), 'noFill'))))));
/** Single columns and points that differ from their series. A chart with one series may give each column the next colour of the theme. */
function spotsOf(kind: ChartKind, series: El[], lined: Set<El>, paint: (string | undefined)[], theme: string[], varied: boolean): [number, number, string][] {
  if (!chartCan(kind).spots) return []; const fill = (e: El | undefined) => colorIn(child(e, 'solidFill'), theme) ?? colorIn(find(child(e, 'gradFill'), 'gs'), theme), out: [number, number, string][] = [], bar = kind === 'column' || kind === 'bar';
  series.forEach((s, k) => {
    const seen = new Set<number>(), dots = !bar || lined.has(s); for (const d of all(s, 'dPt')) { const i = Number(val(d, 'idx')), c = fill(child(dots ? child(d, 'marker') : d, 'spPr')); if (c && Number.isInteger(i)) { seen.add(i); if (c !== paint[k]) out.push([k, i, c]); } }
    if (varied && bar && series.length === 1 && !child(s, 'spPr')) { const n = Math.min(500, Number(val(child(s, 'val') && find(child(s, 'val'), 'numCache'), 'ptCount') ?? 0)); for (let i = 0; i < n; i++) { const hex = theme[4 + (i % 6)]; if (hex && !seen.has(i) && `#${hex.toLowerCase()}` !== paint[k]) out.push([k, i, `#${hex.toLowerCase()}`]); } }
  }); return out;
}
/** The colours of the series, or of the slices. What says none has the next one of the theme, as in Office. */
function paintOf(kind: ChartKind, series: El[], lined: Set<El>, theme: string[]): (string | undefined)[] {
  const usual = (i: number) => (i < 6 && theme[i + 4] ? `#${theme[i + 4]!.toLowerCase()}` : undefined), fill = (e: El | undefined) => colorIn(child(e, 'solidFill'), theme) ?? colorIn(find(child(e, 'gradFill'), 'gs'), theme), sp = (e: El | undefined) => child(e, 'spPr');
  if (chartCan(kind).round) { const s = series[0], own = new Map(all(s, 'dPt').map((d) => [Number(val(d, 'idx')), fill(sp(d))])), n = Math.min(200, Number(val(child(s, 'val') && find(child(s, 'val'), 'numCache'), 'ptCount') ?? 0)); return Array.from({ length: n }, (_, i) => own.get(i) ?? fill(sp(s)) ?? usual(i)); }
  return series.map((s, i) => { const line = fill(child(sp(s), 'ln')), dot = fill(sp(child(s, 'marker'))); return (kind === 'line' || kind === 'radar' || lined.has(s) ? line ?? dot : kind === 'scatter' ? dot ?? line : fill(sp(s))) ?? usual(i); });
}
/** The first trend line of a chart: here all series have the same. */
function trendOf(series: El[]): ChartLook {
  const x = series.flatMap((s) => all(s, 'trendline'))[0]; if (!x) return {}; const type = val(x, 'trendlineType') ?? 'linear', on = (k: string) => /^(1|true)$/.test(val(x, k) ?? '');
  const trend = type === 'poly' ? `poly${val(x, 'order') ?? 2}` : type === 'movingAvg' ? `avg${val(x, 'period') ?? 2}` : { linear: 1, exp: 'exp', log: 'log', power: 'power' }[type]; return { trend: trend as ChartLook['trend'], ...(on('dispEq') || on('dispRSqr') ? { trendText: 1 } : {}), ahead: Number(val(x, 'forward') ?? 0) };
}
export function readLook(root: El | undefined, theme: string[] = [], only?: El[]): Read | null {
  // A kind of its own, which the drawing itself only looks like.
  const source = find(root, 'source'), kept = all(source, 'ser'), own = CHART_KINDS.find((k) => k === source?.attrs.kind); if (source && kept.length && own && chartCan(own).apart) {
    const ends = find(root, 'valAx'), end = (k: string) => { const v = val(child(ends, 'scaling'), k); return v === undefined ? undefined : Number(v); }, title = (n: string) => { const x = child(find(root, n), 'title'); return x ? findAll(x, 't').map(textOf).join('') : undefined; }, paint = (source.attrs.colors ?? '').split(' ').map((c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : undefined));
    return { kind: own, series: kept, paint, look: cleanLook({ ...(source.attrs.labels ? { labels: 1 } : {}), ...(source.attrs.totals ? { totals: source.attrs.totals.split(' ').map(Number) } : {}), ...(source.attrs.bins ? { bins: Number(source.attrs.bins) } : {}), ...ownColors(paint), ...(chartCan(own).axes ? { xTitle: title('catAx'), yTitle: title('valAx'), min: end('min'), max: end('max') } : {}) }) };
  }
  const plot = find(root, 'plotArea'), kinds = only ?? (plot?.children ?? []).filter((c) => /Chart$/.test(c.name)), one = kinds[0]; if (!one) return null;
  const kindOf = (e: El) => (/^bar/.test(e.name) ? (val(e, 'barDir') === 'bar' ? 'bar' : 'column') : ({ lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', doughnutChart: 'doughnut', scatterChart: 'scatter', radarChart: 'radar' } as Record<string, ChartKind>)[e.name]);
  // Columns with lines among them share their two axes. The columns may come second in the file.
  const main = kinds.length === 2 ? kinds.find((k) => kindOf(k) === 'column') : one, other = kinds.find((k) => k !== main), kind = main && kindOf(main); if (!main || !kind || (kinds.length > 1 && (kinds.length > 2 || kindOf(other!) !== 'line' || axesOf(main) !== axesOf(other!)))) return null;
  const order = (s: El) => Number(val(s, 'order') ?? 0), series = [...all(main, 'ser'), ...(other ? all(other, 'ser') : [])].map((s, i) => ({ s, i })).sort((a, b) => (kinds.length > 1 ? order(a.s) - order(b.s) : 0) || a.i - b.i).map((x) => x.s), lined = new Set(other ? all(other, 'ser') : []);
  const g = val(main, 'grouping') ?? '', labels = [...series, ...kinds].map((e) => child(e, 'dLbls')), mine = new Set(all(main, 'axId').map((x) => x.attrs.val)), sides = (plot?.children ?? []).filter((c) => /Ax$/.test(c.name) && mine.has(val(c, 'axId'))), values = kind === 'scatter' ? sides.find((a) => /[lr]/.test(val(a, 'axPos') ?? '')) : sides.find((a) => a.name === 'valAx'), names = sides.find((a) => a !== values), words = (a: El | undefined) => { const x = child(a, 'title'); return x ? findAll(x, 't').map(textOf).join('') : undefined; }, n = (k: string) => { const v = val(child(values, 'scaling'), k); return v === undefined ? undefined : Number(v); };
  const paint = paintOf(kind, series, lined, theme); return { kind, series, paint, look: cleanLook({ spots: spotsOf(kind, series, lined, paint, theme, !!child(main, 'varyColors') && !/^(0|false)$/.test(val(main, 'varyColors') ?? '1')), ...(/stacked/i.test(g) ? { stacked: 1 } : {}), ...(/percent/i.test(g) ? { full: 1 } : {}), ...(labels.some((l) => l && /^(1|true)$/.test(val(l, 'showVal') ?? '')) ? { labels: 1 } : {}), ...trendOf(series), lines: series.flatMap((s, i) => (lined.has(s) ? [i] : [])), ...(chartCan(kind).axes ? { xTitle: words(names), yTitle: words(values), min: n('min'), max: n('max') } : {}) }) };
}
