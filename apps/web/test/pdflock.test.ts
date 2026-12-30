import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { lockAgain, lockPdf, looksLocked, unlockPdf, WrongPdfPassword } from '../src/pdf/lock.ts';

// Made by pikepdf (qpdf): two passwords, “boss” of the owner and “guest” of the readers.
const file = (n: string) => new Uint8Array(readFileSync(new URL(`fixtures/locked-${n}.pdf`, import.meta.url)));
/** Reads with another program than the one that writes. */
async function look(bytes: Uint8Array, password?: string) { const d = await getDocument({ data: bytes.slice(), password, verbosity: 0 }).promise; try { const p = await d.getPage(1), text = (await p.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(''), info = (await d.getMetadata()).info as { Title?: string; EncryptFilterName?: string }; return { pages: d.numPages, text, title: info.Title, locked: !!info.EncryptFilterName, name: (await p.getAnnotations()).find((a) => a.fieldName === 'name')?.fieldValue }; } finally { await d.loadingTask.destroy(); } }
const about = { pages: 2, text: 'One secret', title: 'Ọ̀yọ́ plan', name: 'Ama' };

test('locked files of all ages open, and get the very same lock back', async () => {
  for (const [name, may] of [['rc4', false], ['aes', true], ['newest', false]] as const) {
    const b = file(name); assert.equal(looksLocked(b), true, name); await assert.rejects(unlockPdf(b, 'no'), WrongPdfPassword); const guest = (await unlockPdf(b, 'guest'))!, boss = (await unlockPdf(b, 'boss'))!; assert.deepEqual([guest.may, boss.may, boss.owner], [may, true, true], name);
    assert.deepEqual(await look(boss.bytes), { ...about, locked: false }, name); const d = await PDFDocument.load(boss.bytes); d.setTitle('Changed'); d.addPage(); const again = await lockAgain(await d.save(), boss.lock);
    await assert.rejects(look(again), /password/i); for (const p of ['boss', 'guest']) assert.deepEqual(await look(again, p), { ...about, pages: 3, title: 'Changed', locked: true }, `${name} ${p}`); assert.equal((await unlockPdf(again, 'guest'))!.may, may);
  }
});
test('a file that only its owner may change opens for reading without a password', async () => { const b = file('owner-only'), u = (await unlockPdf(b, ''))!; assert.deepEqual([u.may, u.owner], [false, false]); assert.equal((await look(b)).text, 'One secret'); assert.equal((await unlockPdf(b, 'boss'))!.may, true); });
test('a new lock: only the password opens it, and nothing of the text can be seen', async () => {
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica); d.setTitle('Wages of Ama'); d.addPage([300, 200]).drawText('One secret', { x: 20, y: 100, font }); d.addPage(); const open = await d.save({ useObjectStreams: false }); assert.equal(looksLocked(open), false);
  const locked = await lockPdf(open, 'Sésame ₦1'), raw = Buffer.from(locked).toString('latin1'); assert.equal(looksLocked(locked), true); assert.ok(!raw.includes(Buffer.from('Wages', 'utf16le').swap16().toString('hex').toUpperCase())); await assert.rejects(look(locked), /password/i); await assert.rejects(look(locked, 'sésame ₦1'), /password/i);
  const got = await look(locked, 'Sésame ₦1'); assert.deepEqual([got.pages, got.text, got.title], [2, 'One secret', 'Wages of Ama']); await assert.rejects(lockPdf(locked, 'x'), /already has a password/); assert.equal((await unlockPdf(locked, 'Sésame ₦1'))!.owner, true); assert.equal(await unlockPdf(open, 'x'), null);
});
