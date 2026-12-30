/** Finds every sentence people can see: literals given to t(), and what the server says when something is refused. */
import { globSync, readFileSync } from 'node:fs';
import { parseSync } from 'vite';

/** The literals an expression can give. False when it is something else, such as a name kept in a table. */
const strings = (n, out) => {
  switch (n.type) {
    case 'Literal': if (typeof n.value === 'string') out.push(n.value); return true;
    case 'TemplateLiteral': out.push(n.quasis.map((q, i) => (i ? `{${i - 1}}` : '') + q.value.cooked).join('')); return true;
    case 'ConditionalExpression': return [strings(n.consequent, out), strings(n.alternate, out)].every(Boolean);
    case 'LogicalExpression': return [strings(n.left, out), strings(n.right, out)].every(Boolean);
    case 'ParenthesizedExpression': case 'TSNonNullExpression': case 'TSAsExpression': case 'ChainExpression': return strings(n.expression, out);
    case 'MemberExpression': { const o = n.object.type === 'ParenthesizedExpression' ? n.object.expression : n.object; if (o.type !== 'ObjectExpression') return false; return o.properties.map((p) => strings(p.value, out)).every(Boolean); }
    default: return false;
  }
};
/** Tables whose words are shown through t(name). */
const TABLES = new Set('TEST_NAMES ACTIONS ROLES KEEP KINDS ABOUT KIND_NAMES KIND_WORDS RULES PERIOD_NAMES HOW_NAMES LOOKS TOTAL_NAMES DATE_TESTS TESTS SPARK_NAMES SPARK_COLORS LAYOUT_NAMES MOVES COMES SLOT_NAMES SHAPE_NAMES HINTS VIEWS THEMES TEMPLATES SHEET_TEMPLATES SLIDE_TEMPLATES FORM_TEMPLATES PLAN_TEMPLATES NOTEBOOK_TEMPLATES PAGE_TEMPLATES PRIORITIES FORMATS CURRENCIES MARKS SIDE_NAMES WAYS GROUPS READY STYLES ANSWERS WARNINGS SCALES BARS ICONS names'.split(' '));
/** Names, keys and marks in the code of the app that look like words. Any other text that begins like a sentence has to be translated, also when t() gets it by a detour. */
const NAMES = /^(Baobab.*|Africa|America|Asia|Europe|Australia|Pacific|Atlantic|Indian|Antarctica|English|Français|Português|Kiswahili|Yorùbá|Afrikaans|Times New Roman|Courier New|Calibri|Cambria|Carlito.*|Caladea.*|Gelasio.*|Helvetica.*|Arial|Georgia|Verdana|Edge|Firefox|Opera|Chrome|Safari|Android|Windows|Linux|Office|Call:|Process|Unidentified|AltGraph|ContextMenu|Bracket(Left|Right)|KeyM|KeyD|Backquote|Equal|Minus|Digit\d|Del|Aa|Mensah, Ama.*|Widget|Tx|Btn|Ch|Off|NeedAppearances|ByteRange|Length|Crypt|ObjStm|EncryptMetadata|Standard|StmF|StrF|Tadb|DocOpen|StdCF|Perms|Extensions|AcroForm|Annots|Fields|Type3|Encoding|StructTreeRoot|MarkInfo|PieceInfo|Outlines|Dests|OpenAction|Threads|Metadata|Resources|MediaBox|CropBox|Rotate|Annot|Enter|Escape|Tab|Home|End|Page(Up|Down)|Delete|Backspace|Control|Arrow\w+|Content-.*|\w+Error|ProseMirror.*|(Ctrl|Alt|Shift|Mod)[ +-].*)$/;
/** Parts of sentences that are put together, in entryText and inTheWay of Sheets. */
const PARTS = ['a whole number', 'a number', 'a date', 'a text whose length is', 'a value', 'between {0} and {1}', 'not between {0} and {1}', 'equal to {0}', 'other than {0}', 'after {0}', 'greater than {0}', 'before {0}', 'less than {0}', 'from {0}', 'of at least {0}', 'at least {0}', 'up to {0}', 'of at most {0}', 'at most {0}', '{0} is not empty', 'some of them are not empty'];
/** Words, not the names a program uses: with a capital, a space or a digit in front. */
const wordy = (s) => /^\p{Lu}[\p{L}\d]*$|^[\p{L}\d“{].* /u.test(s) && !/^[A-Z0-9_]{2,}$|^[a-z]+([A-Z]\w*| [a-z0-9#])+$|[#%;=<>\\]|^\d+( \d+)+|^\{\d\} et al|yyyy|AM\/PM/.test(s);
const inside = (n, out) => walk(n, (x) => { if (x.type === 'Property' && x.key) x.key = null; if (x.type === 'Literal' && typeof x.value === 'string' && wordy(x.value)) out.push(x.value); });
const walk = (n, see) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { for (const x of n) walk(x, see); return; } if (typeof n.type === 'string') see(n); for (const k in n) if (k !== 'type') walk(n[k], see); };
const nameOf = (c) => (c?.type === 'Identifier' ? c.name : c?.type === 'MemberExpression' ? c.property.name ?? '' : '');
export function find() {
  const said = new Map(), open = [], refused = new Map(), add = (m, s, at) => { if (/\p{L}{2}/u.test(s) && !/ et al\.$/.test(s)) (m.get(s) ?? m.set(s, []).get(s)).push(at); };
  const table = (n, at) => { // a table by its name, or written where it is used
    let of = null; if (n.type === 'VariableDeclarator' && TABLES.has(n.id?.name)) of = n.init; else if (n.type === 'CallExpression' && nameOf(n.callee) === 'map' && n.arguments[0]?.type === 'ArrowFunctionExpression') { let o = n.callee.object; while (o.type === 'ParenthesizedExpression' || o.type === 'TSAsExpression') o = o.expression; if (o.type === 'ArrayExpression') { let used = false; walk(n.arguments[0], (x) => { if (x.type === 'CallExpression' && nameOf(x.callee) === 't' && x.arguments[0]?.type === 'Identifier') used = true; }); if (used) of = o; } }
    if (!of || at().includes('/web/src/drive.ts')) return; const out = [], templates = /TEMPLATES$/.test(n.id?.name ?? ''); if (templates) walk(of, (x) => { if (x.type === 'Property' && ['name', 'about'].includes(nameOf(x.key)) && x.value.type === 'Literal' && x.value.value.length > 1) out.push(x.value.value); }); else if (n.id?.name === 'THEMES') walk(of, (x) => { if (x.type === 'Property' && nameOf(x.key) === 'name' && x.value.type === 'Literal') out.push(x.value.value); }); else if (n.id?.name === 'TEST_NAMES') walk(of, (x) => { if (x.type === 'Property') out.push(x.value.value); }); else inside(structuredClone(of), out); for (const s of out) add(said, s, at());
  };
  const read = (file, see) => { const code = readFileSync(file, 'utf8'), { program, errors } = parseSync(file, code, { lang: file.endsWith('x') ? 'tsx' : 'ts' }); if (errors.length) throw new Error(`${file}: ${errors[0].message}`); walk(program, (n) => see(n, () => `${file}:${code.slice(0, n.start).split('\n').length}`, code)); };
  for (const file of globSync('apps/web/src/**/*.{ts,tsx}').sort()) read(file, (n, at, code) => {
    table(n, at); if (n.type === 'Literal' && typeof n.value === 'string' && /^\p{Lu}\p{Ll}/u.test(n.value) && !NAMES.test(n.value)) add(said, n.value, at());
    if (n.type !== 'CallExpression' || nameOf(n.callee) !== 't' || !n.arguments[0]) return;
    const out = []; if (!strings(n.arguments[0], out)) open.push(`${at()} ${code.slice(n.arguments[0].start, n.arguments[0].end).slice(0, 90)}`); for (const s of out) add(said, s, at());
  });
  for (const file of globSync('{apps/server/src,packages/*/src}/**/*.{ts,tsx}').sort()) if (!/server.src.(config|db|admin|scan|main)\.ts$/.test(file)) read(file, (n, at) => {
    if (file.startsWith('packages')) table(n, at);
    const name = n.type === 'NewExpression' || n.type === 'CallExpression' ? nameOf(n.callee) : '', out = [];
    if (/(Error|forbidden|notFound|gone|tooMany)$/.test(name) || ['min', 'max', 'regex', 'refine', 'email'].includes(name)) for (const a of n.arguments) strings(a, out);
    if (n.type === 'Property' && nameOf(n.key) === 'message') strings(n.value, out);
    if (n.type === 'Literal' && typeof n.value === 'string' || n.type === 'TemplateLiteral') { const mine = []; strings(n, mine); if (/^[\p{Lu}“{].* .*[.!?]$/su.test(mine[0]) && !mine[0].includes('\n') && !/templates|functions\.ts/.test(file)) out.push(mine[0]); }
    for (const s of out) if (/^[\p{Lu}“{].* /u.test(s)) add(refused, s, at());
  });
  for (const p of PARTS) add(refused, p, 'PARTS'); return { said, open, refused };
}
if (import.meta.main) { const { said, refused } = find(); console.log(JSON.stringify([...new Set([...said.keys(), ...refused.keys()])], null, 0)); }
