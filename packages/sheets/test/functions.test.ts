/** Works the same formulas out here and in LibreOffice, and compares. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { all, child, parseXml, textOf } from '@baobab/docs/xml';
import { bookOf, emptyWorkbook, FUNCTIONS, isError, type Cell } from '../src/index.ts';
import { exportXlsx } from '../src/xlsx/index.ts';

const DATA: (string | number | boolean | null)[][] = [
  ['Region', 'Month', 'Sales', 'Rate', 'Date', 'Paid', 'Flow', 'Low', 'Grade'],
  ['Lagos', 'Jan', 1200.5, 0.1, 45292, true, -10000, 0, 'F'],
  ['Accra', 'Feb', 950, 0.15, 45323, false, 3000, 50, 'C'],
  ['Nairobi', 'Mar', 1800.25, 0.2, 45351, true, 4200, 60, 'B'],
  ['Lagos', 'Apr', -75, 0.1, 45382, true, 3800, 70, 'A'],
  ['Kigali', null, 640, 0.05, 45413, false, 2500, 80, 'A+'],
  ['Accra', 'Jun', 0, 0.3, 45444, true, 100, 90, 'A++'],
  ['accra', 'text', 333.333, 0.25, 45475, false, 700, 95, 'Top'],
];
const FORMULAS = `
1+2*3 | -2^2 | 2^-1 | 2^3^2 | 10% | 50%*200 | 7/2 | "a"&1&TRUE | 1=1 | "A"="a" | "a"<"b" | 2>"1" | 0.1+0.2=0.3 | 1/0 | "x"+1 | "3"+4 | -(3-5) | 0.3-0.1-0.2 | TRUE+1 | 5&"" | 1E3+1 | 1<>2
SUM(C2:C8) | SUM(A1:F8) | SUM(1,"2",TRUE) | SUM(C:C) | PRODUCT(D2:D8) | SUMSQ(C2:C4) | AVERAGE(C2:C8) | MIN(C2:C8) | MAX(C2:C8) | MEDIAN(C2:C8) | MEDIAN(C2:C7) | MODE(1,2,2,3) | COUNT(A1:F8) | COUNTA(A1:F8) | COUNTBLANK(A1:F9) | COUNT(1,"2","x",TRUE)
STDEV(C2:C8) | STDEVP(C2:C8) | VAR(C2:C8) | VARP(C2:C8) | STDEV.S(C2:C8) | VAR.P(C2:C8) | GEOMEAN(1,2,4) | HARMEAN(1,2,4) | DEVSQ(C2:C8) | AVEDEV(C2:C8) | AVERAGEA(C1:C3) | MAXA(D2:F3) | MINA(A1:C3) | LARGE(C2:C8,2) | SMALL(C2:C8,2) | LARGE(C2:C8,9)
PERCENTILE(C2:C8,0.3) | PERCENTILE.EXC(C2:C8,0.3) | QUARTILE(C2:C8,1) | QUARTILE.EXC(C2:C8,3) | RANK(950,C2:C8) | RANK(950,C2:C8,1) | RANK.AVG(0.1,D2:D8) | CORREL(C2:C8,D2:D8) | RSQ(C2:C8,D2:D8) | SLOPE(C2:C8,D2:D8) | INTERCEPT(C2:C8,D2:D8) | FORECAST(0.12,C2:C8,D2:D8) | COVAR(C2:C8,D2:D8) | COVARIANCE.S(C2:C8,D2:D8)
NORM.DIST(1.2,1,0.5,TRUE) | NORM.DIST(1.2,1,0.5,FALSE) | NORM.S.DIST(-4,TRUE) | NORM.S.INV(0.975) | NORM.INV(0.1,10,2) | STANDARDIZE(5,3,2) | NORMSDIST(3.5)
ABS(-3) | SIGN(-2) | INT(-2.5) | TRUNC(-2.57,1) | ROUND(2.5,0) | ROUND(-2.5,0) | ROUND(1.005,2) | ROUND(1234.5,-2) | ROUNDUP(1.21,1) | ROUNDDOWN(-1.29,1) | ROUNDUP(-1.21,1) | SQRT(2) | SQRT(-1) | EXP(1) | LN(10) | LOG10(1000) | LOG(8,2) | LOG(100) | MOD(-7,3) | MOD(7,-3) | MOD(5,0) | MOD(0.3,0.1) | QUOTIENT(-7,2) | POWER(2,0.5) | POWER(0,-1) | PI()
SIN(1) | COS(1) | TAN(1) | ASIN(0.5) | ACOS(2) | ATAN2(1,2) | RADIANS(180) | DEGREES(PI()) | SINH(1) | TANH(0.3) | EVEN(3) | ODD(-2) | EVEN(-1) | ODD(0) | CEILING(2.1,0.5) | FLOOR(2.6,0.5) | CEILING(-2.5,-2) | CEILING.MATH(-5.5,2) | CEILING.MATH(-5.5,2,1) | FLOOR.MATH(-5.5,2) | MROUND(7,3) | MROUND(1.3,0.2) | FACT(6) | COMBIN(8,3) | PERMUT(8,3) | GCD(24,36) | LCM(4,6) | ROMAN(1994) | SUMPRODUCT(C2:C8,D2:D8) | SUMPRODUCT((A2:A8="Lagos")*C2:C8) | SUMPRODUCT(LEN(A2:A8))
SUMIF(A2:A8,"Lagos",C2:C8) | SUMIF(C2:C8,">500") | SUMIF(A2:A8,"a*",C2) | SUMIF(A2:A8,"?ccra",C2:C8) | SUMIF(A2:A8,"<>Lagos",C2:C8) | COUNTIF(A2:A8,"accra") | COUNTIF(C2:C8,"<=0") | COUNTIF(B2:B8,"") | COUNTIF(C2:C8,950) | COUNTIF(F2:F8,TRUE) | AVERAGEIF(A2:A8,"Accra",C2:C8) | AVERAGEIF(A2:A8,"Paris",C2:C8) | COUNTIFS(A2:A8,"Lagos",C2:C8,">0") | SUMIFS(C2:C8,A2:A8,"Accra",D2:D8,">0.2") | AVERAGEIFS(C2:C8,D2:D8,">=0.1",F2:F8,TRUE) | MAXIFS(C2:C8,A2:A8,"Lagos") | MINIFS(C2:C8,D2:D8,">0.1") | COUNTIF(A2:A8,">K") | SUMIF(C2:C8,">"&C3)
IF(C2>1000,"big","small") | IF(FALSE,1) | IF(1,,2) | IFERROR(1/0,"none") | IFERROR(5,1) | IFNA(NA(),0) | IFNA(VLOOKUP("Oslo",A2:C8,3,FALSE),"no") | IFS(C2<0,"neg",C2>0,"pos") | SWITCH(3,1,"a",3,"c","z") | SWITCH(9,1,"a","z") | CHOOSE(2,"x","y") | CHOOSE(5,1,2) | AND(TRUE,1) | AND(F2:F8) | OR(F2:F8) | XOR(TRUE,TRUE,TRUE) | NOT(0) | TRUE() | IF(NA(),1,2)
ISBLANK(B6) | ISBLANK(A1) | ISNUMBER(C2) | ISTEXT(A2) | ISERROR(1/0) | ISERR(NA()) | ISNA(NA()) | ISLOGICAL(F2) | ISEVEN(3) | ISODD(3) | N("x") | T("x") | T(5) | ERROR.TYPE(1/0) | TYPE("a") | ISFORMULA(A1) | ISNONTEXT(5)
LEN("naïve") | UPPER("ab") | LOWER("AB") | PROPER("john o'neil-smith") | TRIM("  a   b ") | CLEAN("ab") | LEFT("Baobab",3) | LEFT("Baobab") | RIGHT("Baobab",3) | RIGHT("Baobab",0) | MID("Baobab",2,3) | MID("abc",9,2) | REPT("ab",3) | EXACT("a","A") | FIND("b","abcb",3) | FIND("z","abc") | SEARCH("B?b","Baobab") | SEARCH("o","Oo",2) | SUBSTITUTE("a-b-c","-","+") | SUBSTITUTE("a-b-c","-","+",2) | REPLACE("abcdef",2,3,"X") | CONCATENATE("a",1,TRUE) | CONCAT(A2:A4) | TEXTJOIN(", ",TRUE,B2:B8) | TEXTJOIN("-",FALSE,"a","","b") | VALUE("12.5") | VALUE("50%") | VALUE("x") | NUMBERVALUE("1.234,5",",",".") | CODE("A") | CHAR(65) | UNICODE("€") | UNICHAR(8358) | FIXED(1234.567,1) | FIXED(1234.567,1,TRUE)
TEXT(1234.5,"#,##0.00") | TEXT(0.256,"0.0%") | TEXT(45292,"yyyy-mm-dd") | TEXT(45292,"d mmmm yyyy") | TEXT(0.75,"h:mm AM/PM") | TEXT(-5,"0;(0)") | TEXT(5,"000") | TEXT(45292,"dddd")
DATE(2024,2,30) | DATE(2024,14,1) | DATE(2023,1,0) | YEAR(E3) | MONTH(E3) | DAY(E3) | HOUR(0.76) | MINUTE(0.7654) | SECOND(0.7654) | TIME(25,30,0) | EDATE(45322,1) | EDATE(45322,-2) | EOMONTH(45292,1) | WEEKDAY(45292) | WEEKDAY(45292,2) | WEEKDAY(45292,3) | WEEKNUM(45292) | WEEKNUM(45300,2) | ISOWEEKNUM(44562) | DAYS(45400,45292) | DAYS360(45292,45473) | YEARFRAC(45292,45473) | YEARFRAC(45292,45473,1) | YEARFRAC(45292,45473,3) | YEARFRAC(44000,45473,1) | DATEDIF(44000,45473,"Y") | DATEDIF(44000,45473,"M") | DATEDIF(44000,45473,"D") | DATEDIF(44000,45473,"YM") | DATEDIF(44000,45473,"MD") | DATEDIF(44000,45473,"YD") | DATEVALUE("2024-03-01") | TIMEVALUE("13:30") | NETWORKDAYS(45292,45322) | NETWORKDAYS(45292,45322,E2:E3) | NETWORKDAYS.INTL(45292,45322,7) | WORKDAY(45292,10) | WORKDAY(45292,-10) | WORKDAY.INTL(45292,10,"0000011") | YEAR(1) | WEEKDAY(100)
VLOOKUP("Nairobi",A2:D8,3,FALSE) | VLOOKUP("nai*",A2:D8,2,FALSE) | VLOOKUP("Oslo",A2:D8,3,FALSE) | VLOOKUP(65,H2:I8,2) | VLOOKUP(65,H2:I8,2,TRUE) | VLOOKUP(-5,H2:I8,2) | VLOOKUP(70,H2:I8,3) | HLOOKUP("Sales",A1:D8,3,FALSE) | MATCH("Kigali",A2:A8,0) | MATCH(72,H2:H8) | MATCH(72,H2:H8,1) | MATCH("zz",A2:A8,0) | INDEX(A2:D8,2,3) | INDEX(A2:A8,3) | INDEX(A2:D2,3) | SUM(INDEX(A2:D8,0,3)) | INDEX(A2:D8,99,1) | INDEX(C2:C8,MATCH("Kigali",A2:A8,0)) | LOOKUP(85,H2:H8,I2:I8) | LOOKUP(85,H2:I8) | XLOOKUP("Kigali",A2:A8,C2:C8) | XLOOKUP("Oslo",A2:A8,C2:C8,"none") | XLOOKUP(72,H2:H8,I2:I8,"",-1) | XLOOKUP(72,H2:H8,I2:I8,"",1) | XLOOKUP("Accra",A2:A8,C2:C8,,0,-1)
ROW(C5) | COLUMN(C5) | ROWS(A1:C5) | COLUMNS(A1:C5) | ADDRESS(2,3) | ADDRESS(2,3,4) | ADDRESS(2,3,1,TRUE,"My Sheet") | SUM(OFFSET(C2,1,0,3,1)) | OFFSET(A1,1,2) | INDIRECT("C"&3) | SUM(INDIRECT("C2:C4")) | INDIRECT("nonsense!A1") | SUM(TRANSPOSE(C2:C8))
PMT(0.01,24,10000) | PMT(0,10,1000) | PMT(0.01,24,10000,500,1) | FV(0.05,10,-100,-1000) | PV(0.05,10,-100) | NPER(0.01,-200,5000) | RATE(24,-250,5000) | IPMT(0.01,3,24,10000) | PPMT(0.01,3,24,10000) | IPMT(0.01,3,24,10000,0,1) | CUMIPMT(0.01,24,10000,1,12,0) | CUMPRINC(0.01,24,10000,1,12,0) | NPV(0.1,G2:G6) | IRR(G2:G6) | XNPV(0.1,G2:G6,E2:E6) | XIRR(G2:G6,E2:E6) | SLN(1000,100,5) | SYD(1000,100,5,2) | DDB(1000,100,5,2) | DB(1000,100,5,2) | DB(1000,100,5,6,6) | EFFECT(0.12,12) | NOMINAL(0.1268,12)
SUBTOTAL(9,C2:C8) | SUBTOTAL(1,C2:C8) | SUBTOTAL(3,A2:A8) | SUBTOTAL(104,C2:C8)
`.trim().split(/ \| |\n/);
/** Where LibreOffice differs from Excel, Baobab follows Excel. These are the results Excel's documentation gives. */
const EXCEL: Record<string, string | number | boolean> = {
  // TRUE joined to text reads TRUE, not 1.
  '"a"&1&TRUE': 'a1TRUE', 'CONCATENATE("a",1,TRUE)': 'a1TRUE',
  // TRUE and FALSE inside a range are not numbers, but as arguments they are, and so is text such as "2".
  'SUM(A1:F8)': 322530.233, 'COUNT(A1:F8)': 21, 'SUM(1,"2",TRUE)': 4,
  // LibreOffice has error codes of its own, which turn into #VALUE! in an Excel file.
  'LARGE(C2:C8,9)': '#NUM!', 'SQRT(-1)': '#NUM!', 'POWER(0,-1)': '#DIV/0!', 'VLOOKUP(70,H2:I8,3)': '#REF!',
  // Excel starts counting days in 1900.
  'YEAR(1)': 1900,
  'ADDRESS(2,3,1,TRUE,"My Sheet")': "'My Sheet'!$C$2",
  // LibreOffice before 24.8 has no XLOOKUP. These were read off the table by hand.
  'XLOOKUP("Kigali",A2:A8,C2:C8)': 640, 'XLOOKUP("Oslo",A2:A8,C2:C8,"none")': 'none', 'XLOOKUP(72,H2:H8,I2:I8,"",-1)': 'A', 'XLOOKUP(72,H2:H8,I2:I8,"",1)': 'A+', 'XLOOKUP("Accra",A2:A8,C2:C8,,0,-1)': 333.333,
};

const soffice = process.env.SOFFICE_PATH ?? ['/usr/bin/soffice', '/usr/bin/libreoffice'].find((p) => { try { readFileSync(p); return true; } catch { return false; } });

test('formulas give the same results as LibreOffice', { skip: !soffice && 'LibreOffice is not installed' }, () => {
  const w = emptyWorkbook(), cells: Record<string, Cell> = w.sheets[0]!.cells;
  DATA.forEach((row, r) => row.forEach((v, c) => { if (v !== null) cells[`${'ABCDEFGHI'[c]}${r + 1}`] = { v }; }));
  w.sheets[0]!.rows = FORMULAS.length + 10;
  FORMULAS.forEach((f, i) => { cells[`K${i + 1}`] = { f }; });
  const book = bookOf(w), sheet = book.order[0]!, dir = mkdtempSync(join(tmpdir(), 'baobab-functions-'));
  try {
    writeFileSync(join(dir, 'in.xlsx'), exportXlsx(book, { results: false }));
    execFileSync(soffice!, [`-env:UserInstallation=${pathToFileURL(join(dir, 'profile'))}`, '--headless', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', join(dir, 'out'), join(dir, 'in.xlsx')], { stdio: 'pipe', timeout: 120_000 });
    const zip = unzipSync(readFileSync(join(dir, 'out/in.xlsx'))), part = (p: string) => parseXml(strFromU8(zip[p]!)), strings = all(part('xl/sharedStrings.xml'), 'si').map(textOf);
    const theirs = new Map<string, unknown>();
    for (const row of all(child(part('xl/worksheets/sheet1.xml'), 'sheetData'), 'row')) for (const c of all(row, 'c')) { const v = child(c, 'v'), t = c.attrs.t, x = v ? textOf(v) : ''; theirs.set(c.attrs.r!, t === 's' ? strings[Number(x)] : t === 'b' ? x === '1' : t === 'str' || t === 'e' ? x : Number(x)); }
    const wrong: string[] = [];
    FORMULAS.forEach((f, i) => {
      const v = book.value(sheet, i, 10), ours = isError(v) ? v.code : v, other = EXCEL[f] ?? theirs.get(`K${i + 1}`);
      const same = typeof ours === 'number' && typeof other === 'number' ? Math.abs(ours - other) <= 1e-9 * Math.max(1, Math.abs(other)) : ours === other;
      if (!same) wrong.push(`${f}: ${JSON.stringify(ours)}, LibreOffice ${JSON.stringify(other)}`);
    });
    assert.deepEqual(wrong, []);
    const tried = new Set(FORMULAS.flatMap((f) => [...f.matchAll(/([A-Z][A-Z0-9.]*)\(/g)].map((m) => m[1]!)));
    console.log(`${FORMULAS.length} formulas compared; ${[...tried].filter((n) => FUNCTIONS[n]).length} of ${Object.keys(FUNCTIONS).length} functions; not compared: ${Object.keys(FUNCTIONS).filter((n) => !tried.has(n)).join(' ')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
