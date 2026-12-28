import assert from 'node:assert/strict';
import { test } from 'node:test';
import { equationText, mathML, mathSource, parseMath } from '../src/math.ts';
import { ommlPart, readOmml } from '../src/docx/omml.ts';
import { parseXml } from '../src/docx/xml.ts';

/** Well-known equations in the form this program writes them, so that nothing may change on the way. */
export const KNOWN = [
  'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', 'a^2 + b^2 = c^2', 'e^{i\\pi} + 1 = 0', 'E = mc^2', "f'(x) = \\lim_{h \\to 0}\\frac{f(x + h) - f(x)}{h}", "y'' + \\omega^2y = 0",
  '\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}', '\\sum_{n = 1}^\\infty\\frac{1}{n^2} = \\frac{\\pi^2}{6}', '\\prod_{i = 1}^nx_i \\leq \\sqrt[n]{x_1x_2\\cdots x_n}', '(a + b)^n = \\sum_{k = 0}^n\\binom{n}{k}a^kb^{n - k}',
  'A = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}', '\\left|x\\right| = \\begin{cases} x & \\text{if }x \\geq 0 \\\\ -x & \\text{if }x < 0 \\end{cases}', '\\begin{aligned} 2x + 3 & = 7 \\\\ x & = 2 \\end{aligned}', '\\det\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix} = ad - bc',
  '\\vec{F} = m\\vec{a}', '\\hat{x} + \\overline{x + y} + \\underline{z}', '\\underbrace{1 + 1 + \\cdots + 1}_{n}', '\\overset{?}{=}', 'x \\in \\mathbb{R}', '\\mathbf{v}\\cdot\\mathbf{w}', '\\sin^2\\theta + \\cos^2\\theta = 1', '\\left[0,1\\right)', '\\left|\\frac{a}{b}\\right|', '\\{1,2,3\\}', '\\lfloor x\\rfloor', '50\\%', '2H_2 + O_2 \\rightleftharpoons 2H_2O', 'x_i^2', '\\oint_CP\\,dx', '{x^2}^3', '3.14 \\approx \\pi',
];
test('equations are read and written as text without a change', () => { for (const s of KNOWN) { const { tree, unknown } = parseMath(s); assert.deepEqual(unknown, [], s); assert.equal(mathSource(tree), s); assert.deepEqual(parseMath(mathSource(tree)).tree, tree); } });
test('other ways to write the same are understood', () => {
  for (const [a, b] of [['\\frac12', '\\frac{1}{2}'], ['x\\le y\\ne z', 'x \\leq y \\neq z'], ['\\left( a \\right)', '(a)'], ['α+β≤∞', '\\alpha + \\beta \\leq \\infty'], ['\\begin{align*}a&=b\\\\c&=d\\\\\\end{align*}', '\\begin{aligned} a & = b \\\\ c & = d \\end{aligned}'], ['x^{a}_{b}', 'x_b^a'], ['\\mathrm{sin} x', '\\sin x'], ['\\alpha b', '\\alpha b'], ['|a| + |b_1|', '\\left|a\\right| + \\left|b_1\\right|'], ['P(A|B)', 'P(A|B)']]) assert.equal(mathSource(parseMath(a!).tree), b);
  assert.equal(equationText('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'), 'x = (−b ± √(b^2 − 4ac))/(2a)');
});
test('nothing that is typed breaks it, and nothing gets through as a tag', () => {
  for (const s of ['', '\\', '{', '}}}', '^', '__', '\\frac', '\\frac{', '\\left', '\\left(', '\\right)', '\\begin', '\\begin{pmatrix} 1 & ', '\\begin{x}\\end{x}', '&&\\\\', '(((', ')))((', '\\sqrt[', '\\sqrt[3', '\\text{', 'a^b^c', '\\nosuch{x}', '$x$', '('.repeat(4000), '{'.repeat(4000), '\\sqrt{'.repeat(700), '[('.repeat(2000), '\u0000\ud800']) { const { tree } = parseMath(s), again = parseMath(mathSource(tree)); assert.ok(mathML(tree).startsWith('<math')); assert.ok(again); }
  assert.deepEqual(parseMath('\\nosuch{x}').unknown, ['\\nosuch']); const bad = mathML(parseMath('\\text{<img src=x onerror=alert(1)>}<script>"\'').tree); assert.ok(!/<(img|script)/.test(bad)); parseXml(bad);
});
test('equations go through the form of Word files without a change', () => { for (const s of KNOWN) { let odd = 0; assert.equal(mathSource(readOmml(parseXml(ommlPart(parseMath(s).tree, false)), () => odd++)), s); assert.equal(odd, 0, s); } });
