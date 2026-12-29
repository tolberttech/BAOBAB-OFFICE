/** Labels and envelopes: the same few lines for each person of a list, placed to the millimetre. */
import { valueOf, type Person } from './merge.ts';

/** Everything in millimetres. */
export interface LabelSheet { page: [number, number]; cols: number; rows: number; w: number; h: number; gapX: number; gapY: number; left: number; top: number }
const A4: [number, number] = [210, 297], LETTER: [number, number] = [215.9, 279.4];
/** Labels stand in the middle of their sheet. */
const made = (page: [number, number], cols: number, rows: number, w: number, h: number, gapX = 0): LabelSheet => ({ page, cols, rows, w, h, gapX, gapY: 0, left: Math.max(0, (page[0] - cols * w - (cols - 1) * gapX) / 2), top: Math.max(0, (page[1] - rows * h) / 2) });
/** The usual sheets, with the number that stands on the box of most makers. */
export const LABELS: Record<string, LabelSheet> = {
  'L7160': made(A4, 3, 7, 63.5, 38.1, 2.5), 'L7159': made(A4, 3, 8, 63.5, 33.9, 2.5), '3474': made(A4, 3, 8, 70, 37), 'L7163': made(A4, 2, 7, 99.1, 38.1, 2.5), 'L7162': made(A4, 2, 8, 99.1, 33.9, 2.5), 'L7173': made(A4, 2, 5, 99.1, 57, 2.5), 'L7165': made(A4, 2, 4, 99.1, 67.7, 2.5), 'L7651': made(A4, 5, 13, 38.1, 21.2, 2.5),
  '5160': made(LETTER, 3, 10, 66.675, 25.4, 3.175), '5163': made(LETTER, 2, 5, 101.6, 50.8, 4.7625), '5164': made(LETTER, 2, 3, 101.6, 84.667, 4.7625),
};
export const ENVELOPES: Record<string, [number, number]> = { DL: [220, 110], C6: [162, 114], C5: [229, 162], C4: [324, 229], '10': [241.3, 104.8] };
/** What is wrong with sizes somebody typed, or null. */
export function wrongSheet(s: LabelSheet): 'number' | 'wide' | 'high' | null {
  const all = [...s.page, s.w, s.h, s.gapX, s.gapY, s.left, s.top]; if (!all.every((n) => Number.isFinite(n) && n >= 0 && n <= 1000) || s.w < 5 || s.h < 5 || ![s.cols, s.rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 50)) return 'number';
  if (s.left + s.cols * s.w + (s.cols - 1) * s.gapX > s.page[0] + 0.1) return 'wide'; return s.top + s.rows * s.h + (s.rows - 1) * s.gapY > s.page[1] + 0.1 ? 'high' : null;
}

/** Puts one person into the lines. {Name} stands for a column. A line whose columns are all empty goes away, and so do commas that then stand alone. */
export function linesFor(words: string, person: Person): string[] {
  return words.split(/\r?\n/).flatMap((line) => {
    let had = false, some = false; const s = line.replace(/\{([^{}]{1,100})\}/g, (_all, name: string) => { had = true; const v = (valueOf(person, name) ?? '').trim(); if (v) some = true; return v; });
    if (!had) return [line.trimEnd()]; if (!some) return [];
    return s.split(/\r?\n/).map((x) => x.replace(/\s+/g, ' ').replace(/\s*,(?:\s*,)+/g, ',').replace(/^[\s,]+|[\s,]+$/g, '')).filter(Boolean);
  });
}
/** Fills sheets, from the label with the number `from` on, for a sheet that was used before. */
export function onSheets<T>(all: T[], per: number, from = 1): (T | null)[][] {
  const cells: (T | null)[] = [...Array.from({ length: Math.min(Math.max(from, 1), per) - 1 }, () => null), ...all], out: (T | null)[][] = []; for (let i = 0; i < cells.length; i += per) out.push(cells.slice(i, i + per)); return out;
}

const KINDS: [string, RegExp][] = [
  ['title', /^(title|salutation|titre|civilit[eé])$/], ['first', /^(first|given|fore) ?names?$|^pr[eé]noms?$/], ['last', /^(last|sur|family) ?names?$|^nom( de famille)?$/], ['name', /^(full |complete )?names?$|^nom complet$|^(contact|person|recipient|destinataire)$/],
  ['company', /company|organi[sz]ation|business|school|entreprise|soci[eé]t[eé]|[eé]cole/], ['post', /^(post(al)? ?code|zip( code)?|code postal|cp)$/], ['city', /^(city|town|village|ville|city ?\/ ?town)$/], ['region', /region|state|province|district|county|r[eé]gion/], ['country', /country|pays/], ['street', /address|street|road|p\.? ?o\.? ?box|bo[iî]te postale|adresse|^rue|^bp$|quarter|quartier|area/],
];
/** A first proposal for an address, from the names of the columns. */
export function addressFrom(columns: string[]): string {
  const of = new Map<string, string[]>(); for (const c of columns) { const n = c.trim().toLowerCase().replace(/[\s_-]+/g, ' '), k = /e ?mail|courriel/.test(n) ? undefined : KINDS.find(([, r]) => r.test(n))?.[0]; if (k) of.set(k, [...(of.get(k) ?? []), c]); }
  const f = (...kinds: string[]) => kinds.flatMap((k) => of.get(k) ?? []).map((c) => `{${c}}`), name = of.has('first') ? f('title', 'first', 'last', ...(of.has('last') ? [] : ['name'])) : of.has('name') ? f('title', 'name') : f('title', 'last');
  const lines = [name.join(' '), ...f('company'), ...f('street'), f('post', 'city').join(' '), ...f('region'), ...f('country')].filter(Boolean); return (lines.length ? lines : columns.slice(0, 4).map((c) => `{${c}}`)).join('\n');
}
