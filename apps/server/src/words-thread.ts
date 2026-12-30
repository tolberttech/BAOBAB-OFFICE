/** Finds the words in an uploaded file. It comes from strangers, so this runs in a thread with little time and memory, and what it cannot read has no words. */
import { extname } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';

const { name, data, until } = workerData as { name: string; data: Uint8Array; /** Only the last pages of a PDF, back to the one that has this. */ until?: string }, MOST = 200_000;
/** Stops as soon as there is enough. */
class Words { text = ''; get full() { return this.text.length >= MOST; } add(s: string) { if (s && !this.full) this.text += `${s}\n`; } }

async function read(): Promise<string> {
  const w = new Words(), end = extname(name).slice(1).toLowerCase();
  if (['txt', 'md', 'csv', 'tsv', 'log', 'srt', 'vtt'].includes(end)) {
    const some = data.subarray(0, MOST * 4);
    try { w.add(new TextDecoder('utf-8', { fatal: true }).decode(some, { stream: true })); } catch { w.add(new TextDecoder(some[0] === 0xff && some[1] === 0xfe ? 'utf-16le' : 'windows-1252').decode(some)); }
  } else if (end === 'docx') {
    const { importDocx } = await import('@baobab/docs/docx'), { plainText } = await import('@baobab/docs'); w.add(plainText((await importDocx(data, name)).doc));
  } else if (end === 'xlsx' || end === 'xlsm') {
    const { importXlsx } = await import('@baobab/sheets/xlsx');
    for (const s of (await importXlsx(data, name)).workbook.sheets) { w.add(s.name); for (const c of Object.values(s.cells)) { if (typeof c.v === 'string') w.add(c.v); if (w.full) break; } }
  } else if (['pptx', 'pptm', 'ppsx', 'potx'].includes(end)) {
    const { importPptx } = await import('@baobab/slides/pptx'), { itemWords } = await import('@baobab/slides');
    for (const s of (await importPptx(data, name)).presentation.slides) { for (const i of s.items) w.add(itemWords(i)); w.add(s.notes); }
  } else if (end === 'pdf') {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), pdf = await getDocument({ data, verbosity: 0, disableFontFace: true, useSystemFonts: false }).promise, on = async (n: number) => { const page = await pdf.getPage(n), text = (await page.getTextContent()).items.map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : '') : '')).join(''); page.cleanup(); return text; };
    if (until) { let text = ''; for (let n = pdf.numPages; n > 0 && !text.includes(until); n--) text = `${await on(n)}\n${text}`; return text; }
    for (let n = 1; n <= Math.min(pdf.numPages, 1000) && !w.full; n++) w.add(await on(n));
  }
  return w.text.slice(0, MOST);
}
let text = '';
try { text = await read(); } catch { /* damaged, locked with a password, or not what its name says */ }
parentPort!.postMessage(text);
