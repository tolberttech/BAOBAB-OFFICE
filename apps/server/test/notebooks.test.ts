import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainText } from '@baobab/docs';
import { importDocx } from '@baobab/docs/docx';
import { LiveNotebook, type Notebook } from '@baobab/notes';
import { start } from './helpers.ts';

test('a notebook is written by two people, found by its words, copied, kept in versions, and goes to Word whole or by the page', async (t) => {
  const s = await start(t), ama = await s.person('Ama'), kofi = await s.person('Kofi'), file = await ama.file('School', 'notebook'); await ama.call('POST', `/api/files/${file}/people`, { email: kofi.email, role: 'editor' }); const a = await ama.open(file), n = new LiveNotebook(a.doc); a.doc.getMap('meta').set('title', 'School'); const say = (x: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: x }] }] });
  const maths = n.addSection('Maths'), one = n.addPage({ section: maths, title: 'Triangles', doc: say('The hypotenuse is the longest side.') }); await a.saved(); const b = await kofi.open(file), m = new LiveNotebook(b.doc); const two = m.addPage({ section: maths, title: 'Circles', level: 1, doc: say('Pi is about 3.14.') }); await b.saved();
  assert.deepEqual((await kofi.call('GET', '/api/files?q=hypotenuse')).json.files.map((f: { id: string; kind: string }) => [f.id, f.kind]), [[file, 'notebook']]);
  const named = await ama.call('POST', `/api/files/${file}/versions`, { name: 'First' }); assert.equal(named.status, 200, named.bytes.toString()); const [v] = (await ama.call('GET', `/api/files/${file}/versions`)).json, kept = (await ama.call('GET', `/api/files/${file}/versions/${v.id}`)).json as Notebook; assert.deepEqual(kept.pages.map((p) => [p.id, p.title, p.level, plainText(p.doc)]), [[one, 'Triangles', 0, 'The hypotenuse is the longest side.'], [two, 'Circles', 1, 'Pi is about 3.14.']]);
  const word = async (more = '') => { const r = await ama.call('GET', `/api/files/${file}/export?format=docx${more}`); assert.equal(r.status, 200, r.bytes.toString().slice(0, 200)); return plainText((await importDocx(r.bytes, 'x.docx')).doc); }; assert.match(await word(), /Maths[\s\S]*Triangles[\s\S]*Circles[\s\S]*3\.14/); const only = await word(`&page=${two}`); assert.match(only, /3\.14/); assert.doesNotMatch(only, /hypotenuse/); assert.equal((await ama.call('GET', `/api/files/${file}/export?format=docx&page=nothing`)).status, 404); assert.equal((await ama.call('GET', `/api/files/${file}/export?format=xlsx`)).status, 400);
  const copy = (await ama.call('POST', `/api/files/${file}/copy`)).json.id, c = await ama.open(copy); assert.equal(new LiveNotebook(c.doc).read().pages.length, 2); await c.close();
  const { token } = (await ama.call('PUT', `/api/files/${file}/link`, {})).json.link, seen = await (await fetch(`${s.base}/api/open/${token}/files/${file}`)).text(); assert.match(seen, /hypotenuse/); await a.close(); await b.close();
});
