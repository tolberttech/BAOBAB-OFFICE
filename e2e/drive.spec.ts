import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

async function register(page: Page, name = 'Ama Mensah') {
  const email = `${name.split(' ')[0]!.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@example.org`; await page.goto('/'); await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill('a long password 1'); await page.getByRole('button', { name: 'Create account' }).click(); await expect(page.getByRole('button', { name: 'Blank document' })).toBeVisible(); return email;
}
const my = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'My files' }).click(), item = (page: Page, name: RegExp) => page.locator('.files').getByRole('link', { name }), more = (page: Page, title: string) => page.getByRole('button', { name: `More for ${title}` }).click();
async function folder(page: Page, name: string) { await page.getByRole('button', { name: 'New folder' }).click(); await page.getByLabel('Name', { exact: true }).fill(name); await page.keyboard.press('Enter'); await expect(item(page, new RegExp(name))).toBeVisible(); }
const text = (name: string, body: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(body) }), sent = (page: Page) => expect(page.locator('.notice')).toHaveCount(0, { timeout: 20_000 });
async function upload(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) { await page.getByRole('button', { name: 'Upload', exact: true }).click(); const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: 'Files' }).click()]); await chooser.setFiles(files); for (const f of files) await expect(item(page, new RegExp(f.name.replace('.', '\\.')))).toBeVisible(); }
async function lease(pages = 3) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let n = 1; n <= pages; n++) { const p = d.addPage([595, 842]); p.drawText(`Lease, page ${n}`, { x: 60, y: 760, size: 22, font: f }); p.drawText('The tenant pays the rent on time.', { x: 60, y: 700, size: 12, font: f }); if (n === pages) { const form = d.getForm(); form.createTextField('Full name').addToPage(p, { x: 60, y: 600, width: 220, height: 24 }); form.createCheckBox('I agree').addToPage(p, { x: 60, y: 560, width: 16, height: 16 }); } } return { name: 'Lease.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }; }

test('folders: made, filled, renamed, moved with undo, put in the trash and brought back', async ({ page }) => {
  await register(page); await my(page); await folder(page, 'School'); await folder(page, 'Farm'); await upload(page, [text('one.txt', '1'), text('two.txt', '2'), text('three.txt', '3')]);
  // Several at once, with Shift.
  await page.getByRole('button', { name: 'Name', exact: true }).click(); await expect(page.locator('.files li')).toHaveCount(5); await page.getByLabel('Choose one.txt').click(); await page.getByLabel('Choose two.txt').click({ modifiers: ['Shift'] }); await expect(page.getByText('3 chosen')).toBeVisible();
  await page.getByRole('button', { name: 'Move', exact: true }).click(); await page.getByRole('dialog').getByText('School').click(); await page.getByRole('button', { name: 'Move here' }).click(); await expect(item(page, /one\.txt/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click(); await expect(item(page, /one\.txt/)).toBeVisible();
  // By dragging, into a folder and out of it again.
  await item(page, /two\.txt/).dragTo(item(page, /Farm/)); await expect(item(page, /two\.txt/)).toHaveCount(0); await item(page, /Farm/).click(); await expect(page.getByRole('heading', { name: 'Farm' })).toBeVisible(); await expect(item(page, /two\.txt/)).toBeVisible();
  await page.getByRole('button', { name: 'New document' }).click(); await page.getByRole('textbox', { name: 'Document text' }).click(); await page.keyboard.type('Seeds'); await expect(page.locator('.saved')).toHaveText('Saved'); await page.goBack(); await expect(item(page, /Untitled/)).toContainText('Seeds');
  await item(page, /two\.txt/).dragTo(page.getByRole('navigation', { name: 'Where you are' }).getByRole('link', { name: 'My files' })); await expect(item(page, /two\.txt/)).toHaveCount(0);
  // The keyboard alone is enough.
  await item(page, /Untitled/).focus(); await page.keyboard.press('F2'); await page.getByLabel('Name', { exact: true }).fill('Seed list'); await page.keyboard.press('Enter'); await expect(item(page, /Seed list/)).toBeVisible();
  await my(page); await item(page, /Farm/).focus(); await page.keyboard.press('Delete'); await expect(item(page, /Farm/)).toHaveCount(0); await page.getByRole('link', { name: 'Trash' }).click(); await expect(page.locator('.files li')).toHaveCount(1); await more(page, 'Farm'); await page.getByRole('menuitem', { name: 'Restore' }).click(); await expect(page.getByText('The trash is empty.')).toBeVisible();
  await my(page); await item(page, /Farm/).click(); await expect(item(page, /Seed list/)).toBeVisible();
});

test('a file chosen without a connection arrives later, and a kept file opens without one', async ({ page, context }) => {
  await register(page); await my(page); await folder(page, 'Reports'); await upload(page, [text('kept.txt', 'Read me on the bus.')]); await sent(page); await more(page, 'kept.txt'); await page.getByRole('menuitem', { name: 'Keep on this device' }).click(); await expect(page.getByText('Kept on this device. It')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => !!navigator.serviceWorker.controller); await item(page, /Reports/).click(); await expect(page.getByText('This folder is empty.')).toBeVisible();
  await context.setOffline(true); await upload(page, [{ name: 'photo.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(9_000_000, 5) }]); await expect(item(page, /photo\.bin/)).toContainText('Not sent yet');
  // Closing the browser in between loses nothing.
  await page.reload(); await expect(item(page, /photo\.bin/)).toContainText('Not sent yet'); await my(page); await item(page, /kept\.txt/).click(); await expect(page.getByText('Read me on the bus.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to the files' }).click(); await context.setOffline(false); await item(page, /Reports/).click(); await expect(item(page, /photo\.bin/)).not.toContainText('Not sent yet', { timeout: 30_000 });
  const id = (await item(page, /photo\.bin/).getAttribute('href'))!.split('/').pop(); const got = await (await page.request.get(`/api/files/${id}/content`)).body(); expect(got.length).toBe(9_000_000); expect(got.every((b) => b === 5)).toBe(true);
});

test('a folder of mixed files is opened with a link and a password by someone without an account', async ({ page, browser }) => {
  await register(page); await my(page); await folder(page, 'Press kit'); await item(page, /Press kit/).click(); await expect(page.getByText('This folder is empty.')).toBeVisible(); await upload(page, [await lease(1), text('facts.txt', 'Founded in 2026.')]);
  for (const name of ['Business letter', 'Monthly budget', 'Business pitch']) { const id = page.url(); await page.getByRole('link', { name: 'Recent' }).click(); await page.getByRole('button', { name, exact: true }).click(); await expect(page.locator('.saved')).toHaveText('Saved'); const path = new URL(page.url()).pathname.split('/').pop(); expect((await page.request.patch(`/api/files/${path}`, { data: { folder: id.split('/').pop() } })).ok()).toBe(true); await page.goto(id); }
  await expect(page.locator('.files li')).toHaveCount(5); await page.getByRole('button', { name: 'Share this folder' }).click(); await page.getByRole('button', { name: 'Make a link' }).click(); const link = await page.getByLabel('The link').inputValue(); await page.getByRole('button', { name: 'Set a password' }).click(); await page.getByLabel('Password for the link').fill('mango tree'); await page.getByRole('button', { name: 'Set password' }).click(); await expect(page.getByText('Asks for a password')).toBeVisible();
  const guest = await (await browser.newContext()).newPage(), errors: string[] = []; guest.on('pageerror', (e) => errors.push(e.message)); await guest.goto(link); await guest.getByLabel('Password').fill('wrong one'); await guest.getByRole('button', { name: 'Open' }).click(); await expect(guest.getByText(/not right/)).toBeVisible(); await guest.getByLabel('Password').fill('mango tree'); await guest.getByRole('button', { name: 'Open' }).click();
  await expect(guest.locator('.files li')).toHaveCount(5); await expect(guest.getByText('Shared by Ama Mensah')).toBeVisible(); const back = () => guest.getByRole('button', { name: 'Back to the files' }).click();
  await guest.getByRole('link', { name: /facts/ }).click(); await expect(guest.getByText('Founded in 2026.')).toBeVisible(); await back();
  await guest.getByRole('link', { name: /Lease/ }).click(); await expect(guest.locator('.textLayer').getByText('Lease, page 1')).toBeVisible(); await expect(guest.getByRole('button', { name: 'Sign' })).toHaveCount(0); await back();
  await guest.getByRole('link', { name: /letter/i }).click(); await expect(guest.locator('.version-text')).toContainText('Dear'); await back(); await guest.getByRole('link', { name: /budget/ }).click(); await expect(guest.getByRole('grid')).toBeVisible(); await back();
  await guest.getByRole('link', { name: /pitch|Business name/i }).click(); await guest.getByRole('button', { name: 'Start the show' }).click(); await expect(guest.getByRole('dialog', { name: 'Presentation' })).toBeVisible(); await guest.keyboard.press('Escape');
  const [file] = await Promise.all([guest.waitForEvent('download'), (async () => { await guest.getByRole('button', { name: 'Download' }).click(); await guest.getByRole('menuitem', { name: /PowerPoint/ }).click(); })()]); expect((await readFile(await file.path())).subarray(0, 2).toString()).toBe('PK'); expect(errors).toEqual([]);
  // Nothing of this stays on the visitor's device, and the link ends when its owner says so.
  expect(await guest.evaluate(async () => (await indexedDB.databases()).length)).toBe(0); await page.getByRole('button', { name: 'Turn the link off' }).click(); await expect(page.getByRole('button', { name: 'Make a link' })).toBeVisible(); await guest.goto(link); await expect(guest.getByRole('heading', { name: 'This link does not work' })).toBeVisible();
});

test('a PDF is signed, filled in and put in a new order without a connection', async ({ page, context }) => {
  await register(page); await my(page); await upload(page, [await lease()]); await sent(page); await more(page, 'Lease.pdf'); await page.getByRole('menuitem', { name: 'Keep on this device' }).click(); await expect(page.getByText('Kept on this device. It')).toBeVisible(); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true); await item(page, /Lease/).click(); await expect(page.locator('.textLayer').first().getByText('Lease, page 1')).toBeVisible();
  await page.getByRole('button', { name: 'Write' }).click(); await page.locator('.pdf-page').first().click({ position: { x: 100, y: 300 } }); await page.keyboard.type('Agreed'); await page.keyboard.press('Escape'); await expect(page.locator('.marks text')).toHaveText('Agreed');
  await page.getByRole('button', { name: 'Sign', exact: true }).click(); const pad = (await page.locator('.sign-pad svg').first().boundingBox())!; await page.mouse.move(pad.x + 60, pad.y + 90); await page.mouse.down(); for (let i = 0; i < 20; i++) await page.mouse.move(pad.x + 60 + i * 12, pad.y + 90 + Math.sin(i) * 40); await page.mouse.up(); await page.getByRole('button', { name: 'Put on the page' }).click();
  const signature = page.locator('.marks image'); await expect(signature).toHaveCount(1); const before = (await signature.boundingBox())!; await page.keyboard.press('Shift+ArrowDown'); await expect.poll(async () => (await signature.boundingBox())!.y).toBeGreaterThan(before.y + 5);
  await page.keyboard.press('Control+z'); await expect.poll(async () => Math.round((await signature.boundingBox())!.y)).toBe(Math.round(before.y)); await page.getByRole('option', { name: 'Page 3' }).click(); await page.getByLabel('Full name').fill('Ama Mensah'); await page.getByLabel('I agree').check();
  await page.getByRole('option', { name: 'Page 2' }).click(); await page.getByRole('button', { name: 'Delete pages' }).click(); await expect(page.getByRole('option')).toHaveCount(2);
  await page.getByRole('button', { name: 'Back to the files' }).click(); await page.getByRole('button', { name: 'Stay' }).click(); await page.keyboard.press('Control+s'); await expect(page.locator('.saved')).toContainText('Offline. Saved on this device');
  await page.reload(); await expect(page.getByRole('option')).toHaveCount(2); await expect(page.locator('.textLayer').first().getByText('Agreed')).toBeVisible(); await context.setOffline(false); await expect(page.locator('.saved')).toHaveText('Saved', { timeout: 30_000 });
  const id = page.url().split('/').pop(), d = await PDFDocument.load(await (await page.request.get(`/api/files/${id}/content`)).body()); expect(d.getPageCount()).toBe(2); expect(d.getForm().getTextField('Full name').getText()).toBe('Ama Mensah'); expect(d.getForm().getCheckBox('I agree').isChecked()).toBe(true);
  // The one that was uploaded first can be brought back.
  await page.getByRole('button', { name: 'Versions' }).click(); await page.getByRole('button', { name: 'Go back to this version' }).click(); await expect(page.getByRole('option')).toHaveCount(3);
});

test('PDFs and pictures are joined into one, and an uploaded Office file opens to be edited', async ({ page }) => {
  await register(page); await my(page); const picture = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } }); await upload(page, [await lease(2), { name: 'receipt.png', mimeType: 'image/png', buffer: picture }, { name: 'prices.csv', mimeType: 'text/csv', buffer: Buffer.from('Item,Price\nRice,1200\n') }]); await sent(page);
  await page.getByLabel('Choose Lease.pdf').check(); await page.getByLabel('Choose receipt.png').check(); await page.getByRole('button', { name: 'Join as one PDF' }).click(); await item(page, /\+ 1\.pdf/).click(); await expect(page.getByRole('option')).toHaveCount(3); await page.getByRole('button', { name: 'Back to the files' }).click();
  await more(page, 'prices.csv'); await page.getByRole('menuitem', { name: 'Open to edit' }).click(); await expect(page.locator('#cell-1-0')).toHaveText('Rice');
});

test('an uploaded file is found by the words in it, and the line around them is shown', async ({ page }) => {
  await register(page); await my(page); await upload(page, [{ ...(await lease()), name: 'contract.pdf' }, text('notes.txt', `${'Many other things first. '.repeat(20)}The well by the baobab tree gives <b>clean</b> water.`)]); await sent(page);
  // The words are read a moment after the upload, so the question is asked again until they are. Without a question the list shows the newest files, so only the line counts.
  await page.keyboard.press('Control+k'); const ask = (q: string, name: RegExp) => expect(async () => { await page.getByRole('combobox').fill(''); await page.getByRole('combobox').fill(q); await expect(page.getByRole('option', { name }).locator('mark')).toBeVisible({ timeout: 1500 }); }).toPass();
  await ask('clean wat', /notes\.txt/); const found = page.getByRole('option', { name: /notes\.txt/ });
  await expect(found.locator('mark')).toHaveText('wat'); await expect(found).toContainText('<b>clean</b> water.'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/found.png` });
  await ask('tenant', /contract\.pdf/); await page.keyboard.press('Enter'); await expect(page).toHaveURL(/\/f\//);
});
