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
  [null, null, null, 0.4],
  ['Region', 'Sales', null, 0.3],
  ['Lagos', '>1000', null, 0.2],
  ['accra', null, null, 0.1],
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
ACOSH(2) | ASINH(-1.5) | ATANH(0.4) | ATANH(1) | ACOT(-2) | ACOT(0) | ACOTH(3) | COT(1) | COT(0) | COTH(2) | CSC(1) | CSCH(1.5) | SEC(1) | SECH(1) | CEILING.PRECISE(-4.3,2) | ISO.CEILING(4.3) | FLOOR.PRECISE(-4.3,2) | SQRTPI(2) | COMBINA(4,3) | COMBINA(0,0) | PERMUTATIONA(3,4) | FACTDOUBLE(7) | FACTDOUBLE(8) | DELTA(5,5) | DELTA(5) | GESTEP(5,4) | MULTINOMIAL(2,3,4) | SERIESSUM(0.5,0,2,D2:D5)
ERF(0.7) | ERF(0.2,1) | ERF(-1.3) | ERF.PRECISE(2) | ERFC(0.4) | ERFC(4) | ERFC(-1) | ERFC.PRECISE(1.5) | BITAND(13,25) | BITOR(13,25) | BITXOR(13,25) | BITLSHIFT(4,3) | BITRSHIFT(100,3) | BITLSHIFT(100,-2) | BITAND(-1,2)
BIN2DEC("1100100") | BIN2DEC("1111111111") | BIN2HEX("11111011",4) | BIN2OCT("1001",3) | BIN2HEX("1111111111") | DEC2BIN(9,4) | DEC2BIN(-100) | DEC2BIN(512) | DEC2HEX(-54) | DEC2HEX(100,4) | DEC2OCT(58,3) | HEX2BIN("F",8) | HEX2BIN("B7") | HEX2DEC("FFFFFFFF5B") | HEX2DEC("3DA408B9") | HEX2OCT("3B4E") | OCT2BIN("7777777000") | OCT2DEC("7777777533") | OCT2HEX("100",4) | BIN2DEC("12") | DEC2BIN(9,2) | BASE(7,2,8) | BASE(255,16) | DECIMAL("FF",16) | DECIMAL("zap",36) | ARABIC("MCMXCIV") | ARABIC("-LVII")
COMPLEX(3,4) | COMPLEX(3,-1,"j") | COMPLEX(0,1) | COMPLEX(1,0) | IMABS("5+12i") | IMAGINARY("3+4i") | IMAGINARY("-j") | IMREAL("6-9i") | IMREAL("7") | IMARGUMENT("3+4i") | IMCONJUGATE("3+4i") | IMDIV("-238+240i","10+24i") | IMSUB("13+4i","5+3i") | IMSUM("3+4i","5-3i") | IMPRODUCT("3+4i","5-3i") | IMPRODUCT("1+2i",30) | IMREAL(IMEXP("1+i")) | IMAGINARY(IMEXP("1+i")) | IMREAL(IMLN("3+4i")) | IMAGINARY(IMLN("3+4i")) | IMREAL(IMLOG10("3+4i")) | IMAGINARY(IMLOG2("3+4i")) | IMREAL(IMPOWER("2+3i",3)) | IMREAL(IMSIN("4+3i")) | IMAGINARY(IMSIN("4+3i")) | IMREAL(IMCOS("1+i")) | IMAGINARY(IMCOS("1+i")) | IMREAL(IMTAN("4+3i")) | IMAGINARY(IMTAN("4+3i")) | IMREAL(IMSINH("4+3i")) | IMREAL(IMCOSH("4+3i")) | IMREAL(IMSEC("4+3i")) | IMREAL(IMCSC("4+3i")) | IMREAL(IMCOT("4+3i")) | IMREAL(IMSECH("4+3i")) | IMREAL(IMCSCH("4+3i")) | IMREAL(IMSQRT("1+i")) | IMAGINARY(IMSQRT("1+i"))
BESSELJ(1.9,2) | BESSELJ(-3,1) | BESSELJ(12.5,0) | BESSELI(1.5,1) | BESSELI(4,3) | BESSELK(1.5,1) | BESSELK(0.2,0) | BESSELK(5,4) | BESSELY(2.5,1) | BESSELY(0.3,0) | BESSELY(10,3)
CONVERT(1,"lbm","kg") | CONVERT(68,"F","C") | CONVERT(20,"C","K") | CONVERT(100,"K","F") | CONVERT(2.5,"ft","sec") | CONVERT(1,"mi","km") | CONVERT(1,"gal","l") | CONVERT(5,"m2","ft2") | CONVERT(1,"hr","mn") | CONVERT(1,"kibyte","bit") | CONVERT(3,"ha","m^2") | CONVERT(1,"HP","W") | CONVERT(1,"atm","psi") | CONVERT(1,"cal","J") | CONVERT(1,"mph","kn") | CONVERT(12,"in","cm") | CONVERT(1,"uk_gal","l") | CONVERT(1,"m3","l") | CONVERT(1,"ton","kg") | CONVERT(1,"stone","lbm") | CONVERT(1,"BTU","J")
SHEET() | SHEETS() | ISREF(A1) | ISREF(5) | AREAS(A1:B2) | CELL("row",C5) | CELL("col",C5) | CELL("address",C5) | CELL("contents",A2) | CELL("type",A2) | AGGREGATE(9,5,C2:C8) | AGGREGATE(1,6,C2:C8) | AGGREGATE(14,6,C2:C8,2) | AGGREGATE(16,4,C2:C8,0.3) | AGGREGATE(12,4,C2:C8) | ENCODEURL("a b&c/é") | DOLLAR(1234.567) | DOLLAR(1234.567,-2)
GAMMA(2.5) | GAMMA(-1.5) | GAMMA(0) | GAMMA(6) | GAMMALN(4.5) | GAMMALN(120.5) | GAMMALN.PRECISE(0.3) | GAUSS(2) | PHI(0.75) | FISHER(0.75) | FISHERINV(0.97) | BETA.DIST(2,8,10,TRUE,1,3) | BETA.DIST(2,8,10,FALSE,1,3) | BETADIST(0.4,2,3) | BETA.INV(0.6854705810117458,8,10,1,3) | BETAINV(0.1,0.5,0.7) | BINOM.DIST(6,10,0.5,FALSE) | BINOM.DIST(6,10,0.5,TRUE) | BINOMDIST(60,1200,0.05,TRUE) | BINOM.DIST.RANGE(60,0.75,48) | BINOM.DIST.RANGE(60,0.75,45,50) | BINOM.INV(6,0.5,0.75) | CRITBINOM(100,0.3,0.9) | NEGBINOM.DIST(10,5,0.25,TRUE) | NEGBINOM.DIST(10,5,0.25,FALSE) | NEGBINOMDIST(10,5,0.25) | HYPGEOM.DIST(1,4,8,20,TRUE) | HYPGEOM.DIST(1,4,8,20,FALSE) | HYPGEOMDIST(1,4,8,20) | POISSON.DIST(2,5,TRUE) | POISSON.DIST(2,5,FALSE) | POISSON(40,35.5,TRUE)
EXPON.DIST(0.2,10,TRUE) | EXPON.DIST(0.2,10,FALSE) | EXPONDIST(1,0.5,TRUE) | WEIBULL.DIST(105,20,100,TRUE) | WEIBULL.DIST(105,20,100,FALSE) | WEIBULL(1,2,3,TRUE) | GAMMA.DIST(10.00001131,9,2,FALSE) | GAMMA.DIST(10.00001131,9,2,TRUE) | GAMMADIST(3,0.5,2,TRUE) | GAMMA.INV(0.068094,9,2) | GAMMAINV(0.99,1.5,3) | LOGNORM.DIST(4,3.5,1.2,TRUE) | LOGNORM.DIST(4,3.5,1.2,FALSE) | LOGNORMDIST(4,3.5,1.2) | LOGNORM.INV(0.039084,3.5,1.2) | LOGINV(0.5,1,2)
CHISQ.DIST(0.5,1,TRUE) | CHISQ.DIST(2,3,FALSE) | CHISQ.DIST.RT(18.307,10) | CHIDIST(60,20) | CHISQ.INV(0.93,1) | CHISQ.INV(0.6,2) | CHISQ.INV.RT(0.050001,10) | CHIINV(0.001,5) | CHISQ.TEST(H3:H8,G3:G8) | CHITEST(G3:H5,C2:D4) | F.DIST(15.20686486,6,4,TRUE) | F.DIST(15.20686486,6,4,FALSE) | F.DIST.RT(15.20686486,6,4) | FDIST(2,5,7) | F.INV(0.01,6,4) | F.INV.RT(0.01,6,4) | FINV(0.5,3,9) | F.TEST(C2:C8,G2:G8) | FTEST(D2:D8,H2:H8)
T.DIST(60,1,TRUE) | T.DIST(-1.5,8,TRUE) | T.DIST(8,3,FALSE) | T.DIST.2T(1.959999998,60) | T.DIST.RT(1.959999998,60) | TDIST(2,10,1) | TDIST(2,10,2) | T.INV(0.75,2) | T.INV(0.001,12) | T.INV.2T(0.546449,60) | TINV(0.05,10) | TINV(0.00001,5) | T.TEST(C2:C8,H2:H8,2,1) | T.TEST(C2:C8,H2:H8,2,2) | T.TEST(C2:C8,H2:H8,1,3) | TTEST(C2:C8,H2:H8,1,1) | Z.TEST(C2:C8,500) | ZTEST(C2:C8,500,900) | CONFIDENCE(0.05,2.5,50) | CONFIDENCE.NORM(0.1,2.5,50) | CONFIDENCE.T(0.05,1,50)
SKEW(C2:C8) | SKEW.P(C2:C8) | KURT(C2:C8) | VARA(C2:C8,TRUE) | VARPA(C2:C8) | STDEVA(C2:C8,2) | STDEVPA(H2:H8) | TRIMMEAN(C2:C8,0.3) | STEYX(C2:C8,D2:D8) | SUMX2MY2(C2:C8,D2:D8) | SUMX2PY2(C2:C8,D2:D8) | SUMXMY2(C2:C8,D2:D8) | PERCENTRANK(C2:C8,640) | PERCENTRANK.INC(C2:C8,700) | PERCENTRANK.EXC(C2:C8,700) | PERCENTRANK.EXC(C2:C8,700,5) | PERCENTRANK(C2:C8,5000) | INDEX(MODE.MULT(1,2,3,2,1),2) | PROB(H2:H5,D9:D12,50,60) | PROB(H2:H3,H2:H3,1)
INDEX(LINEST(C2:C8,D2:D8),1,1) | INDEX(LINEST(C2:C8,D2:D8),1,2) | INDEX(LINEST(C2:C8,D2:D8,TRUE,TRUE),2,1) | INDEX(LINEST(C2:C8,D2:D8,TRUE,TRUE),2,2) | INDEX(LINEST(C2:C8,D2:D8,TRUE,TRUE),3,1) | INDEX(LINEST(C2:C8,D2:D8,TRUE,TRUE),3,2) | INDEX(LINEST(C2:C8,D2:D8,TRUE,TRUE),4,1) | INDEX(LINEST(C2:C8,D2:D8,TRUE,TRUE),4,2) | INDEX(LINEST(C2:C8,D2:D8,TRUE,TRUE),5,1) | INDEX(LINEST(C2:C8,D2:D8,TRUE,TRUE),5,2) | INDEX(LINEST(C2:C8,G2:H8,TRUE,TRUE),1,1) | INDEX(LINEST(C2:C8,G2:H8,TRUE,TRUE),1,3) | INDEX(LINEST(C2:C8,G2:H8,TRUE,TRUE),2,2) | INDEX(LINEST(C2:C8,G2:H8,FALSE,TRUE),1,1) | INDEX(LINEST(C2:C8,G2:H8,FALSE,TRUE),2,1) | INDEX(LINEST(C2:C8,G2:H8,FALSE,TRUE),3,1) | INDEX(LOGEST(H3:H8,D3:D8),1,1) | INDEX(LOGEST(H3:H8,D3:D8,TRUE,TRUE),1,2) | INDEX(LOGEST(H3:H8,D3:D8,TRUE,TRUE),2,1) | INDEX(TREND(C2:C8,D2:D8),2) | INDEX(TREND(C2:C8),7) | TREND(C2:C8,D2:D8,0.4) | TREND(C2:C8,G2:H8,G3:H3) | INDEX(GROWTH(H3:H8,D3:D8),2) | GROWTH(H3:H8,D3:D8,0.5)
COUPNUM(45292,46500,2) | COUPPCD(45300,46500,2) | COUPNCD(45300,46500,4) | COUPDAYS(45300,46500,2,1) | COUPDAYS(45300,46500,2,3) | COUPDAYBS(45300,46500,2) | COUPDAYBS(45300,46500,2,1) | COUPDAYSNC(45300,46500,2) | COUPDAYSNC(45300,46500,2,1) | PRICE(39493,43054,0.0575,0.065,100,2,0) | PRICE(39493,43054,0.0575,0.065,100,2,1) | PRICE(39493,43054,0.0575,0.065,100,4,3) | YIELD(39493,42689,0.0575,95.04287,100,2,0) | YIELD(39493,42689,0.0575,95.04287,100,1,2) | DURATION(43282,54058,0.08,0.09,2,1) | MDURATION(39448,42370,0.08,0.09,2,1)
DISC(43282,54058,97.975,100,1) | INTRATE(39493,39583,1000000,1014420,2) | RECEIVED(39493,39583,1000000,0.0575,2) | PRICEDISC(39494,39508,0.0525,100,2) | YIELDDISC(39494,39508,99.795,100,2) | PRICEMAT(39493,39551,39397,0.061,0.061,0) | YIELDMAT(39522,39755,39394,0.0625,100.0123,0) | ACCRINTM(39539,39614,0.1,1000,3) | ODDLPRICE(39485,39614,39370,0.0375,0.0405,100,2,0) | ODDLYIELD(39558,39614,39440,0.0375,99.875,100,2,0) | TBILLPRICE(39538,39600,0.09) | TBILLYIELD(39538,39600,98.45) | TBILLEQ(39538,39600,0.0914)
ISPMT(0.01,1,36,8000000) | PDURATION(0.025,2000,2200) | RRI(96,10000,11000) | DOLLARDE(1.02,16) | DOLLARFR(1.125,16) | FVSCHEDULE(1000,D2:D5) | MIRR(G2:G8,0.1,0.12) | VDB(2400,300,10,0,1) | VDB(2400,300,3650,0,1) | VDB(2400,300,120,6,18) | VDB(2400,300,10,0,0.875,1.5) | VDB(1000,100,5,1,4,2,TRUE) | AMORLINC(2400,39679,39813,300,1,0.15,1) | AMORDEGRC(2400,39679,39813,300,1,0.15,1)
DSUM(A1:F8,"Sales",A10:B12) | DAVERAGE(A1:F8,3,A10:B12) | DCOUNT(A1:F8,"Sales",A10:B12) | DCOUNTA(A1:F8,"Month",A10:A11) | DMAX(A1:F8,"Sales",A10:A11) | DMIN(A1:F8,"Sales",A10:A11) | DPRODUCT(A1:F8,"Rate",A10:A11) | DSTDEV(A1:F8,"Sales",A10:B12) | DSTDEVP(A1:F8,"Sales",A10:B12) | DVAR(A1:F8,"Sales",A10:B12) | DVARP(A1:F8,"Sales",A10:B12) | DGET(A1:F8,"Sales",B10:B11) | DGET(A1:F8,"Sales",A10:A12)
BAHTTEXT(1234.5) | BAHTTEXT(0) | BAHTTEXT(-21) | BAHTTEXT(0.25) | BAHTTEXT(1000001) | BAHTTEXT(11111111.11) | BAHTTEXT(101) | BAHTTEXT(20) | ASC("ＡＢＣ１２３カガパー") | JIS("Abc1ｶﾞﾊﾟ") | INFO("numfile")
ODDFPRICE(39763,44256,39736,39873,0.0785,0.0625,100,2,1) | ODDFYIELD(39763,44256,39736,39873,0.0575,84.5,100,2,0)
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
  // LibreOffice knows BAHTTEXT only in its own files. These are its results there, but for 101, which Thai reads with "et".
  'BAHTTEXT(1234.5)': 'หนึ่งพันสองร้อยสามสิบสี่บาทห้าสิบสตางค์', 'BAHTTEXT(0)': 'ศูนย์บาทถ้วน', 'BAHTTEXT(-21)': 'ลบยี่สิบเอ็ดบาทถ้วน', 'BAHTTEXT(0.25)': 'ยี่สิบห้าสตางค์', 'BAHTTEXT(1000001)': 'หนึ่งล้านหนึ่งบาทถ้วน', 'BAHTTEXT(11111111.11)': 'สิบเอ็ดล้านหนึ่งแสนหนึ่งหมื่นหนึ่งพันหนึ่งร้อยสิบเอ็ดบาทสิบเอ็ดสตางค์', 'BAHTTEXT(101)': 'หนึ่งร้อยเอ็ดบาทถ้วน', 'BAHTTEXT(20)': 'ยี่สิบบาทถ้วน',
  // LibreOffice has no working ODDF functions. The results are from Microsoft's examples.
  'ODDFPRICE(39763,44256,39736,39873,0.0785,0.0625,100,2,1)': 113.597717474079, 'ODDFYIELD(39763,44256,39736,39873,0.0575,84.5,100,2,0)': 0.0772455415972243,
  'ATANH(1)': '#NUM!', 'COT(0)': '#DIV/0!', 'COMBINA(0,0)': 1, 'BITAND(-1,2)': '#NUM!', 'DEC2BIN(512)': '#NUM!', 'BIN2DEC("12")': '#NUM!', 'DEC2BIN(9,2)': '#NUM!', 'GAMMA(0)': '#NUM!', 'PERCENTRANK(C2:C8,5000)': '#N/A', 'PROB(H2:H3,H2:H3,1)': '#NUM!', 'CONVERT(2.5,"ft","sec")': '#N/A', 'DGET(A1:F8,"Sales",B10:B11)': '#NUM!', 'DGET(A1:F8,"Sales",A10:A12)': '#NUM!',
  // LibreOffice before 24.8 loses these names in an Excel file. The results are from Microsoft's examples.
  'ARABIC("-LVII")': -57, 'IMREAL(IMTAN("4+3i"))': 0.00490825806749606, 'IMAGINARY(IMTAN("4+3i"))': 1.00070953606723, 'IMREAL(IMSINH("4+3i"))': -27.0168132580039, 'IMREAL(IMCOSH("4+3i"))': -27.0349456030742, 'IMREAL(IMSEC("4+3i"))': -0.0652940278579471, 'IMREAL(IMCSC("4+3i"))': -0.0754898329158637, 'IMREAL(IMCOT("4+3i"))': 0.00490118239430447, 'IMREAL(IMSECH("4+3i"))': -0.0362534969158689, 'IMREAL(IMCSCH("4+3i"))': -0.036275889628626, 'BINOM.DIST.RANGE(60,0.75,48)': 0.0839749674290475, 'BINOM.DIST.RANGE(60,0.75,45,50)': 0.5236297934718672,
  // LibreOffice rounds these units and Bessel values after about seven digits, and counts the days of a bond's last coupons differently from Microsoft's examples (10.9191453 and 5.73567).
  'BESSELK(1.5,1)': 0.2773878004568438, 'BESSELK(0.2,0)': 1.7527038555281462, 'CONVERT(1,"lbm","kg")': 0.45359237, 'CONVERT(1,"HP","W")': 745.69987158227, 'CONVERT(1,"atm","psi")': 14.6959487755134, 'CONVERT(1,"cal","J")': 4.1868, 'CONVERT(1,"ton","kg")': 907.18474, 'CONVERT(1,"stone","lbm")': 14, 'CONVERT(1,"BTU","J")': 1055.05585262, 'DURATION(43282,54058,0.08,0.09,2,1)': 10.919145281591927, 'MDURATION(39448,42370,0.08,0.09,2,1)': 5.735669813918838,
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
