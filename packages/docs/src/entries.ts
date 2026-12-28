/** Form fields: places in the text that someone else fills in. */
import { walk, type Node } from './index.ts';

export const ENTRY_KINDS = ['text', 'check', 'choice', 'date'] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
/** `value` is the answer: words, `yes` for a ticked box, or a date as 2026-01-31. Empty when nothing was filled in. */
export interface Entry { kind: EntryKind; label: string; value: string; options: string[] }

export const isDay = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
/** Fields come from other people's browsers and from files, so every part is checked. */
export function cleanEntry(raw: Record<string, unknown> | undefined): Entry {
  const kind = ENTRY_KINDS.find((k) => k === raw?.kind) ?? 'text', value = typeof raw?.value === 'string' ? raw.value.slice(0, 5000) : '';
  const options = kind === 'choice' && Array.isArray(raw?.options) ? [...new Set(raw.options.filter((o) => typeof o === 'string').map((o: string) => o.replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean))].slice(0, 200) : [];
  return { kind, label: typeof raw?.label === 'string' ? raw.label.replace(/\s+/g, ' ').trim().slice(0, 200) : '', value: kind === 'check' ? (value ? 'yes' : '') : kind === 'date' ? (isDay(value) ? value : '') : value, options };
}
/** What an empty field says: its name, unless the words around it say that already. */
export const hintOf = (e: Entry, around: string) => (around.toLowerCase().includes(e.label.toLowerCase()) ? '' : e.label);
/** The answer in words. */
export const entryText = (e: Entry): string => (e.kind === 'check' ? (e.value ? '☒' : '☐') : e.kind === 'date' && e.value ? new Date(e.value).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' }) : e.value);
export const entriesOf = (doc: Node): Entry[] => [...walk(doc)].filter((n) => n.type === 'entry').map((n) => cleanEntry(n.attrs));
