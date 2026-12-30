/** What is in the ready-made files, in the language of the app. The files are made in English; each piece of text in them is looked up in a table of its own. */
/** Settings of the file, which are words of the program and not of people. */
const INNER = new Set(['type', 'kind', 'id', 'role', 'layout', 'font', 'color', 'fill', 'background', 'align', 'textAlign', 'h', 'nf', 'f', 's', 'rules', 'range', 'list', 'chart', 'pageNumbers', 'next', 'check', 'look', 'shape', 'theme', 'size', 'accept', 'what', 'bg', 'state', 'unit', 'paper', 'tag', 'section', 'made', 'after', 'takes']);
export function eachWord<T>(x: T, change: (s: string) => string, key = ''): T {
  if (INNER.has(key) || (key === 'labels' && Array.isArray(x)) || (key === 'v' && /^(top|middle|bottom)$/.test(String(x)))) return x; if (typeof x === 'string') return (/\p{L}{2}/u.test(x) ? change(x) : x) as T;
  if (Array.isArray(x)) return x.map((y) => eachWord(y, change)) as T;
  return x && typeof x === 'object' ? (Object.fromEntries(Object.entries(x).map(([k, v]) => [k, eachWord(v, change, k)])) as T) : x;
}
