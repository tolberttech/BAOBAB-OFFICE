import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { bookOf, emptySheet, isError, type Workbook } from '../src/index.ts';
import { exportXlsx, importXlsx, XlsxError } from '../src/xlsx/index.ts';

const soffice = process.env.SOFFICE_PATH ?? ['/usr/bin/soffice', '/usr/bin/libreoffice'].find((p) => existsSync(p));
const rich: Workbook = { meta: { title: 'Rich' }, names: { VAT: "'Data & more'!$F$1" }, sheets: [
  { ...emptySheet('Data & more', 's1'), color: '#1d7a46', frozen: { rows: 1, cols: 1 }, merges: ['A8:C9'], colInfo: { 0: { size: 180 }, 2: { hidden: 1 }, 3: { s: { nf: '0.0%' } } }, rowInfo: { 2: { size: 40 }, 6: { hidden: 1 }, 10: { s: { fill: '#eeeeee' } } },
    cells: { A1: { v: 'Month', s: { b: 1, color: '#ffffff', fill: '#0b1f4b', h: 'center', bb: 'medium #d4a017' } }, B1: { v: 'Sales', s: { b: 1 } }, C1: { v: 'Costs' }, F1: { v: 0.075, s: { nf: '0.00%' } }, A2: { v: 'Jan <&> "q"' }, B2: { v: 1200.5, s: { nf: '"₦"#,##0.00;-"₦"#,##0.00' } }, C2: { v: 800 }, D2: { f: 'B2/C2' }, A3: { v: 'Feb\nline 2', s: { wrap: 1, v: 'middle', font: 'Georgia', size: 14, i: 1, u: 1, s: 1 } }, B3: { v: 900 }, C3: { v: 950.25 }, D3: { f: 'IFERROR(TEXTJOIN("-",TRUE,A2:B2),"")' }, A4: { v: 46023, s: { nf: 'dd/mm/yyyy' } }, B4: { f: 'SUM(B2:B3)*(1+VAT)' }, C4: { v: true }, D4: { f: 'Other!A1&" ok"' }, A5: { f: '1/0' }, B5: { v: '_x000D_ stays' }, A8: { v: 'merged' }, E2: { f: 'MADEUP(B2)', c: 'kept' } },
    filter: { range: 'A1:C6', keep: { 2: ['800', '950.25'] } }, lists: [{ range: 'E5:E9', list: 'Yes,No,"Maybe"' }, { range: 'F5:F9', list: '=$A$2:$A$4' }],
    rules: [{ id: 'r0', range: 'B2:B5', kind: 'greater', a: '1000', style: { fill: '#ffcccc', b: 1 } }, { id: 'r1', range: 'C2:C5', kind: 'scale', colors: ['#ffffff', '#1d7a46'] }, { id: 'r2', range: 'A2:A5', kind: 'formula', a: '=$B2>1000', style: { color: '#c00000' } }, { id: 'r3', range: 'A2:A5', kind: 'contains', a: 'Jan', style: { i: 1 } }],
    charts: [{ id: 'c1', kind: 'column', title: 'Sales & costs', range: 'A1:C3', x: 500, y: 60, w: 460, h: 280 }, { id: 'c2', kind: 'pie', title: '', range: 'A1:B3', x: 0, y: 400, w: 300, h: 200 }, { id: 'c3', kind: 'line', title: 'L', range: 'A1:C3', x: 320, y: 400, w: 300, h: 200 }, { id: 'c4', kind: 'bar', title: 'B', range: 'A1:C3', stacked: 1, x: 700, y: 400, w: 300, h: 200 }] },
  { ...emptySheet('Other', 's2'), cells: { A1: { v: 'far' } }, hidden: 1 } ] };
const tidy = (w: Workbook) => w.sheets.map((s) => ({ ...s, id: '', rows: 0, cols: 0, cells: Object.fromEntries(Object.entries(s.cells).sort(([a], [b]) => (a < b ? -1 : 1))), charts: s.charts.map((c) => ({ ...c, id: '' })), rules: s.rules.map((r) => ({ ...r, id: '' })) }));

test('to Excel and back: nothing changes', async () => {
  const book = bookOf(rich), { workbook, warnings } = await importXlsx(exportXlsx(book), 'Rich.xlsx');
  assert.deepEqual(tidy(workbook), tidy(book.toWorkbook())); assert.deepEqual(workbook.names, rich.names); assert.equal(workbook.meta.title, 'Rich');
  assert.deepEqual(warnings.map((w) => w.code).sort(), ['chartStyle', 'functions']);
});

test('through LibreOffice: values, looks and charts survive another program', { skip: !soffice && 'LibreOffice is not installed' }, async () => {
  const book = bookOf(rich), dir = mkdtempSync(join(tmpdir(), 'baobab-xlsx-'));
  try {
    writeFileSync(join(dir, 'in.xlsx'), exportXlsx(book));
    execFileSync(soffice!, [`-env:UserInstallation=${pathToFileURL(join(dir, 'profile'))}`, '--headless', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', join(dir, 'out'), join(dir, 'in.xlsx')], { stdio: 'pipe', timeout: 120_000 });
    const { workbook } = await importXlsx(new Uint8Array(readFileSync(join(dir, 'out/in.xlsx')))), back = bookOf(workbook), a = book.order[0]!, b = back.order[0]!;
    for (let r = 0; r < 9; r++) for (let c = 0; c < 6; c++) { const x = book.value(a, r, c), y = back.value(b, r, c); if (isError(x)) assert.ok(isError(y)); else if (r !== 1 || c !== 4) assert.equal(y, x, `row ${r + 1}, column ${c + 1}`); }
    assert.deepEqual(b.merges, a.merges); assert.deepEqual(b.frozen, a.frozen); assert.equal(back.show(b, 1, 1).text, '₦1,200.50'); assert.deepEqual([...b.filteredOut], [...a.filteredOut]);
    assert.deepEqual(workbook.sheets[0]!.charts.map((c) => [c.kind, c.range, c.stacked]), rich.sheets[0]!.charts.map((c) => [c.kind, c.range, c.stacked]));
    assert.deepEqual(workbook.sheets[0]!.rules.map((r) => r.kind).sort(), rich.sheets[0]!.rules.map((r) => r.kind).sort()); assert.equal(workbook.sheets[0]!.lists.length, 2);
    const s = back.style(b, 0, 0); assert.deepEqual([s.b, s.fill, s.color, s.h], [1, '#0b1f4b', '#ffffff', 'center']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/** A file put together the way Excel writes them: shared formulas, theme colours, built-in formats, a table, and things Baobab lacks. */
const X = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const excelFile = (sheet: string, more: Record<string, string> = {}) => zipSync(Object.fromEntries(Object.entries({
  '_rels/.rels': `<Relationships xmlns="x"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml': `<workbook ${X}><sheets><sheet name="Budget" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">Budget!$A$1:$C$9</definedName><definedName name="Rate">Budget!$E$1</definedName></definedNames></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships xmlns="x"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId3" Type="${R}/sharedStrings" Target="/xl/sharedStrings.xml"/></Relationships>`,
  'xl/styles.xml': `<styleSheet ${X}><fonts count="2"><font><sz val="11"/><color theme="1"/><name val="Calibri"/></font><font><b/><sz val="11"/><color theme="0"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor theme="4" tint="-0.249977111117893"/></patternFill></fill></fills><borders count="1"><border/></borders><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0"/></cellXfs></styleSheet>`,
  'xl/sharedStrings.xml': `<sst ${X}><si><t>Item&#10;a &amp;#10; b</t></si><si><r><t>Rent </t></r><r><rPr><b/></rPr><t>(monthly)</t></r></si></sst>`,
  'xl/worksheets/sheet1.xml': `<worksheet ${X}>${sheet}</worksheet>`, ...more,
}).map(([k, v]) => [k, strToU8(v)])));

test('a file as Excel writes it', async () => {
  const { workbook, warnings } = await importXlsx(excelFile(`<sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="25.7109375" customWidth="1"/><col min="3" max="16384" width="9.140625" style="3"/></cols><sheetData>
    <row r="1"><c r="A1" s="1" t="s"><v>0</v></c><c r="E1"><v>0.5</v></c></row>
    <row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="3"><v>100</v></c><c r="C2"><f t="shared" ref="C2:C4" si="0">B2*Rate+$B$2</f><v>150</v></c></row>
    <row r="3"><c r="A3" s="2"><v>46023</v></c><c r="B3"><v>200</v></c><c r="C3"><f t="shared" si="0"/><v>200</v></c></row>
    <row r="4"><c r="B4"><v>300</v></c><c r="C4"><f t="shared" si="0"/><v>250</v></c><c r="D4" t="str"><f>Table1[[#This Row],[a]]</f><v>last</v></c><c r="F4"><f>CUBEVALUE("x",B2)</f><v>7</v></c><c r="G4"><f>[1]Other!A1</f><v>9</v></c></row>
    </sheetData><sheetProtection sheet="1"/><hyperlinks><hyperlink ref="A1" location="x"/></hyperlinks><legacyDrawing r:id="rId1"/>`, { 'xl/worksheets/_rels/sheet1.xml.rels': `<Relationships xmlns="x"><Relationship Id="rId1" Type="${R}/comments" Target="../comments1.xml"/></Relationships>` }), 'Budget 2026.xlsx');
  const b = bookOf(workbook), s = b.order[0]!;
  assert.equal(workbook.meta.title, 'Budget 2026');
  assert.deepEqual([1, 2, 3].map((r) => [b.input(s, r, 2), b.value(s, r, 2)]), [['=B2*RATE+$B$2', 150], ['=B3*RATE+$B$2', 200], ['=B4*RATE+$B$2', 250]].map(([f, v]) => [(f as string).replace('RATE', 'Rate'), v]));
  assert.deepEqual([b.text(s, 0, 0), b.text(s, 1, 0), b.text(s, 2, 0), b.text(s, 1, 1), b.text(s, 3, 3), b.value(s, 3, 5), b.value(s, 3, 6)], ['Item\na &#10; b', 'Rent (monthly)', '01/01/2026', '100.00', 'last', 7, 9]);
  assert.deepEqual(b.style(s, 0, 0), { b: 1, color: '#ffffff', fill: '#2e75b6' }); assert.equal(workbook.sheets[0]!.colInfo[0]!.size, 180);
  assert.deepEqual(warnings.map((w) => w.code).sort(), ['formulas', 'functions', 'protection', 'rich']); assert.equal(b.input(s, 0, 0), '=HYPERLINK("#x","Item\na &#10; b")');
});

test('files that are not spreadsheets, or are damaged, say so', async () => {
  for (const [bytes, why] of [[strToU8('hello'), /not an Excel/], [new Uint8Array([0xd0, 0xcf, 1]), /older .xls/], [zipSync({ 'word/document.xml': strToU8('<a/>') }), /not an Excel/], [excelFile('<sheetData/>').slice(0, 900), /damaged/], [excelFile('<!DOCTYPE x>'), /could not be read/], [excelFile('<sheetData><row r="200000"><c r="A200000"><v>1</v></c></row></sheetData>'), /too large/]] as const) await assert.rejects(importXlsx(bytes), (e) => e instanceof XlsxError && why.test(e.message));
});

test('PDF-ready and safe: text that looks like a formula or a code stays text', async () => {
  const w: Workbook = { meta: { title: 'T' }, names: {}, sheets: [{ ...emptySheet('S'), cells: { A1: { v: '=HYPERLINK("http://x")' }, A2: { v: '\u0001a\u0000]]>' }, A3: { v: '#N/A' } } }] };
  const { workbook } = await importXlsx(exportXlsx(bookOf(w))); assert.deepEqual(workbook.sheets[0]!.cells, { A1: { v: '=HYPERLINK("http://x")' }, A2: { v: 'a]]>' }, A3: { v: '#N/A' } });
});
