/** What each function in Sheets does, in one sentence, by group. The test checks that every function is here in every language. */
export default `# Maths
SUM|Adds numbers.
PRODUCT|Multiplies numbers.
SUMIF|Adds the numbers that meet one condition.
SUMIFS|Adds the numbers that meet several conditions.
SUMPRODUCT|Multiplies ranges cell by cell and adds the results.
SUMSQ|Adds the squares of numbers.
SUMX2MY2|Adds the differences of the squares of two ranges.
SUMX2PY2|Adds the squares of two ranges.
SUMXMY2|Adds the squared differences between two ranges.
SUBTOTAL|Adds, counts or averages a list, without rows that a filter hides and without other subtotals.
AGGREGATE|Adds, counts or ranks a list and can skip errors and hidden rows.
PERCENTOF|What share of a total some values make up.
ROUND|Rounds to a number of decimals.
ROUNDUP|Rounds away from zero.
ROUNDDOWN|Rounds towards zero.
MROUND|Rounds to the nearest multiple.
INT|Rounds down to a whole number.
TRUNC|Cuts off the decimals.
CEILING|Rounds up to a multiple.
CEILING.MATH|Rounds up to a multiple, and says which way negative numbers go.
CEILING.PRECISE|Rounds up to a multiple, whatever the sign.
ISO.CEILING|Rounds up to a multiple, whatever the sign.
FLOOR|Rounds down to a multiple.
FLOOR.MATH|Rounds down to a multiple, and says which way negative numbers go.
FLOOR.PRECISE|Rounds down to a multiple, whatever the sign.
EVEN|Rounds up to the next even number.
ODD|Rounds up to the next odd number.
ABS|The number without its sign.
SIGN|1, 0 or -1 for a positive number, zero or a negative one.
MOD|What is left over after dividing.
QUOTIENT|The whole part of a division.
POWER|A number raised to a power.
SQRT|The square root.
SQRTPI|The square root of a number times pi.
EXP|The number e raised to a power.
LN|The natural logarithm.
LOG|The logarithm for a base you choose.
LOG10|The logarithm for base 10.
PI|The number pi.
RAND|A random number between 0 and 1.
RANDBETWEEN|A random whole number between two others.
FACT|The factorial: 5 gives 5×4×3×2×1.
FACTDOUBLE|The double factorial: 7 gives 7×5×3×1.
COMBIN|In how many ways some things can be chosen from a group.
COMBINA|In how many ways things can be chosen when each may be chosen again.
PERMUT|In how many orders some things can be chosen from a group.
PERMUTATIONA|In how many orders things can be chosen when each may be chosen again.
MULTINOMIAL|The factorial of a sum divided by the factorials of its parts.
GCD|The largest number that divides all of them.
LCM|The smallest number that all of them divide.
SERIESSUM|The sum of a power series.
ROMAN|Writes a number in Roman numerals.
ARABIC|Reads Roman numerals as a number.
SIN|The sine of an angle in radians.
COS|The cosine of an angle in radians.
TAN|The tangent of an angle in radians.
COT|The cotangent of an angle.
SEC|The secant of an angle.
CSC|The cosecant of an angle.
ASIN|The angle whose sine this is.
ACOS|The angle whose cosine this is.
ATAN|The angle whose tangent this is.
ATAN2|The angle of a point seen from the origin.
ACOT|The angle whose cotangent this is.
SINH|The hyperbolic sine.
COSH|The hyperbolic cosine.
TANH|The hyperbolic tangent.
COTH|The hyperbolic cotangent.
SECH|The hyperbolic secant.
CSCH|The hyperbolic cosecant.
ASINH|The inverse hyperbolic sine.
ACOSH|The inverse hyperbolic cosine.
ATANH|The inverse hyperbolic tangent.
ACOTH|The inverse hyperbolic cotangent.
DEGREES|Turns radians into degrees.
RADIANS|Turns degrees into radians.
MMULT|Multiplies two matrices.
MDETERM|The determinant of a matrix.
MINVERSE|The inverse of a matrix.
MUNIT|A matrix with ones from corner to corner.
# Statistics
AVERAGE|The average.
AVERAGEIF|The average of the numbers that meet one condition.
AVERAGEIFS|The average of the numbers that meet several conditions.
AVERAGEA|The average, with text as 0 and TRUE as 1.
COUNT|Counts the cells with numbers.
COUNTA|Counts the cells that are not empty.
COUNTBLANK|Counts the empty cells.
COUNTIF|Counts the cells that meet one condition.
COUNTIFS|Counts the rows that meet several conditions.
MAX|The largest number.
MIN|The smallest number.
MAXIFS|The largest number that meets conditions.
MINIFS|The smallest number that meets conditions.
MAXA|The largest value, with text as 0 and TRUE as 1.
MINA|The smallest value, with text as 0 and TRUE as 1.
LARGE|The second, third or nth largest number.
SMALL|The second, third or nth smallest number.
MEDIAN|The number in the middle.
MODE.SNGL|The number that occurs most often.
MODE.MULT|All the numbers that occur most often.
RANK.EQ|The place of a number in a ranking; equal numbers share the best place.
RANK.AVG|The place of a number in a ranking; equal numbers share the average place.
PERCENTILE.INC|The value below which a share of the numbers lies.
PERCENTILE.EXC|The value below which a share of the numbers lies, without the ends.
QUARTILE.INC|The value at a quarter, half or three quarters of the numbers.
QUARTILE.EXC|The value at a quarter, half or three quarters, without the ends.
PERCENTRANK.INC|The share of the numbers that lies below this one.
PERCENTRANK.EXC|The share of the numbers that lies below this one, without the ends.
TRIMMEAN|The average without the most extreme values.
GEOMEAN|The geometric mean, for growth rates.
HARMEAN|The harmonic mean, for speeds and prices.
STDEV.S|The standard deviation of a sample.
STDEV.P|The standard deviation of everything.
STDEVA|The standard deviation of a sample, with text as 0 and TRUE as 1.
STDEVPA|The standard deviation of everything, with text as 0 and TRUE as 1.
VAR.S|The variance of a sample.
VAR.P|The variance of everything.
VARA|The variance of a sample, with text as 0 and TRUE as 1.
VARPA|The variance of everything, with text as 0 and TRUE as 1.
DEVSQ|The sum of the squared distances from the average.
AVEDEV|The average distance from the average.
SKEW|Whether the values lean to one side, for a sample.
SKEW.P|Whether the values lean to one side, for everything.
KURT|How heavy the tails of the values are.
STANDARDIZE|How many standard deviations a value lies from the average.
FREQUENCY|Counts how many numbers fall into each class.
CORREL|How closely two lists move together, from -1 to 1.
PEARSON|How closely two lists move together, from -1 to 1.
RSQ|How much of one list the other explains, from 0 to 1.
COVARIANCE.P|How two lists vary together, for everything.
COVARIANCE.S|How two lists vary together, for a sample.
SLOPE|How steep the line through the points is.
INTERCEPT|Where the line through the points crosses the axis.
STEYX|How far the points lie from their line.
FORECAST.LINEAR|What the line through the points says for a new x.
TREND|Values on the straight line through the points.
FORECAST.ETS|What comes next, going on with the slope and the seasons so far.
FORECAST.ETS.CONFINT|How far the forecast may be off, up or down.
FORECAST.ETS.SEASONALITY|After how many points the ups and downs repeat.
FORECAST.ETS.STAT|A measure of how well the forecast fits.
GROWTH|Values on the growth curve through the points.
LINEST|The straight line that fits the points best, also with several causes, and how good it is.
LOGEST|The growth curve that fits the points best, and how good it is.
CONFIDENCE.NORM|How far the true average may lie from the one found.
CONFIDENCE.T|How far the true average may lie from the one found, for a small sample.
T.TEST|How likely two groups differ only by chance.
Z.TEST|How likely an average this high is by chance.
F.TEST|How likely two groups have the same spread.
CHISQ.TEST|How likely counts differ from the expected ones only by chance.
PROB|The chance that a value lies between two borders.
NORM.DIST|The bell curve for an average and a deviation.
NORM.INV|The value on a bell curve for a chance.
NORM.S.DIST|The standard bell curve.
NORM.S.INV|The value on the standard bell curve for a chance.
GAUSS|The chance between the average and a number of deviations.
PHI|The height of the standard bell curve.
LOGNORM.DIST|The curve of values whose logarithm follows a bell curve.
LOGNORM.INV|The value on that curve for a chance.
T.DIST|The t curve, for small samples.
T.DIST.RT|The chance above a value on the t curve.
T.DIST.2T|The chance on both sides of the t curve.
T.INV|The value on the t curve for a chance.
T.INV.2T|The value on the t curve for a chance on both sides.
CHISQ.DIST|The chi-squared curve.
CHISQ.DIST.RT|The chance above a value on the chi-squared curve.
CHISQ.INV|The value on the chi-squared curve for a chance.
CHISQ.INV.RT|The value on the chi-squared curve for the chance above it.
F.DIST|The F curve, for comparing spreads.
F.DIST.RT|The chance above a value on the F curve.
F.INV|The value on the F curve for a chance.
F.INV.RT|The value on the F curve for the chance above it.
BINOM.DIST|The chance of a number of successes in so many tries.
BINOM.DIST.RANGE|The chance that the successes lie between two numbers.
BINOM.INV|The number of successes that a chance belongs to.
NEGBINOM.DIST|The chance of a number of failures before enough successes.
HYPGEOM.DIST|The chance of a number of hits when drawing without putting back.
POISSON.DIST|The chance of a number of events in a period.
EXPON.DIST|The chance of waiting so long for the next event.
WEIBULL.DIST|The curve for how long things last.
GAMMA.DIST|The gamma curve, for waiting times.
GAMMA.INV|The value on the gamma curve for a chance.
BETA.DIST|The beta curve, for shares.
BETA.INV|The value on the beta curve for a chance.
GAMMA|The gamma function, a factorial for all numbers.
GAMMALN|The logarithm of the gamma function.
GAMMALN.PRECISE|The logarithm of the gamma function.
FISHER|The Fisher transformation of a correlation.
FISHERINV|Back from the Fisher transformation.
# Money
PMT|The payment per period for a loan.
IPMT|The interest in one payment of a loan.
PPMT|The part of one payment that pays off a loan.
CUMIPMT|The interest paid between two payments of a loan.
CUMPRINC|What is paid off between two payments of a loan.
ISPMT|The interest in a period when the same amount is paid off each time.
NPER|How many payments a loan or a savings plan takes.
RATE|The interest rate per period of a loan.
PV|What future payments are worth today.
FV|What savings with interest grow to.
FVSCHEDULE|What an amount grows to with changing interest rates.
NPV|What a row of yearly amounts is worth today.
XNPV|What amounts on given dates are worth today.
IRR|The yearly return of an investment.
XIRR|The yearly return of amounts on given dates.
MIRR|The yearly return when loans and savings have different rates.
RRI|The growth rate from one amount to another.
PDURATION|How many periods an amount needs to grow to another.
EFFECT|The real yearly rate when interest is added several times a year.
NOMINAL|The named yearly rate for a real one.
SLN|What something loses in value each year, always the same.
SYD|What something loses in value in a year, more at the start.
DB|What something loses in value in a year, by a fixed percentage.
DDB|What something loses in value in a year, twice as fast.
VDB|What something loses in value between two moments.
AMORLINC|What something loses in value in a year, the French way, always the same.
AMORDEGRC|What something loses in value in a year, the French way, more at the start.
PRICE|The price of a bond.
PRICEDISC|The price of a bond sold below its value.
PRICEMAT|The price of a bond that pays its interest at the end.
YIELD|The yearly return of a bond.
YIELDDISC|The yearly return of a bond sold below its value.
YIELDMAT|The yearly return of a bond that pays its interest at the end.
ODDLPRICE|The price of a bond whose last period is shorter or longer.
ODDFPRICE|The price of a bond whose first period is shorter or longer.
ODDFYIELD|What a bond with an odd first period earns a year.
ODDLYIELD|The yearly return of a bond whose last period is shorter or longer.
ACCRINT|The interest a bond has built up since it was issued.
ACCRINTM|The interest of a bond that pays it at the end.
DISC|The discount rate of a bond.
INTRATE|The interest rate of a bond that pays once.
RECEIVED|What a bond that pays once gives at the end.
DURATION|How long the money in a bond is tied up on average.
MDURATION|How much a bond's price moves when rates move.
COUPNUM|How many times a bond still pays interest.
COUPNCD|The next day a bond pays interest.
COUPPCD|The last day a bond paid interest.
COUPDAYS|The days in the bond's interest period.
COUPDAYBS|The days since a bond last paid interest.
COUPDAYSNC|The days until a bond next pays interest.
TBILLPRICE|The price of a treasury bill.
TBILLYIELD|The return of a treasury bill.
TBILLEQ|The return of a treasury bill, compared with a bond.
DOLLARDE|Turns a price in fractions, such as sixteenths, into decimals.
DOLLARFR|Turns a price in decimals into fractions.
# Dates and times
TODAY|The date of today.
NOW|The date and time of now.
DATE|A date from a year, a month and a day.
TIME|A time from hours, minutes and seconds.
DATEVALUE|Reads a text as a date.
TIMEVALUE|Reads a text as a time.
YEAR|The year of a date.
MONTH|The month of a date, 1 to 12.
DAY|The day of the month.
HOUR|The hour of a time.
MINUTE|The minutes of a time.
SECOND|The seconds of a time.
WEEKDAY|The day of the week as a number.
WEEKNUM|The number of the week in the year.
ISOWEEKNUM|The number of the week as calendars in Europe and Africa count it.
DAYS|The days between two dates.
DAYS360|The days between two dates when every month has 30 days.
DATEDIF|The years, months or days between two dates, such as an age.
YEARFRAC|The part of a year between two dates.
EDATE|The same day some months later or earlier.
EOMONTH|The last day of a month.
WORKDAY|The date some working days later or earlier.
WORKDAY.INTL|The date some working days later, with your own weekend.
NETWORKDAYS|The working days between two dates.
NETWORKDAYS.INTL|The working days between two dates, with your own weekend.
# Text
CONCAT|Joins texts and ranges.
CONCATENATE|Joins texts.
TEXTJOIN|Joins texts with something between them, such as a comma.
TEXTSPLIT|Splits a text into cells.
TEXTBEFORE|The text before a word or sign.
TEXTAFTER|The text after a word or sign.
LEFT|The first letters of a text.
BAHTTEXT|An amount written out in Thai words.
ASC|Makes wide Japanese letters narrow.
DBCS|Makes narrow Japanese letters wide.
JIS|The same as DBCS.
RIGHT|The last letters of a text.
MID|Letters from the middle of a text.
LEN|How many letters a text has.
UPPER|Turns a text into capitals.
LOWER|Turns a text into small letters.
PROPER|Begins every word with a capital.
TRIM|Takes away spaces that are too many.
CLEAN|Takes away signs that cannot be printed.
FIND|Where a text stands in another, minding capitals.
SEARCH|Where a text stands in another, not minding capitals.
SUBSTITUTE|Replaces a word in a text.
REPLACE|Replaces letters at a place in a text.
REPT|Repeats a text.
EXACT|Whether two texts are exactly the same.
TEXT|Writes a number or date the way you say, as text.
VALUE|Reads a text as a number.
NUMBERVALUE|Reads a text as a number, with your own decimal sign.
FIXED|Rounds a number and writes it as text.
DOLLAR|Writes a number as text with a dollar sign.
T|The value if it is text, and nothing if not.
CHAR|The sign that belongs to a number.
CODE|The number of the first sign.
UNICHAR|The sign for a Unicode number, from any script.
UNICODE|The Unicode number of the first sign.
REGEXTEST|Whether a text matches a pattern.
REGEXEXTRACT|Takes what matches a pattern out of a text.
REGEXREPLACE|Replaces what matches a pattern.
ARRAYTOTEXT|Writes a whole range as one text.
VALUETOTEXT|Writes any value as text.
ENCODEURL|Makes a text fit for a web address.
HYPERLINK|A link with a text of your own.
# Look up
XLOOKUP|Finds a value in one list and gives what stands beside it in another.
VLOOKUP|Finds a value in the first column and gives a cell from its row.
HLOOKUP|Finds a value in the first row and gives a cell from its column.
LOOKUP|Finds a value in a sorted list.
MATCH|The place of a value in a list.
XMATCH|The place of a value in a list, with more ways to search.
INDEX|The cell at a row and a column of a range.
CHOOSE|One of several values, by its number.
OFFSET|A range some rows and columns away.
INDIRECT|The range whose name is written in a text.
ADDRESS|The name of a cell as text.
ROW|The number of a row.
COLUMN|The number of a column.
ROWS|How many rows a range has.
COLUMNS|How many columns a range has.
AREAS|How many parts a range has.
FORMULATEXT|The formula in a cell, as text.
# Logic
IF|One value if something is true, another if not.
IFS|The value of the first condition that is true.
SWITCH|Picks the value that belongs to a case.
IFERROR|Another value when a formula gives an error.
IFNA|Another value when something is not found.
AND|True when all are true.
OR|True when at least one is true.
XOR|True when an odd number of them is true.
NOT|Turns true into false and the other way round.
TRUE|The value TRUE.
FALSE|The value FALSE.
LET|Gives names to steps of a formula.
LAMBDA|Makes a function of your own.
ISOMITTED|Whether a LAMBDA was not given this value.
# Lists and tables
FILTER|Only the rows that meet a condition.
SORT|Sorts a range.
SORTBY|Sorts a range by another one.
UNIQUE|Each value once.
GROUPBY|Adds up a list per group, with totals.
PIVOTBY|Adds up a list per group, down and across, with totals.
PIVOT|A pivot table that is always up to date.
GETPIVOTDATA|One number out of a pivot table, found by its names.
SEQUENCE|A row of numbers, such as 1, 2, 3.
RANDARRAY|A range full of random numbers.
TRANSPOSE|Turns rows into columns.
TAKE|The first or last rows and columns.
DROP|Leaves out the first or last rows and columns.
CHOOSECOLS|Some columns of a range.
CHOOSEROWS|Some rows of a range.
EXPAND|Makes a range larger and fills the new cells.
TRIMRANGE|Takes away empty rows and columns at the edges.
VSTACK|Puts ranges below one another.
HSTACK|Puts ranges beside one another.
TOCOL|Puts a range into one column.
TOROW|Puts a range into one row.
WRAPROWS|Breaks a list into rows.
WRAPCOLS|Breaks a list into columns.
MAP|Uses a formula on every value.
REDUCE|Works through a list and keeps one result.
SCAN|Works through a list and keeps every step, such as a running total.
BYROW|One result for each row.
BYCOL|One result for each column.
MAKEARRAY|Fills a range by a formula.
WHATIF|The results of formulas for many numbers at once.
SPARKLINE|A small chart inside a cell.
DSUM|Adds a column of a list, for the rows that meet conditions in cells.
DAVERAGE|The average of a column, for the rows that meet conditions in cells.
DCOUNT|Counts the numbers in a column, for the rows that meet conditions in cells.
DCOUNTA|Counts the filled cells in a column, for the rows that meet conditions in cells.
DGET|The one value of the row that meets conditions in cells.
DMAX|The largest number of a column, for the rows that meet conditions in cells.
DMIN|The smallest number of a column, for the rows that meet conditions in cells.
DPRODUCT|Multiplies a column, for the rows that meet conditions in cells.
DSTDEV|The standard deviation of a sample, for the rows that meet conditions in cells.
DSTDEVP|The standard deviation of everything, for the rows that meet conditions in cells.
DVAR|The variance of a sample, for the rows that meet conditions in cells.
DVARP|The variance of everything, for the rows that meet conditions in cells.
# Engineering
CONVERT|Turns one unit into another, such as miles into kilometres.
BIN2DEC|Binary to decimal.
BIN2HEX|Binary to hexadecimal.
BIN2OCT|Binary to octal.
DEC2BIN|Decimal to binary.
DEC2HEX|Decimal to hexadecimal.
DEC2OCT|Decimal to octal.
HEX2BIN|Hexadecimal to binary.
HEX2DEC|Hexadecimal to decimal.
HEX2OCT|Hexadecimal to octal.
OCT2BIN|Octal to binary.
OCT2DEC|Octal to decimal.
OCT2HEX|Octal to hexadecimal.
BASE|Writes a number in a base from 2 to 36.
DECIMAL|Reads a number written in a base from 2 to 36.
BITAND|The bits that both numbers have.
BITOR|The bits that at least one number has.
BITXOR|The bits that only one of the numbers has.
BITLSHIFT|Moves the bits to the left.
BITRSHIFT|Moves the bits to the right.
DELTA|1 when two numbers are equal, else 0.
GESTEP|1 when a number reaches a step, else 0.
ERF|The error function.
ERF.PRECISE|The error function from 0.
ERFC|What the error function leaves up to 1.
ERFC.PRECISE|What the error function leaves up to 1.
BESSELI|The modified Bessel function I.
BESSELJ|The Bessel function J.
BESSELK|The modified Bessel function K.
BESSELY|The Bessel function Y.
COMPLEX|Makes a complex number, such as 3+4i.
IMREAL|The real part of a complex number.
IMAGINARY|The imaginary part of a complex number.
IMABS|The size of a complex number.
IMARGUMENT|The angle of a complex number.
IMCONJUGATE|The complex number mirrored: 3+4i gives 3-4i.
IMSUM|Adds complex numbers.
IMSUB|Subtracts complex numbers.
IMPRODUCT|Multiplies complex numbers.
IMDIV|Divides complex numbers.
IMPOWER|A complex number raised to a power.
IMSQRT|The square root of a complex number.
IMEXP|The number e raised to a complex number.
IMLN|The natural logarithm of a complex number.
IMLOG10|The logarithm for base 10 of a complex number.
IMLOG2|The logarithm for base 2 of a complex number.
IMSIN|The sine of a complex number.
IMCOS|The cosine of a complex number.
IMTAN|The tangent of a complex number.
IMCOT|The cotangent of a complex number.
IMSEC|The secant of a complex number.
IMCSC|The cosecant of a complex number.
IMSINH|The hyperbolic sine of a complex number.
IMCOSH|The hyperbolic cosine of a complex number.
IMSECH|The hyperbolic secant of a complex number.
IMCSCH|The hyperbolic cosecant of a complex number.
# Information
ISBLANK|Whether a cell is empty.
ISNUMBER|Whether it is a number.
ISTEXT|Whether it is text.
ISNONTEXT|Whether it is anything but text.
ISLOGICAL|Whether it is TRUE or FALSE.
ISERROR|Whether it is an error.
ISERR|Whether it is an error other than #N/A.
ISNA|Whether it is the error #N/A.
ISEVEN|Whether a number is even.
ISODD|Whether a number is odd.
ISFORMULA|Whether a cell holds a formula.
ISREF|Whether it is a place on a sheet.
N|The value as a number.
NA|The error #N/A, for what is not known.
TYPE|Which kind of value it is, as a number.
ERROR.TYPE|Which error it is, as a number.
CELL|The row, column, name or kind of a cell.
INFO|Something about the program, such as the number of sheets.
SHEET|The number of a sheet.
SHEETS|How many sheets the file has.
# Older names
MODE|The same as MODE.SNGL.
RANK|The same as RANK.EQ.
PERCENTILE|The same as PERCENTILE.INC.
QUARTILE|The same as QUARTILE.INC.
PERCENTRANK|The same as PERCENTRANK.INC.
STDEV|The same as STDEV.S.
STDEVP|The same as STDEV.P.
VAR|The same as VAR.S.
VARP|The same as VAR.P.
COVAR|The same as COVARIANCE.P.
FORECAST|The same as FORECAST.LINEAR.
CONFIDENCE|The same as CONFIDENCE.NORM.
TTEST|The same as T.TEST.
ZTEST|The same as Z.TEST.
FTEST|The same as F.TEST.
CHITEST|The same as CHISQ.TEST.
NORMDIST|The same as NORM.DIST.
NORMINV|The same as NORM.INV.
NORMSDIST|The same as NORM.S.DIST.
NORMSINV|The same as NORM.S.INV.
LOGNORMDIST|The older LOGNORM.DIST.
LOGINV|The same as LOGNORM.INV.
TDIST|The older T.DIST.RT and T.DIST.2T.
TINV|The same as T.INV.2T.
CHIDIST|The same as CHISQ.DIST.RT.
CHIINV|The same as CHISQ.INV.RT.
FDIST|The same as F.DIST.RT.
FINV|The same as F.INV.RT.
BINOMDIST|The same as BINOM.DIST.
CRITBINOM|The same as BINOM.INV.
NEGBINOMDIST|The older NEGBINOM.DIST.
HYPGEOMDIST|The older HYPGEOM.DIST.
POISSON|The same as POISSON.DIST.
EXPONDIST|The same as EXPON.DIST.
WEIBULL|The same as WEIBULL.DIST.
GAMMADIST|The same as GAMMA.DIST.
GAMMAINV|The same as GAMMA.INV.
BETADIST|The older BETA.DIST.
BETAINV|The same as BETA.INV.
`;
