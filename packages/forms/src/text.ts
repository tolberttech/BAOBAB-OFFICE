/** Questions from plain text, as people have them in a message or an old test: a question on one line, its choices below. */
import { MAX_CHOICES, MAX_QUESTIONS, newId, newQuestion, type Question } from './model.ts';

const MARK = /^\s*(?:[-–—•*○◯☐□▢]|\(?[a-zA-Z][).]|\[([ xX✓]?)\]|\(([ xX✓]?)\))\s+(.*)$/, NUMBER = /^\s*(?:(?:Q|Question)\s*)?\d{1,3}\s*[).:]\s+/i;
export function fromText(text: string): Question[] {
  const out: Question[] = []; let q: Question | null = null, blank = true;
  for (const raw of text.replaceAll('\r', '').split('\n')) {
    const line = raw.trim(); if (!line) { blank = true; continue; } const m = MARK.exec(line);
    if (m && q && q.type !== 'section') { if (q.type !== 'choice') { q = Object.assign(q, { ...newQuestion('choice', q.title), id: q.id, choices: [] }); } let words = m[3]!.trim(), right = /[xX✓]/.test(m[1] ?? m[2] ?? ''); const end = /^(.*?)\s*(?:\*|✓|✔|\((?:correct|right)\))$/i.exec(words); if (end?.[1]) { words = end[1]; right = true; } if (q.choices!.length < MAX_CHOICES) q.choices!.push({ id: newId(), text: words.slice(0, 1000), ...(right ? { right: true } : {}) }); blank = false; continue; }
    const head = /^#{1,6}\s+(.*)$/.exec(line), numbered = NUMBER.test(line), title = (head?.[1] ?? line.replace(NUMBER, '').replace(MARK, '$3')).trim();
    // A second line right below belongs to the question, unless it asks something itself.
    if (!head && !numbered && !blank && q && !q.choices?.length && !/\?\s*\*?$/.test(title)) { q.about = [q.about, title].filter(Boolean).join('\n').slice(0, 5000); continue; }
    if (out.length >= MAX_QUESTIONS) break; const must = /\s\*$/.test(title); q = { ...newQuestion(head ? 'section' : 'text', title.replace(/\s\*$/, '').slice(0, 2000)), ...(must && !head ? { required: true } : {}) }; if (/^_{3,}$/.test(title)) { q = null; continue; } out.push(q); blank = false;
  }
  for (const x of out) if (x.choices && x.choices.filter((c) => c.right).length > 1) x.many = true; return out;
}
