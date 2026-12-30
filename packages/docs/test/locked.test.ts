import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { exportDocx, importDocx } from '../src/docx/index.ts';
import { DEFAULT_META, plainText } from '../src/index.ts';
import { isLocked, lock, LockedError, unlock, WrongPassword } from '../src/locked.ts';

const read = (n: string) => new Uint8Array(readFileSync(new URL(`fixtures/${n}`, import.meta.url)));
const docx = () => exportDocx({ doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Only for Ama' }] }] }, meta: DEFAULT_META, comments: [] } as Parameters<typeof exportDocx>[0], { asset: async () => null, author: 'Ama' });

test('a file locked here opens again with its password, and with no other', async () => {
  const file = await docx(), locked = await lock(file, 'Sésame ₦1'); assert.equal(isLocked(file), false); assert.equal(isLocked(locked), true); assert.equal(Buffer.from(locked).includes('word/document.xml'), false);
  assert.deepEqual(await unlock(locked, 'Sésame ₦1'), file); await assert.rejects(unlock(locked, 'sésame ₦1'), WrongPassword); await assert.rejects(unlock(locked, ''), WrongPassword);
});
test('two locked files of the same document have nothing in common', async () => { const file = await docx(), [a, b] = [await lock(file, 'x'), await lock(file, 'x')]; assert.notDeepEqual(a.subarray(4096, 8192), b.subarray(4096, 8192)); });
test('every length comes back, from one byte to files whose table of places needs a table itself', async () => {
  for (const n of [0, 1, 4087, 4088, 4089, 65_536, 9_000_001]) { const b = Uint8Array.from({ length: n }, (_, i) => (i * 7919) >> 5), back = await unlock(await lock(b, 'p'), 'p'); assert.equal(back.length, n); assert.equal(Buffer.compare(back, b), 0); }
});
test('the older form of Office 2007, as LibreOffice writes it', async () => { const b = read('locked-2007.docx'); assert.equal(isLocked(b), true); await assert.rejects(unlock(b, 'nein'), WrongPassword); assert.equal(plainText((await importDocx(await unlock(b, 'geheim'), 'x.docx')).doc).trim(), 'Hidden words'); });
test('damaged and changed files say so, and never hang', async () => {
  const locked = await lock(await docx(), 'p'), changed = locked.slice(); changed[5000]! ^= 1; await assert.rejects(unlock(changed, 'p'), LockedError);
  for (const n of [8, 600, 2000, 5000]) assert.equal(isLocked(locked.subarray(0, n)), false); assert.equal(isLocked(read('libreoffice.docx')), false);
  // A chain of places that runs in a circle.
  const ring = locked.slice(), v = new DataView(ring.buffer), fat = (v.getUint32(76, true) + 1) * 512; v.setUint32(fat, 0, true); assert.equal(isLocked(ring), false);
});
const soffice = ['/usr/bin/soffice', '/usr/local/bin/soffice'].find(existsSync), python = '/usr/bin/python3', uno = soffice && existsSync(python) && (() => { try { execFileSync(python, ['-c', 'import uno'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test('LibreOffice opens a file that was locked here', { skip: !uno && 'LibreOffice for Python is not installed' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'baobab-locked-')); try {
    writeFileSync(join(dir, 'a.docx'), await lock(await docx(), 'Sésame ₦1'));
    writeFileSync(join(dir, 'a.py'), `import uno,time,subprocess,sys
from com.sun.star.beans import PropertyValue
p=subprocess.Popen([${JSON.stringify(soffice)},'-env:UserInstallation=file://${dir}/profile','--headless','--norestore','--accept=pipe,name=baobab${process.pid};urp;'])
c=uno.getComponentContext(); r=c.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver',c); x=None
for i in range(120):
    try: x=r.resolve('uno:pipe,name=baobab${process.pid};urp;StarOffice.ComponentContext'); break
    except Exception: time.sleep(.5)
try:
    d=x.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop',x)
    f=d.loadComponentFromURL('file://${dir}/a.docx','_blank',0,(PropertyValue(Name='Hidden',Value=True),PropertyValue(Name='Password',Value='S\\u00e9same \\u20a61')))
    open('${dir}/out.txt','w').write(f.Text.String); f.close(True)
finally: p.terminate(); p.wait()
`); execFileSync(python, [join(dir, 'a.py')], { stdio: 'ignore', timeout: 90_000 }); assert.equal(readFileSync(join(dir, 'out.txt'), 'utf8').trim(), 'Only for Ama');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
