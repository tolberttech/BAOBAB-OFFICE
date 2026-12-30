import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { PART } from '../src/drive.ts';
import { start, type Person } from './helpers.ts';

const folder = async (p: Person, name: string, parent: string | null = null) => { const id = randomUUID(), r = await p.call('PUT', `/api/folders/${id}`, { name, parent }); assert.equal(r.status, 200, r.bytes.toString()); return id; };
const inside = async (p: Person, at: string) => (await p.call('GET', `/api/files?view=mine&folder=${at}`)).json;
async function upload(p: Person, name: string, bytes: Buffer, at: string | null = null, file = randomUUID()) {
  assert.equal((await p.call('PUT', `/api/files/${file}`, { title: name, kind: 'file', folder: at })).status, 200);
  const id = randomUUID(), r = await p.call('PUT', `/api/files/${file}/uploads/${id}`, { name, size: bytes.length }); assert.equal(r.status, 200, r.bytes.toString());
  for (let n = 0; n * PART < bytes.length; n++) assert.equal((await p.call('PUT', `/api/files/${file}/uploads/${id}/parts/${n}`, bytes.subarray(n * PART, (n + 1) * PART))).status, 200);
  const done = await p.call('POST', `/api/files/${file}/uploads/${id}/done`); assert.equal(done.status, 200, done.bytes.toString()); return { file, id, info: done.json };
}

test('folders: made, renamed, nested, moved, and never inside themselves', async (t) => {
  const s = await start(t), ama = await s.person(), a = await folder(ama, 'School'), b = await folder(ama, 'Class 1', a), c = await folder(ama, 'Term 1', b), file = randomUUID();
  await ama.call('PUT', `/api/files/${file}`, { title: 'Marks', kind: 'spreadsheet', folder: c });
  const top = await inside(ama, 'top'); assert.deepEqual(top.folders.map((f: any) => f.name), ['School']); assert.equal(top.files.length, 0);
  const deep = await inside(ama, c); assert.deepEqual(deep.path.map((p: any) => p.name), ['School', 'Class 1', 'Term 1']); assert.deepEqual(deep.files.map((f: any) => [f.title, f.folder]), [['Marks', c]]);
  assert.equal((await ama.call('PATCH', `/api/folders/${a}`, { parent: c })).json.error, 'inside_itself'); assert.equal((await ama.call('PATCH', `/api/folders/${a}`, { parent: a })).json.error, 'inside_itself');
  await ama.call('PATCH', `/api/folders/${c}`, { parent: null, name: 'First term' }); assert.deepEqual((await inside(ama, 'top')).folders.map((f: any) => f.name), ['First term', 'School']);
  await ama.call('PATCH', `/api/files/${file}`, { folder: a }); assert.equal((await inside(ama, a)).files.length, 1); await ama.call('PATCH', `/api/files/${file}`, { folder: null }); assert.equal((await inside(ama, 'top')).files.length, 1);
  const kofi = await s.person('Kofi'); for (const r of [await kofi.call('GET', `/api/files?view=mine&folder=${a}`), await kofi.call('PATCH', `/api/folders/${a}`, { name: 'x' }), await kofi.call('PUT', `/api/folders/${randomUUID()}`, { name: 'x', parent: a }), await kofi.call('GET', `/api/zip?folders=${a}`)]) assert.equal(r.status, 404);
  // A file made offline in a folder that is closed by now still arrives, at the top.
  const lost = randomUUID(); assert.equal((await kofi.call('PUT', `/api/files/${lost}`, { title: 'Mine', folder: a })).json.role, 'owner'); assert.equal((await inside(ama, a)).files.length, 0);
});

test('a list of only one kind of files', async (t) => {
  const s = await start(t), ama = await s.person(); for (const [kind, title] of [['document', 'Letter'], ['spreadsheet', 'Costs'], ['file', 'photo.jpg']]) assert.equal((await ama.call('PUT', `/api/files/${randomUUID()}`, { title, kind })).status, 200);
  const names = async (only: string, more = '') => (await ama.call('GET', `/api/files?view=recent&only=${only}${more}`)).json.files.map((f: any) => f.title); assert.deepEqual([await names('document'), await names('spreadsheet'), await names('plan'), await names('other'), await names('pdf'), await names('document', '&q=letter')], [['Letter'], ['Costs'], [], ['photo.jpg'], [], ['Letter']]);
  assert.equal((await ama.call('GET', '/api/files?view=recent&only=evil')).status, 400);
});

test('a shared folder opens everything in it, also what is added later, and closes again', async (t) => {
  const s = await start(t), ama = await s.person(), kofi = await s.person('Kofi'), a = await folder(ama, 'Project'), b = await folder(ama, 'Budget', a), file = randomUUID(), can = async (role: string) => { const r = await kofi.call('GET', `/api/files/${file}`); return r.status === 200 ? r.json.role === role : role === 'none'; };
  await ama.call('PUT', `/api/files/${file}`, { title: 'Costs', folder: b }); assert.ok(await can('none'));
  await ama.call('POST', `/api/folders/${a}/people`, { email: kofi.email, role: 'viewer' }); assert.ok(await can('viewer'));
  const shared = (await kofi.call('GET', '/api/files?view=shared')).json; assert.deepEqual(shared.folders.map((f: any) => [f.name, f.role]), [['Project', 'viewer']]); assert.equal(shared.files.length, 0);
  assert.equal((await kofi.call('GET', '/api/files?view=recent')).json.files.length, 1); assert.equal((await kofi.call('GET', '/api/files?q=costs')).json.files.length, 1);
  assert.equal((await kofi.call('PATCH', `/api/folders/${b}`, { name: 'x' })).status, 403); assert.equal((await kofi.call('PUT', `/api/folders/${randomUUID()}`, { name: 'x', parent: b })).status, 403);
  // The stronger of two rights counts.
  await ama.call('POST', `/api/folders/${b}/people`, { email: kofi.email, role: 'editor' }); assert.ok(await can('editor')); assert.deepEqual((await ama.call('GET', `/api/files/${file}/people`)).json.map((p: any) => [p.name, p.role, p.via]), [['Ama', 'owner', null], ['Kofi', 'viewer', 'Project'], ['Kofi', 'editor', 'Budget']]);
  // What an editor makes there belongs to the owner of the folder, and fills the owner's storage.
  const made = randomUUID(); assert.equal((await kofi.call('PUT', `/api/files/${made}`, { title: 'By Kofi', folder: b })).json.role, 'editor'); assert.equal((await ama.call('GET', `/api/files/${made}`)).json.role, 'owner');
  // Kofi gives a file of their own to the project.
  const own = await kofi.file('Gift'); assert.equal((await kofi.call('PATCH', `/api/files/${own}`, { folder: b })).json.role, 'editor'); assert.equal((await ama.call('GET', `/api/files/${own}`)).json.role, 'owner'); assert.equal((await kofi.call('PATCH', `/api/files/${own}`, { folder: null })).status, 403);
  assert.equal((await kofi.call('PATCH', `/api/folders/${b}`, { trashed: true })).status, 403);
  // Leaving one folder leaves the other right; leaving both closes the file.
  await kofi.call('DELETE', `/api/folders/${b}/people/${kofi.id}`); assert.ok(await can('viewer')); await ama.call('DELETE', `/api/folders/${a}/people/${kofi.id}`); assert.ok(await can('none')); assert.equal((await kofi.call('GET', '/api/files?view=recent')).json.files.length, 0);
});

test('the trash: a folder goes with everything in it and comes back the same', async (t) => {
  const s = await start(t), ama = await s.person(), a = await folder(ama, 'Old'), b = await folder(ama, 'Inner', a), one = randomUUID(), two = randomUUID(), view = async (v: string) => (await ama.call('GET', `/api/files?view=${v}${v === 'mine' ? '&folder=top' : ''}`)).json;
  await ama.call('PUT', `/api/files/${one}`, { title: 'One', folder: b }); await ama.call('PUT', `/api/files/${two}`, { title: 'Two', folder: b }); await ama.call('PATCH', `/api/files/${two}`, { trashed: true });
  await ama.call('PATCH', `/api/folders/${a}`, { trashed: true }); let bin = await view('trash'); assert.deepEqual(bin.folders.map((f: any) => f.name), ['Old']); assert.deepEqual(bin.files.map((f: any) => f.title), ['Two']); assert.equal((await view('mine')).folders.length, 0); assert.equal((await view('recent')).files.length, 0);
  await ama.call('PATCH', `/api/folders/${a}`, { trashed: false }); assert.deepEqual((await inside(ama, b)).files.map((f: any) => f.title), ['One']);
  await ama.call('PATCH', `/api/folders/${a}`, { trashed: true });
  // A file whose folder is in the trash comes back at the top.
  await ama.call('PATCH', `/api/files/${two}`, { trashed: false }); assert.deepEqual((await view('mine')).files.map((f: any) => f.title), ['Two']);
  assert.equal((await ama.call('DELETE', `/api/folders/${b}`)).status, 200); await ama.call('DELETE', '/api/trash'); bin = await view('trash'); assert.equal(bin.folders.length + bin.files.length, 0); assert.equal((await ama.call('GET', `/api/files/${one}`)).status, 404); assert.equal((await ama.call('GET', `/api/files/${two}`)).status, 200);
});

test('any file: sent in parts, continued after a break, read in pieces, replaced and brought back', async (t) => {
  const s = await start(t), ama = await s.person(), bytes = randomBytes(PART + 1000), file = randomUUID(), id = randomUUID(), at = `/api/files/${file}/uploads/${id}`;
  await ama.call('PUT', `/api/files/${file}`, { title: 'Film.mp4', kind: 'file' }); assert.deepEqual((await ama.call('PUT', at, { name: 'Film.mp4', size: bytes.length })).json, { part: PART, have: [], complete: false });
  assert.equal((await ama.call('PUT', `${at}/parts/1`, bytes.subarray(PART))).status, 200); assert.equal((await ama.call('POST', `${at}/done`)).json.error, 'not_complete'); assert.equal((await ama.call('PUT', `${at}/parts/0`, bytes.subarray(0, 50))).json.error, 'wrong_size'); assert.equal((await ama.call('GET', `/api/files/${file}/content`)).status, 404);
  assert.deepEqual((await ama.call('PUT', at, { name: 'Film.mp4', size: bytes.length })).json.have, [1]); await ama.call('PUT', `${at}/parts/0`, bytes.subarray(0, PART)); assert.equal((await ama.call('POST', `${at}/done`)).json.size, bytes.length);
  const whole = await ama.call('GET', `/api/files/${file}/content`); assert.deepEqual(whole.bytes, bytes); assert.equal(whole.headers.get('content-type'), 'application/octet-stream'); assert.match(whole.headers.get('content-disposition')!, /^attachment/);
  const piece = await ama.call('GET', `/api/files/${file}/content?show`, undefined, { range: `bytes=${PART - 5}-${PART + 4}` }); assert.equal(piece.status, 206); assert.deepEqual(piece.bytes, bytes.subarray(PART - 5, PART + 5)); assert.equal(piece.headers.get('content-type'), 'video/mp4'); assert.equal(piece.headers.get('content-range'), `bytes ${PART - 5}-${PART + 4}/${bytes.length}`);
  assert.deepEqual((await ama.call('GET', `/api/files/${file}/content`, undefined, { range: 'bytes=-10' })).bytes, bytes.subarray(-10)); assert.equal((await ama.call('GET', `/api/files/${file}/content`, undefined, { range: `bytes=${bytes.length}-` })).status, 416);
  await upload(ama, 'Film 2.mp4', Buffer.from('new'), null, file); assert.equal((await ama.call('GET', `/api/files/${file}/content`)).bytes.toString(), 'new'); const all = (await ama.call('GET', `/api/files/${file}/uploads`)).json; assert.deepEqual(all.map((u: any) => u.now), [true, false]);
  await ama.call('POST', `/api/files/${file}/uploads/${id}/use`); assert.equal((await ama.call('GET', `/api/files/${file}/content`)).bytes.length, bytes.length); const copy = (await ama.call('POST', `/api/files/${file}/copy`)).json; assert.equal(copy.title, 'Copy of Film.mp4'); assert.deepEqual((await ama.call('GET', `/api/files/${copy.id}/content`)).bytes, bytes);
  await ama.call('PATCH', `/api/files/${file}`, { title: 'Wedding.mp4' }); assert.equal((await ama.call('GET', `/api/files/${file}`)).json.title, 'Wedding.mp4');
  // A page with a program in it is only ever a download.
  const page = await upload(ama, 'x.html', Buffer.from('<script>alert(1)</script>')), got = await ama.call('GET', `/api/files/${page.file}/content?show`); assert.equal(got.headers.get('content-type'), 'application/octet-stream'); assert.match(got.headers.get('content-security-policy')!, /sandbox/);
  const empty = await upload(ama, 'empty.txt', Buffer.alloc(0)); assert.equal((await ama.call('GET', `/api/files/${empty.file}/content`)).bytes.length, 0);
});

test('uploads are checked for viruses when a scanner is connected, and wait when it is away', async (t) => {
  // Speaks the language of ClamAV: pieces with their length in front, ended by a length of nothing.
  const { createServer } = await import('node:net'); let seen = 0; const clam = createServer((c) => { let all = Buffer.alloc(0); c.on('data', (d) => { all = Buffer.concat([all, d as Buffer]); let at = 10; const body: Buffer[] = []; for (;;) { if (all.length < at + 4) return; const n = all.readUInt32BE(at); at += 4; if (!n) break; if (all.length < at + n) return; body.push(all.subarray(at, at + n)); at += n; } const text = Buffer.concat(body); seen = text.length; c.end(text.includes('EICAR') ? 'stream: Eicar-Signature FOUND\0' : 'stream: OK\0'); }); }); await new Promise<void>((ok) => clam.listen(0, '127.0.0.1', ok));
  const s = await start(t, { scanner: `127.0.0.1:${(clam.address() as { port: number }).port}` }), ama = await s.person(); await upload(ama, 'big.bin', Buffer.alloc(PART + 77)); assert.equal(seen, PART + 77);
  const file = randomUUID(), at = `/api/files/${file}/uploads/${randomUUID()}`, bad = Buffer.from('EICAR test'); await ama.call('PUT', `/api/files/${file}`, { title: 'bad.txt', kind: 'file' }); await ama.call('PUT', at, { name: 'bad.txt', size: bad.length }); await ama.call('PUT', `${at}/parts/0`, bad); const r = await ama.call('POST', `${at}/done`); assert.equal(r.json.error, 'virus'); assert.match(r.json.message, /Eicar/); assert.equal((await ama.call('GET', `/api/files/${file}/content`)).status, 404);
  await new Promise((ok) => clam.close(ok)); const next = `/api/files/${file}/uploads/${randomUUID()}`; await ama.call('PUT', next, { name: 'ok.txt', size: 2 }); await ama.call('PUT', `${next}/parts/0`, Buffer.from('ok')); assert.equal((await ama.call('POST', `${next}/done`)).status, 503);
});

test('storage is counted before the bytes arrive, and nobody else can add to an upload', async (t) => {
  const s = await start(t, { storageLimit: 1_000_000 }), ama = await s.person(), kofi = await s.person('Kofi'), file = randomUUID(), at = `/api/files/${file}/uploads`; await ama.call('PUT', `/api/files/${file}`, { title: 'Big', kind: 'file' });
  const id = randomUUID(); assert.equal((await ama.call('PUT', `${at}/${id}`, { name: 'Big', size: 700_000 })).status, 200); assert.equal((await ama.call('PUT', `${at}/${randomUUID()}`, { name: 'Big', size: 700_000 })).json.error, 'storage_full');
  assert.equal((await kofi.call('PUT', `${at}/${id}/parts/0`, Buffer.alloc(700_000))).status, 404); const doc = await ama.file(); assert.equal((await ama.call('PUT', `/api/files/${doc}/uploads/${randomUUID()}`, { name: 'x', size: 1 })).json.error, 'wrong_kind');
});

test('links: open without an account, with a password and a last day, and only what they are for', async (t) => {
  const s = await start(t), ama = await s.person(), a = await folder(ama, 'Press'), b = await folder(ama, 'Photos', a), pic = await upload(ama, 'a.txt', Buffer.from('hello'), b), doc = randomUUID(), other = await ama.file('Secret');
  await ama.call('PUT', `/api/files/${doc}`, { title: 'Release', folder: a }); const edit = await ama.open(doc); edit.write('For everyone'); await edit.saved(); await edit.close();
  const get = async (path: string, body?: unknown) => { const r = await fetch(`${s.base}/api/open/${path}`, body ? { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}), bytes = Buffer.from(await r.arrayBuffer()); return { status: r.status, bytes, get json(): any { return JSON.parse(bytes.toString()); } }; };
  const { token } = (await ama.call('PUT', `/api/folders/${a}/link`, {})).json.link; assert.equal((await ama.call('PUT', `/api/folders/${a}/link`, {})).json.link.token, token, 'the same link is kept');
  assert.deepEqual((await get(token)).json, { owner: 'Ama', folder: a, file: null }); const list = (await get(`${token}/folders/${a}`)).json; assert.deepEqual([list.folders[0].name, list.files[0].title, list.path.length], ['Photos', 'Release', 1]);
  assert.match(JSON.stringify((await get(`${token}/files/${doc}`)).json.body), /For everyone/); assert.equal((await get(`${token}/files/${pic.file}/content`)).bytes.toString(), 'hello'); assert.equal((await get(`${token}/files/${doc}/export?format=office`)).bytes.subarray(0, 2).toString(), 'PK');
  for (const p of [`${token}/files/${other}`, `${token}/files/${other}/content`, `${token}/folders/${randomUUID()}`, 'wrong', `wrong/files/${doc}`]) assert.equal((await get(p)).status, 404, p);
  // With a password.
  await ama.call('PUT', `/api/folders/${a}/link`, { password: 'mango' }); assert.equal((await get(token)).json.error, 'needs_password'); assert.equal((await get(`${token}/files/${doc}`)).status, 403); assert.equal((await get(token, { password: 'wrong' })).status, 403);
  const { pass } = (await get(token, { password: 'mango' })).json; assert.equal((await get(`${token}/files/${doc}?pass=${pass}`)).status, 200); await ama.call('PUT', `/api/folders/${a}/link`, { password: 'other' }); assert.equal((await get(`${token}/files/${doc}?pass=${pass}`)).status, 403, 'a new password ends the old pass');
  await ama.call('PUT', `/api/folders/${a}/link`, { password: null, expires: new Date(Date.now() - 1000).toISOString() }); assert.equal((await get(token)).status, 404); await ama.call('PUT', `/api/folders/${a}/link`, { expires: null }); assert.equal((await get(token)).status, 200);
  await ama.call('PATCH', `/api/folders/${a}`, { trashed: true }); assert.equal((await get(token)).status, 404); await ama.call('PATCH', `/api/folders/${a}`, { trashed: false }); await ama.call('DELETE', `/api/folders/${a}/link`); assert.equal((await get(token)).status, 404);
  const kofi = await s.person('Kofi'); await ama.call('POST', `/api/folders/${a}/people`, { email: kofi.email, role: 'editor' }); assert.equal((await kofi.call('PUT', `/api/folders/${a}/link`, {})).status, 403); assert.equal((await kofi.call('PUT', `/api/files/${doc}/link`, {})).status, 403);
  assert.ok(!JSON.stringify(await s.db.query('SELECT * FROM links')).includes(token));
});

test('a zip of files and folders keeps the folders, and the export of an account holds everything', async (t) => {
  const s = await start(t), ama = await s.person(), a = await folder(ama, 'Work'), b = await folder(ama, '2027', a), doc = randomUUID(); await upload(ama, 'note.txt', Buffer.from('one'), b); await upload(ama, 'note.txt', Buffer.from('two'), b); await ama.call('PUT', `/api/files/${doc}`, { title: 'Plan: A/B', folder: a }); const top = await upload(ama, 'top.txt', Buffer.from('top'));
  const zip = await ama.call('GET', `/api/zip?folders=${a}&files=${top.file}`); assert.equal(zip.headers.get('content-type'), 'application/zip'); const files = unzipSync(zip.bytes); assert.deepEqual(Object.keys(files).sort(), ['Work/2027/note (2).txt', 'Work/2027/note.txt', 'Work/Plan A B.docx', 'top.txt']); assert.equal(strFromU8(files['top.txt']!), 'top');
  const all = Object.keys(unzipSync((await ama.call('GET', '/api/me/export')).bytes)); for (const f of ['Files/Work/2027/note.txt', 'Files/Work/Plan A B.docx', 'Files/Work/Plan A B.json', 'Files/top.txt', 'account.json']) assert.ok(all.includes(f), `${f} in ${all.join()}`);
});
