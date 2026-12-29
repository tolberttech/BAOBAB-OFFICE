/** Uploaded files are found by the words in them. */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { DEFAULT_META } from '@baobab/docs';
import { exportDocx } from '@baobab/docs/docx';
import { exportXlsx } from '@baobab/sheets/xlsx';
import { bookOf, csvWorkbook } from '@baobab/sheets';
import { emptyPresentation, newId } from '@baobab/slides';
import { exportPptx } from '@baobab/slides/pptx';
import { start, type Person } from './helpers.ts';

const none = { asset: async () => null };
async function upload(who: Person, name: string, data: Uint8Array, file: string = randomUUID()): Promise<string> {
  const at = `/api/files/${file}/uploads/${randomUUID()}`; await who.call('PUT', `/api/files/${file}`, { title: name, kind: 'file' }); await who.call('PUT', at, { name, size: data.length });
  if (data.length) await who.call('PUT', `${at}/parts/0`, data); assert.equal((await who.call('POST', `${at}/done`)).status, 200); return file;
}
const find = async (who: Person, q: string) => ((await who.call('GET', `/api/files?q=${encodeURIComponent(q)}`)).json.files as { title: string; hit?: string }[]);
/** Tests share one PostgreSQL database, so the server of another test may be the one that reads a file. */
const soon = async (check: () => Promise<void>) => { for (let i = 0; ; i++) try { return await check(); } catch (e) { if (i > 100) throw e; await new Promise((f) => setTimeout(f, 100)); } };
const pdf = async (...lines: string[]) => { const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica); for (const l of lines) d.addPage().drawText(l, { x: 50, y: 700, font, size: 14 }); return d.save(); };

test('PDF, Word, Excel, PowerPoint and text files are found by what they say, only by people who may open them', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), slides = emptyPresentation(), long = 'filler '.repeat(60);
  slides.slides[0]!.items = [{ id: newId(), kind: 'shape', shape: 'rect', x: 0, y: 0, w: 400, h: 100, v: 'middle', text: [{ runs: [{ text: 'Irrigation canal' }] }] }];
  await upload(ama, 'scan.pdf', await pdf('First page', 'The borehole near Tamale')); await upload(ama, 'letter.docx', await exportDocx({ doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: `${long}The headmistress, Madam Quaye` }] }] }, meta: DEFAULT_META, comments: [] }, none));
  await upload(ama, 'prices.xlsx', exportXlsx(bookOf(csvWorkbook('Groundnuts,4\nSorghum,7', 'prices')))); await upload(ama, 'talk.pptx', await exportPptx(slides, none)); await upload(ama, 'old.txt', Buffer.from('caf\u00e9 in Lom\u00e9', 'latin1'));
  await s.words.done();
  for (const [q, name] of [['borehole', 'scan.pdf'], ['headmistress qua', 'letter.docx'], ['sorghum', 'prices.xlsx'], ['irrigation', 'talk.pptx'], ['Lomé', 'old.txt'], ['scan', 'scan.pdf']] as const) await soon(async () => assert.deepEqual((await find(ama, q)).map((f) => f.title), [name], q));
  assert.match((await find(ama, 'headmistress'))[0]!.hit!, /filler The headmistress, Madam Quaye/); assert.deepEqual(await find(kofi, 'borehole'), []);
});
test('a new version, an earlier one and a copy are found by their own words', async (t) => {
  const s = await start(t), ama = await s.person(), file = await upload(ama, 'a.txt', Buffer.from('Millet')); await s.words.done(); const [first] = (await ama.call('GET', `/api/files/${file}/uploads`)).json as { id: string }[];
  await upload(ama, 'a.txt', Buffer.from('Cassava'), file); await s.words.done(); await soon(async () => assert.deepEqual([(await find(ama, 'millet')).length, (await find(ama, 'cassava')).length], [0, 1]));
  await ama.call('POST', `/api/files/${file}/uploads/${first!.id}/use`); await ama.call('POST', `/api/files/${file}/copy`); await s.words.done(); await soon(async () => assert.deepEqual([(await find(ama, 'millet')).length, (await find(ama, 'cassava')).length], [2, 0]));
});
test('what cannot be read is tried once, stays as it is, and holds up nothing', async (t) => {
  const s = await start(t), ama = await s.person(), junk = randomBytes(5000), file = await upload(ama, 'junk.pdf', junk); await upload(ama, 'fake.docx', junk); await upload(ama, 'empty.txt', Buffer.alloc(0)); await upload(ama, 'zero.txt', Buffer.from('before\0after \ud800')); await upload(ama, 'photo.jpg', junk); await s.words.done();
  await soon(async () => assert.deepEqual((await find(ama, 'beforeafter')).map((f) => f.title), ['zero.txt'])); assert.deepEqual((await ama.call('GET', `/api/files/${file}/content`)).bytes, junk); assert.equal((await s.db.query('SELECT count(*)::int AS n FROM files WHERE read_content IS DISTINCT FROM content_id AND owner_id = $1', [ama.id]))[0]!.n, 0);
});
