import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { Deck, fillDeck, plain, readDeck, words, type Presentation, type ShapeItem } from '@baobab/slides';
import { importPptx } from '@baobab/slides/pptx';
import { SLIDE_TEMPLATES } from '@baobab/slides/templates';
import { start } from './helpers.ts';

const pitch = () => SLIDE_TEMPLATES.find((t) => t.id === 'pitch')!.make(), titles = (p: Presentation) => p.slides.map((s) => plain((s.items.find((i) => i.role === 'title') as ShapeItem).text));

test('a presentation: two people at once, search, versions, copy and export', async (t) => {
  const { person } = await start(t), ama = await person(), kofi = await person('Kofi'), file = await ama.file('Pitch', 'presentation');
  await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'editor' });
  const a = await ama.open(file); fillDeck(a.doc, pitch()); await a.saved(); const k = await kofi.open(file), ad = new Deck(a.doc), kd = new Deck(k.doc), n = pitch().slides.length;
  await t.waitFor(() => assert.equal(kd.read().slides.length, n));
  const [first, second] = ad.read().slides as [Presentation['slides'][0], Presentation['slides'][0]];
  ad.setText(first.id, first.items[0]!.id, () => words('Ama Foods')); kd.setNotes(second.id, 'Mention the harmattan'); const added = kd.addSlide('content', first.id);
  await a.saved(); await k.saved(); await t.waitFor(() => { assert.deepEqual(ad.read(), kd.read()); assert.equal(ad.read().slides[1]!.id, added); });
  const [found] = (await kofi.call('GET', '/api/files?q=harmattan')).json.files; assert.deepEqual([found?.id, found?.kind], [file, 'presentation']); assert.match(found.preview, /^Ama Foods/);
  const v = (await ama.call('POST', `/api/files/${file}/versions`, { name: 'First' })).json.id, kept = (await ama.call('GET', `/api/files/${file}/versions/${v}`)).json as Presentation; assert.deepEqual(kept, JSON.parse(JSON.stringify(readDeck(a.doc))));
  const copy = (await kofi.call('POST', `/api/files/${file}/copy`)).json; assert.deepEqual([copy.kind, copy.role], ['presentation', 'owner']);
  const x = await ama.call('GET', `/api/files/${file}/export?format=pptx`), back = (await importPptx(x.bytes)).presentation; assert.deepEqual(titles(back), titles(ad.read()));
  assert.equal((await ama.call('GET', `/api/files/${file}/export?format=xlsx`)).status, 400);
  const zip = unzipSync((await ama.call('GET', '/api/me/export')).bytes), json = Object.keys(zip).find((f) => /^Presentations\/.*\.json$/.test(f)); assert.ok(Object.keys(zip).some((f) => /^Presentations\/.*\.pptx$/.test(f))); assert.match(strFromU8(zip[json!]!), /harmattan/);
});

test('a presentation as PDF', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, async (t) => {
  const { person } = await start(t, { soffice: '/usr/bin/soffice' }), ama = await person(), file = await ama.file('Pitch', 'presentation'), a = await ama.open(file); fillDeck(a.doc, pitch()); await a.saved();
  const pdf = await ama.call('GET', `/api/files/${file}/export?format=pdf`); assert.equal(pdf.status, 200); assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
});
