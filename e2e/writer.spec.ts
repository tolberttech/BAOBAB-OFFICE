import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { partsOf, plainText, walk } from '../packages/docs/src/index.ts';
import { wordDiagram } from '../packages/slides/src/pptx/index.ts';
import { importDocx } from '../packages/docs/src/docx/index.ts';

const PASSWORD = 'a long password 1';
const newEmail = (name: string) => `${name.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@example.org`;

async function register(page: Page, name = 'Ama Mensah', email = newEmail('ama')) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
  return email;
}
async function person(browser: Browser, name: string) { const context = await browser.newContext(), page = await context.newPage(); return { context, page, email: await register(page, name, newEmail(name.split(' ')[0]!)) }; }
const text = (page: Page) => page.getByRole('textbox', { name: 'Document text' });
const saved = (page: Page) => expect(page.locator('.saved')).toHaveText('Saved');
async function blank(page: Page) { await page.getByRole('button', { name: 'Blank document' }).click(); await expect(text(page)).toBeVisible(); await text(page).click(); }
const title = async (page: Page, name: string) => { await page.getByLabel('Name of the file').fill(name); await page.keyboard.press('Enter'); };

// A mistake in the page's own code fails the test, whatever the test was looking at.
test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });

test('write, format, reopen: nothing is lost', async ({ page }) => {
  await register(page);
  await blank(page);
  await title(page, 'Harvest report');
  await text(page).click();
  await page.getByLabel('Style').selectOption('Heading 1');
  await page.keyboard.type('Results');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Rice grew ');
  await page.keyboard.press('Control+b'); await page.keyboard.type('twelve percent'); await page.keyboard.press('Control+b');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bulleted list' }).click();
  await page.keyboard.type('Lofa'); await page.keyboard.press('Enter'); await page.keyboard.type('Bong');
  await page.getByRole('button', { name: 'Page setup' }).click();
  await page.getByLabel('Header', { exact: true }).fill('Ministry');
  await saved(page);
  const before = await text(page).innerHTML();
  await page.reload();
  await expect(page.getByLabel('Name of the file')).toHaveValue('Harvest report');
  await expect(text(page).locator('h1')).toHaveText('Results');
  await expect(text(page).locator('strong')).toHaveText('twelve percent');
  await expect(text(page).locator('li')).toHaveCount(2);
  await expect(page.locator('.page-head')).toHaveText('Ministry');
  expect(await text(page).innerHTML()).toBe(before);
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: /Harvest report/ })).toContainText('Rice grew');
});

test('offline: open the app, write, make a new document, and send it all on return', async ({ page, context, browser }) => {
  const email = await register(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await blank(page);
  await title(page, 'Started online'); await text(page).click();
  await page.keyboard.type('Before the power cut.');
  await saved(page);
  await context.setOffline(true);
  await expect(page.locator('.saved')).toHaveText('Offline');
  await page.keyboard.type(' Written with no internet.');
  await expect(page.locator('.saved')).toHaveText('Offline. Saved on this device');
  await page.reload();
  await expect(text(page)).toContainText('Written with no internet.');
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByText('You are offline.')).toBeVisible();
  await blank(page);
  await title(page, 'Born offline'); await text(page).click();
  await page.keyboard.type('New work');
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: /Born offline/ })).toContainText('Not sent yet');
  await context.setOffline(false);
  await expect(page.getByText('Not sent yet')).toHaveCount(0, { timeout: 30_000 });

  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await other.getByLabel('Email').fill(email); await other.getByLabel('Password').fill(PASSWORD);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await other.getByRole('link', { name: /Started online/ }).click();
  await expect(text(other)).toContainText('Before the power cut. Written with no internet.');
  await other.getByRole('button', { name: 'Home' }).click();
  await other.getByRole('link', { name: /Born offline/ }).click();
  await expect(text(other)).toContainText('New work');
});

test('two people share a document, write together and discuss it', async ({ browser }) => {
  const ama = await person(browser, 'Ama Mensah'), kofi = await person(browser, 'Kofi Boateng');
  await blank(ama.page);
  await title(ama.page, 'Joint plan'); await text(ama.page).click();
  await ama.page.keyboard.type('Budget is 5000.');
  await ama.page.getByRole('button', { name: 'Share' }).click();
  await ama.page.getByLabel('Email of a Baobab user').fill('nobody@example.org');
  await ama.page.getByRole('dialog').getByRole('button', { name: 'Share', exact: true }).click();
  await expect(ama.page.getByRole('alert')).toContainText('Nobody has a Baobab account');
  await ama.page.getByLabel('Email of a Baobab user').fill(kofi.email);
  await ama.page.getByRole('dialog').getByRole('button', { name: 'Share', exact: true }).click();
  await expect(ama.page.getByRole('dialog')).toContainText('Kofi Boateng');
  await ama.page.getByRole('button', { name: 'Done' }).click();

  await kofi.page.goto('/shared');
  await kofi.page.getByRole('link', { name: /Joint plan/ }).click();
  await text(kofi.page).click(); await kofi.page.keyboard.press('Control+End');
  await kofi.page.keyboard.type(' Agreed.');
  await expect(text(ama.page)).toContainText('Budget is 5000. Agreed.');
  await expect(ama.page.locator('.people')).toContainText('KB');

  await text(kofi.page).click(); await kofi.page.keyboard.press('Control+a');
  await kofi.page.getByRole('button', { name: 'Comment', exact: true }).click();
  await kofi.page.getByLabel('Your comment').fill('Per month or per year?');
  await kofi.page.locator('.draft').getByRole('button', { name: 'Comment' }).click();
  await ama.page.getByRole('button', { name: /^Comments/ }).click();
  await expect(ama.page.locator('.comment')).toContainText('Per month or per year?');
  await ama.page.getByLabel('Reply').fill('Per year'); await ama.page.keyboard.press('Enter');
  await expect(kofi.page.locator('.comment')).toContainText('Per year');

  await ama.page.getByRole('button', { name: 'Share' }).click();
  await ama.page.getByLabel('What Kofi Boateng can do').selectOption('viewer');
  await expect(kofi.page.getByText('You can read this file.')).toBeVisible();
  await expect(kofi.page.getByRole('toolbar')).toHaveCount(0);
  await ama.page.getByRole('button', { name: 'Stop sharing with Kofi Boateng' }).click();
  await expect(kofi.page.getByText('This file is not available')).toBeVisible();
});

test('open a Word file, change it, and download Word and PDF', async ({ page }) => {
  await register(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open an Office file' }).click();
  await (await chooser).setFiles('packages/docs/test/fixtures/word-template.docx');
  await expect(text(page).locator('h1')).toHaveText('Farm report 2026');
  await expect(text(page).locator('td').first()).toContainText('R1C1');
  await expect(text(page).locator('.picture img')).toHaveJSProperty('naturalWidth', 120);
  const later = page.getByRole('button', { name: 'Continue' });
  if (await later.isVisible()) await later.click();
  await text(page).locator('h1').click(); await page.keyboard.press('End'); await page.keyboard.type(' revised');
  await saved(page);
  const get = async (item: string) => { const wait = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: item }).click(); const d = await wait; return { name: d.suggestedFilename(), bytes: await readFile(await d.path()) }; };
  const word = await get('Word document'), back = await importDocx(word.bytes);
  expect(word.name).toBe('word-template.docx');
  expect(plainText(back.doc)).toContain('Farm report 2026 revised');
  expect(back.meta.header).toBe('Ministry of Agriculture');
  expect([...walk(back.doc)].filter((n) => n.type === 'image')).toHaveLength(1);
  expect((await get('The file it was imported from')).bytes.equals(await readFile('packages/docs/test/fixtures/word-template.docx'))).toBe(true);
  if ((await (await page.request.get('/api/info')).json()).pdf) expect((await get('PDF')).bytes.subarray(0, 5).toString()).toBe('%PDF-');
});

test('a refused share stays on screen when the list of people arrives late', async ({ page }) => {
  await register(page);
  await blank(page); await page.keyboard.type('Plan'); await saved(page);
  let release = () => {}; const held = new Promise<void>((r) => { release = r; }); let first = true;
  await page.route('**/people', async (route) => { if (route.request().method() === 'GET' && first) { first = false; await held; } await route.continue(); });
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByLabel('Email of a Baobab user').fill('nobody@example.org');
  await page.getByRole('dialog').getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Nobody has a Baobab account');
  release();
  await expect(page.getByRole('dialog')).toContainText('Ama Mensah');
  await expect(page.getByRole('alert')).toContainText('Nobody has a Baobab account');
});

test('go back to an earlier version', async ({ page }) => {
  await register(page);
  await blank(page);
  await page.keyboard.type('Good text.'); await saved(page);
  await page.getByRole('button', { name: 'Versions' }).click();
  await page.getByLabel('Name this version').fill('Approved'); await page.getByRole('button', { name: 'Save version' }).click();
  await expect(page.getByRole('button', { name: /Approved/ })).toBeVisible();
  await text(page).click(); await page.keyboard.press('Control+a'); await page.keyboard.type('Ruined.'); await saved(page);
  await page.getByRole('button', { name: /Approved/ }).click();
  await expect(page.locator('.version-text')).toHaveText('Good text.');
  await page.getByRole('button', { name: 'Go back to this version' }).click();
  await expect(text(page)).toHaveText('Good text.');
  await expect(page.getByRole('button', { name: /Before going back/ })).toBeVisible();
  await saved(page); await page.reload();
  await expect(text(page)).toHaveText('Good text.');
});

test('find and replace, tables, footnotes and undo', async ({ page }) => {
  await register(page);
  await blank(page);
  await page.keyboard.type('Cat cat catalogue');
  await page.keyboard.press('Control+f');
  await page.getByLabel('Find', { exact: true }).fill('cat');
  await expect(page.locator('.found-count')).toHaveText('1 of 3');
  await page.getByLabel('Replace with').fill('cat dog');
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(text(page)).toHaveText('cat dog cat catalogue');
  await page.getByLabel('Match capitals').click();
  await page.getByLabel('Replace with').fill('x');
  await page.getByRole('button', { name: 'Replace all' }).click();
  await expect(text(page)).toHaveText('x dog x xalogue');
  await expect(page.getByLabel('Find', { exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(text(page)).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(text(page)).toHaveText('cat dog cat catalogue');
  await page.keyboard.press('Control+End');
  await page.getByRole('button', { name: 'Insert' }).click(); await page.getByRole('menuitem', { name: 'Footnote' }).click();
  await page.getByLabel('Footnote 1').fill('Source: census');
  await text(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Insert' }).click(); await page.getByRole('menuitem', { name: 'Table', exact: true }).click();
  await expect(text(page).locator('tr')).toHaveCount(3);
  await page.keyboard.type('Crop'); await page.keyboard.press('Tab'); await page.keyboard.type('Tons');
  await expect(text(page).locator('th').nth(1)).toHaveText('Tons');
  await page.getByRole('toolbar').getByRole('button', { name: 'Table', exact: true }).click(); await page.getByRole('menuitem', { name: 'Row below' }).click();
  await expect(text(page).locator('tr')).toHaveCount(4);
});

test('pictures are kept, uploaded and shown to others after reload', async ({ page }) => {
  await register(page);
  await blank(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Picture' }).click();
  await (await chooser).setFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 3000; c.height = 1500; const g = c.getContext('2d')!; const noise = g.createImageData(3000, 1500); for (let i = 0; i < noise.data.length; i++) noise.data[i] = i % 4 === 3 ? 255 : Math.random() * 256; g.putImageData(noise, 0, 0); return c.toDataURL('image/png').split(',')[1]!; }), 'base64') });
  await expect(text(page).locator('.picture img')).toHaveJSProperty('naturalWidth', 1800);
  await saved(page);
  const asset = await text(page).locator('.picture img').evaluate(async () => { const all = (await indexedDB.databases()).map((d) => d.name!).find((n) => /^baobab-[0-9a-f-]{36}$/.test(n))!; return new Promise<string>((done) => { const r = indexedDB.open(all); r.onsuccess = () => { const q = r.result.transaction('blobs').objectStore('blobs').getAllKeys(); q.onsuccess = () => done(String(q.result[0])); }; }); });
  await expect.poll(async () => (await page.request.get(`/api/files/${page.url().split('/d/')[1]}/assets/${asset}`)).status()).toBe(200);
});

test('signing out removes everything from the device', async ({ page }) => {
  await register(page);
  await blank(page);
  await page.keyboard.type('Private'); await saved(page);
  await page.getByRole('button', { name: 'Home' }).click();
  await page.getByRole('button', { name: 'Account' }).click();
  // The app starts again from nothing once the device is clean.
  await Promise.all([page.waitForEvent('load'), page.getByRole('menuitem', { name: 'Sign out' }).click()]);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).filter((d) => d.name!.startsWith('baobab-')).length)).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('baobab-user'))).toBeNull();
});

test('the heading of a table stands again on every page the table goes on to, and only there', async ({ page }) => {
  await register(page); await blank(page); const rows = Array.from({ length: 90 }, (_, n) => `<tr><td>Farmer ${n + 1}</td><td>${n * 3} bags</td></tr>`).join(''), again = text(page).locator('.page-heading'), gaps = text(page).locator('.page-gap');
  await text(page).evaluate((e, html) => { const d = new DataTransfer(); d.setData('text/html', html); e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, `<table><tr><th>Name</th><th>Harvest</th></tr>${rows}</table><p>After the table</p>`);
  await expect(text(page)).toContainText('Farmer 90'); await expect(again).not.toHaveCount(0); await expect.poll(async () => (await again.count()) === (await gaps.count())).toBe(true); const many = await again.count(); expect(many).toBeGreaterThan(1); await expect(again.first()).toHaveText('NameHarvest');
  // Every page is as high as its paper, and the heading stands at its top, with the next row right under it.
  const high = () => page.locator('.paper').evaluate((p) => { const b = [...p.querySelectorAll('.gap-band')].map((x) => x.getBoundingClientRect()), top = p.getBoundingClientRect().top; return b.map((x, i) => Math.round(x.top - (i ? b[i - 1]!.bottom : top))); }); await expect.poll(async () => (await high()).map((h) => (Math.abs(h - 1123) < 5 ? 'right' : h))).toEqual(Array(many).fill('right'));
  expect(await again.evaluateAll((l) => l.map((e) => { const g = e.previousElementSibling!.getBoundingClientRect(), b = e.getBoundingClientRect(), n = e.nextElementSibling!.getBoundingClientRect(); return Math.abs(b.top - g.bottom) < 2 && Math.abs(n.top - b.bottom) < 2; }))).toEqual(Array(many).fill(true));
  if (process.env.SHOTS) { await again.first().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/heading.png` }); }
  // It follows the real one, is not in the text, and is gone with one long sheet.
  await text(page).locator('th').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' of farmer'); await expect(again.first()).toHaveText('Name of farmerHarvest'); await expect(page.locator('.status')).toContainText('367 words'); await saved(page);
  await page.getByRole('combobox', { name: 'View' }).selectOption({ label: 'One long sheet' }); await expect(again).toHaveCount(0);
});

test('the command window finds the tools of the open app and uses them where the person was', async ({ page }) => {
  await register(page); await blank(page); await page.keyboard.type('Kente'); await page.keyboard.press('Shift+Home'); await expect.poll(() => page.evaluate(() => String(getSelection()))).toBe('Kente');
  const use = async (q: string, name: RegExp) => { await page.keyboard.press('Control+k'); await page.locator('.palette input').fill(q); await expect(page.locator('.palette [aria-selected=true]')).toHaveText(name); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tool-${q}.png` }); await page.keyboard.press('Enter'); await expect(page.locator('.palette')).toHaveCount(0); };
  await use('bold', /^Bold/); await expect(text(page).locator('strong')).toHaveText('Kente'); await page.keyboard.type('Cloth'); await expect(text(page).locator('strong')).toHaveText('Cloth');
  // One inside a menu, and one beside the page.
  await use('page break', /^Page break/); await expect(text(page).locator('.page-break, [data-type=page-break], hr')).not.toHaveCount(0);
  await use('comments', /^Comments/); await expect(page.getByRole('complementary')).toBeVisible();
  // By the name it has elsewhere, and in several words.
  await page.keyboard.press('Control+k'); for (const [q, name] of [['hyperlink', /^Link/], ['spell check', /^Check the text/], ['insert photo', /^Picture/], ['wordart', null]] as const) { await page.locator('.palette input').fill(q); if (name) await expect(page.locator('.palette [aria-selected=true]')).toHaveText(name); else await expect(page.locator('.palette .tool-art')).toHaveCount(0); } await page.keyboard.press('Escape');
  // On the Home page there is no such tool.
  await page.getByRole('button', { name: 'Home' }).click(); await page.keyboard.press('Control+k'); await page.locator('.palette input').fill('bold'); await expect(page.getByRole('option', { name: /^Bold/ })).toHaveCount(0);
});

test('the keyboard command window finds words inside documents', async ({ page }) => {
  await register(page);
  await page.getByRole('button', { name: 'Project proposal' }).click();
  await expect(text(page)).toContainText('Budget'); await saved(page);
  await page.getByRole('button', { name: 'Home' }).click();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('timetable');
  const found = page.getByRole('option').filter({ has: page.locator('mark') }); await expect(found).toContainText('Project proposal'); await expect(found.locator('mark')).toHaveText(/timetable/i);
  await found.click();
  await expect(text(page)).toContainText('timetable');
});

test('a phone-sized screen has no sideways scrolling and every control can be reached', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true })).newPage();
  await register(page);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'New document' }).click();
  await text(page).click(); await page.keyboard.type('Typed on a small phone');
  await saved(page);
  expect(await fits()).toBe(true);
  await page.getByRole('button', { name: 'Page setup' }).click();
  await expect(page.getByLabel('Paper')).toBeVisible();
});

test('changes are tracked between two people, reviewed, and go to Word and back', async ({ page, browser }) => {
  await register(page); await blank(page); await title(page, 'Lease'); await text(page).click(); await page.keyboard.type('The rent is 100 shillings each month.');
  await page.getByRole('button', { name: 'Changes', exact: true }).click(); await page.getByLabel('Track changes').check(); await saved(page);
  const kofi = await person(browser, 'Kofi Boateng'); await page.getByRole('button', { name: 'Share' }).click(); await page.getByLabel('Email of a Baobab user').fill(kofi.email); await page.getByRole('dialog').getByRole('button', { name: 'Share', exact: true }).click(); await expect(page.locator('.people-list')).toContainText('Kofi'); await page.getByRole('button', { name: 'Done' }).click();
  await kofi.page.goto(page.url()); await text(kofi.page).getByText('The rent').dblclick({ position: { x: 5, y: 5 } }); await kofi.page.keyboard.type('Our');
  await expect(text(page).locator('del', { hasText: 'The' })).toBeVisible(); await expect(text(page).locator('ins', { hasText: 'Our' })).toBeVisible();
  await text(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' Always.'); for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
  const panel = page.locator('.changes'); await expect(panel.locator('li')).toHaveCount(3); await expect(panel.locator('li').last()).toContainText('Alwa');
  await panel.getByLabel('Show').selectOption('final'); await expect(text(page).locator('del').first()).toBeHidden(); await panel.getByLabel('Show').selectOption('all');
  await saved(page); const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Word document/ }).click(); })()]), word = await readFile((await file.path())!), read = await importDocx(new Uint8Array(word));
  expect(read.meta.tracking).toBe(true); expect([...walk(read.doc)].flatMap((n) => (n.marks ?? []).filter((m) => /tion$/.test(m.type)).map((m) => `${m.type} ${m.attrs!.author} ${n.text}`))).toEqual(['deletion Kofi Boateng The', 'insertion Kofi Boateng Our', 'insertion Ama Mensah  Alwa']);
  await panel.locator('li').first().getByRole('button', { name: 'Accept' }).click(); await panel.locator('li').first().getByRole('button', { name: 'Accept' }).click(); await panel.locator('li').first().getByRole('button', { name: 'Reject' }).click();
  await expect(panel.getByText('There are no changes to look at.')).toBeVisible(); await expect(text(kofi.page)).toHaveText('Our rent is 100 shillings each month.');
  await text(page).click(); await page.keyboard.press('Control+z'); await expect(text(page)).toContainText('Alwa'); await panel.getByRole('button', { name: /Reject/ }).last().click(); await kofi.context.close();
  // The old file against the document as it is now.
  await panel.getByLabel('Track changes').uncheck(); await text(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' Paid by Friday.');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), panel.getByRole('button', { name: /Compare with a Word file/ }).click()]); await chooser.setFiles({ name: 'Lease old.docx', mimeType: 'application/octet-stream', buffer: word }); await expect(page.getByLabel('Name of the file')).toHaveValue('Lease, compared with Lease old'); await expect(text(page).locator('ins', { hasText: 'Paid by Friday' })).toBeVisible();
});

test('headings, alignment, new and joined paragraphs wait to be accepted as well', async ({ page }) => {
  await register(page); await blank(page); await text(page).click(); await page.keyboard.type('Report'); await page.keyboard.press('Enter'); await page.keyboard.type('It rained.'); await page.keyboard.press('Enter'); await page.keyboard.type('Maize grows.');
  await page.getByRole('button', { name: 'Changes', exact: true }).click(); await page.getByLabel('Track changes').check(); const panel = page.locator('.changes'), paper = text(page);
  await paper.getByText('Report').click(); await page.keyboard.press('Control+Alt+1'); await expect(paper.locator('h1.reshaped')).toHaveText('Report'); await page.keyboard.press('Control+e'); await expect(panel.locator('li')).toHaveCount(1); await expect(panel.locator('li')).toContainText('Heading 1, Centre'); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('Part one'); await expect(panel.locator('li')).toHaveCount(2); await expect(panel.locator('li').last()).toContainText('Part one');
  await paper.getByText('Maize').click(); await page.keyboard.press('Home'); await page.keyboard.press('Backspace'); await expect(paper.locator('p.joins')).toHaveText('Maize grows.'); await expect(panel.locator('li').last()).toContainText('Joined with the paragraph before');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/borders.png` });
  await saved(page); await page.reload(); await page.getByRole('button', { name: 'Changes: 3' }).click(); await expect(panel.locator('li')).toHaveCount(3);
  await panel.locator('li').nth(2).getByRole('button', { name: 'Accept' }).click(); await expect(paper.getByText('It rained.Maize grows.')).toBeVisible(); await panel.locator('li').nth(1).getByRole('button', { name: 'Reject' }).click(); await panel.locator('li').first().getByRole('button', { name: 'Reject' }).click();
  await expect(paper.locator('> *')).toHaveText(['Report', 'It rained.Maize grows.']); await expect(paper.locator('h1')).toHaveCount(0); await expect(paper.locator('.waits')).toHaveCount(0);
});

test('keys from Word work, and all of them are listed', async ({ page }) => {
  await register(page); await blank(page); const paper = text(page); await paper.click(); await page.keyboard.type('the old house');
  await page.keyboard.press('Shift+F3'); await expect(paper).toHaveText('the old House'); await page.keyboard.press('Control+a'); await page.keyboard.press('Shift+F3'); await expect(paper).toHaveText('THE OLD HOUSE'); await page.keyboard.press('Shift+F3'); await page.keyboard.press('Shift+F3'); await expect(paper).toHaveText('The Old House');
  await page.keyboard.press('Control+e'); await expect(paper.locator('p')).toHaveCSS('text-align', 'center'); await page.keyboard.press('Control+j'); await expect(paper.locator('p')).toHaveCSS('text-align', 'justify'); await page.keyboard.press('Control+m'); await expect(paper.locator('p')).toHaveAttribute('style', /margin-left: 36pt/); await page.keyboard.press('Control+Shift+M'); await expect(paper.locator('p')).not.toHaveAttribute('style', /margin-left/);
  const size = page.getByLabel('Text size'); await expect(size).toHaveValue('11'); await page.keyboard.press('Control+Shift+>'); await expect(size).toHaveValue('12'); await page.keyboard.press('Control+Shift+<'); await page.keyboard.press('Control+Shift+<'); await expect(size).toHaveValue('10'); await page.keyboard.press('Control+b'); await page.keyboard.press('Control+Space'); await expect(size).toHaveValue('11'); await expect(paper.locator('strong')).toHaveCount(0);
  await page.keyboard.press('Control+/'); const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' }); await expect(list.getByText('Track changes')).toBeVisible(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/keys.png` });
  await page.keyboard.type('indent'); await expect(list.locator('dt')).toHaveText(['More indent', 'Less indent']); await page.keyboard.press('Escape'); await expect(list.getByRole('searchbox')).toHaveValue(''); await page.keyboard.press('Escape'); await expect(list).toHaveCount(0);
  await page.keyboard.press('Control+k'); await page.getByPlaceholder('Find a file, or type what you want to do').fill('shortcuts'); await page.keyboard.press('Enter'); await expect(list).toBeVisible();
});

test('typing with an input method works while changes are tracked', async ({ page }) => {
  await register(page); await blank(page); await page.keyboard.type('Hello '); await page.keyboard.press('Control+Shift+E'); const cdp = await page.context().newCDPSession(page);
  // A phone's keyboard, and those for many languages, send words like this.
  for (const s of ['n', 'ni', 'nin', 'ninh']) await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length }); await cdp.send('Input.insertText', { text: 'ninhao' }); await page.keyboard.type(' ok');
  await expect(text(page)).toHaveText('Hello ninhao ok'); await expect(text(page).locator('ins')).toHaveText('ninhao ok');
});

test('mail merge: a list of people becomes a letter for each', async ({ page }) => {
  await register(page); await blank(page); await title(page, 'Invitation'); await text(page).click(); await page.keyboard.type('Dear ');
  await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Mail merge, labels, envelopes…' }).click(); const panel = page.locator('.merge');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), panel.getByRole('button', { name: 'From this device…' }).click()]); await chooser.setFiles({ name: 'guests.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Table\nAma,4\nKofi,7\nEsi,9\n') }); await expect(panel.getByText('3 rows')).toBeVisible();
  await panel.getByRole('button', { name: 'Name', exact: true }).click(); await page.keyboard.type(', you sit at table '); await panel.getByRole('button', { name: 'Table', exact: true }).click(); await expect(text(page)).toHaveText('Dear «Name», you sit at table «Table»');
  await panel.getByLabel('Show the text for one person').check(); await panel.getByRole('button', { name: 'Next person' }).click(); await expect(text(page)).toHaveText('Dear Kofi, you sit at table 7');
  const [zip] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Download a Word file for each' }).click()]), files = unzipSync(new Uint8Array(await readFile((await zip.path())!))); expect(Object.keys(files)).toEqual(['001 Ama.docx', '002 Kofi.docx', '003 Esi.docx']); expect(plainText((await importDocx(files['003 Esi.docx']!)).doc)).toBe('Dear Esi, you sit at table 9');
  await panel.getByRole('button', { name: 'Make one document with all' }).click(); await expect(page.getByLabel('Name of the file')).toHaveValue('Invitation for 3 people'); await expect(text(page)).toContainText('Dear Ama, you sit at table 4'); await expect(text(page)).toContainText('Dear Esi'); await expect(text(page).locator('.page-break')).toHaveCount(2);
});

test('sources are cited, listed and restyled; columns and symbols', async ({ page }) => {
  await register(page); await blank(page); await page.keyboard.type('Trade grew '); await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Source or bibliography…' }).click(); const panel = page.locator('.sources');
  await panel.getByRole('button', { name: 'New source' }).click(); const form = page.getByRole('dialog'); await form.getByLabel('Authors').fill('Mensah, Ama'); await form.getByLabel('Title').fill('Markets of Accra'); await form.getByLabel('Year').fill('2021'); await form.getByRole('button', { name: 'Save' }).click();
  await panel.getByLabel('Page, for the next citation').fill('12'); await panel.getByRole('button', { name: 'Cite' }).click(); await expect(text(page)).toContainText('Trade grew (Mensah, 2021, p. 12)'); await panel.getByRole('button', { name: 'Add the list at the end' }).click(); await expect(text(page).locator('.bibliography')).toHaveText('Mensah, A. (2021). Markets of Accra.');
  await panel.getByRole('button', { name: 'Change' }).click(); await form.getByLabel('Year').fill('2022'); await form.getByRole('button', { name: 'Save' }).click(); await expect(text(page)).toContainText('(Mensah, 2022, p. 12)'); await panel.getByLabel('Style').selectOption('ieee'); await expect(text(page)).toContainText('Trade grew [1, p. 12]'); await saved(page);
  await page.getByRole('button', { name: 'Page setup' }).click(); await page.getByLabel('Columns').selectOption('2'); await expect(text(page)).toHaveCSS('column-count', '2'); await text(page).getByText('Trade grew').click(); await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Symbol…' }).click(); await page.getByRole('button', { name: '₦', exact: true }).click(); await page.getByRole('button', { name: 'Done' }).click(); await expect(text(page)).toContainText('₦Trade grew'); await saved(page);
  await page.reload(); await expect(text(page)).toContainText('₦Trade grew [1, p. 12]'); await expect(text(page).locator('.bibliography')).toContainText('[1] A. Mensah');
});

test('equations: written with keys and buttons, changed, pasted, and kept in Word files', async ({ page }) => {
  await register(page); await blank(page); await page.keyboard.type('Energy is '); await page.keyboard.press('Alt+='); const form = page.getByRole('dialog'), box = form.getByLabel('Equation as text'), eq = text(page).locator('.equation');
  await box.fill('E = mc^2'); await page.keyboard.press('Enter'); await page.keyboard.type(', says he.'); await expect(text(page)).toContainText(', says he.'); await expect(eq.locator('msup')).toHaveCount(1); await expect(eq).not.toHaveAttribute('data-display', '');
  // Buttons put in the parts, around what was chosen.
  await page.keyboard.press('Enter'); await page.keyboard.press('Alt+='); await box.fill('a+b'); await box.press('Control+a'); await form.getByRole('button', { name: 'Square root' }).click(); await expect(box).toHaveValue('\\sqrt{a+b}'); await box.press('End'); await form.getByRole('button', { name: 'Fraction' }).click(); await page.keyboard.type('1'); await expect(box).toHaveValue('\\sqrt{a+b}\\frac{1}{}'); await box.fill('\\nosuch x'); await expect(form.getByText('Not understood: \\nosuch')).toBeVisible();
  await form.getByRole('button', { name: 'Ready equations' }).click(); await form.getByRole('button', { name: /^Quadratic formula/ }).click(); await expect(form.getByLabel('On a line of its own')).toBeChecked(); await form.getByRole('button', { name: 'Insert', exact: true }).click(); await expect(eq).toHaveCount(2); await expect(eq.nth(1).locator('mfrac')).toHaveCount(1);
  await eq.first().dblclick(); await expect(box).toHaveValue('E = mc^2'); await box.fill('E = hf'); await form.getByRole('button', { name: 'Save' }).click(); await expect(eq.first().locator('msup')).toHaveCount(0); await page.keyboard.press('Control+z'); await expect(eq.first().locator('msup')).toHaveCount(1); await saved(page);
  // As copied from a web page such as Wikipedia.
  await text(page).evaluate((e) => { const d = new DataTransfer(); d.setData('text/html', '<p>Area <math><semantics><mrow><mi>A</mi></mrow><annotation encoding="application/x-tex">A = \\pi r^{2}</annotation></semantics></math></p>'); e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await expect(eq).toHaveCount(3); await saved(page); await page.reload(); await expect(eq).toHaveCount(3);
  await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word/ }).click()]), path = await file.path(); await page.getByRole('button', { name: 'Home' }).click();
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await choose.setFiles({ name: 'maths.docx', mimeType: 'application/octet-stream', buffer: await readFile(path) }); await expect(eq).toHaveCount(3); expect(await eq.evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.equation).sort())).toEqual(['A = \\pi r^2', 'E = mc^2', 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}']);
});

test('a form: fields are made, locked, filled in by someone else, and kept in Word files', async ({ page, browser }) => {
  await register(page); await blank(page); const insert = async (name: string) => { await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name }).click(); }, form = page.getByRole('dialog');
  await page.keyboard.type('Name: '); await insert('Form field…'); await form.getByLabel('Name of the field').fill('Your name'); await form.getByRole('button', { name: 'Insert', exact: true }).click(); await page.keyboard.press('Enter');
  await insert('Form field…'); await form.getByText('Choice', { exact: true }).click(); await form.getByLabel('Name of the field').fill('Region'); await form.getByLabel('Choices, one on each line').fill('North\nSouth\n\nNorth'); await form.getByRole('button', { name: 'Insert', exact: true }).click(); await page.keyboard.press('Enter');
  await insert('Form field…'); await form.getByText('Tick box', { exact: true }).click(); await form.getByLabel('Name of the field').fill('Agreed'); await form.getByRole('button', { name: 'Insert', exact: true }).click(); await page.keyboard.type('I agree'); await page.keyboard.press('Enter');
  await insert('Form field…'); await form.getByText('Date', { exact: true }).click(); await form.getByLabel('Name of the field').fill('Day'); await form.getByRole('button', { name: 'Insert', exact: true }).click();
  await page.getByRole('button', { name: 'Settings of the field Region' }).click(); await form.getByLabel('Choices, one on each line').fill('North\nSouth\nEast'); await form.getByRole('button', { name: 'Save' }).click(); await expect(page.getByLabel('Region', { exact: true }).locator('option')).toHaveText(['Region', 'North', 'South', 'East']);
  await insert('Lock all but the form fields'); await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0); await saved(page);

  const { page: kofi, email } = await person(browser, 'Kofi Boateng'); await page.getByRole('button', { name: 'Share' }).click(); await form.getByLabel('Email of a Baobab user').fill(email); await form.getByRole('button', { name: 'Share', exact: true }).click(); await expect(form).toContainText('Kofi Boateng'); await page.keyboard.press('Escape'); await kofi.goto(page.url());
  await kofi.getByRole('button', { name: 'Next empty field' }).click(); await kofi.keyboard.type('Kofi Ọlá'); await kofi.keyboard.press('Enter'); await kofi.getByLabel('Region', { exact: true }).selectOption('East'); await kofi.getByLabel('Agreed').check(); await kofi.getByLabel('Day').fill('2026-03-04');
  await kofi.getByText('I agree').click(); await kofi.keyboard.type('zzz'); await expect(kofi.getByRole('status').filter({ hasText: 'filled in' })).toHaveText('3 of 3 are filled in.');
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveText('Kofi Ọlá'); await expect(page.getByLabel('Day')).toHaveValue('2026-03-04'); await expect(page.getByLabel('Agreed')).toBeChecked(); await expect(text(page)).not.toContainText('zzz'); await saved(kofi);

  await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word document/ }).click()]), back = await importDocx(await readFile(await file.path()), 'form.docx');
  expect(back.meta.fillOnly).toBe(true); expect(plainText(back.doc)).toContain('Name: Kofi Ọlá'); expect(plainText(back.doc)).toContain('4 March 2026');
  await page.getByRole('button', { name: 'Clear answers' }).click(); await expect(kofi.getByRole('textbox', { name: 'Your name' })).toHaveText(''); await page.getByRole('button', { name: 'Change the form' }).click(); await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
});

test('parts with their own page: a sideways page and columns, in print and in Word files', async ({ page }) => {
  await register(page); await blank(page); const insert = async (name: string) => { await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name }).click(); }, lines = text(page).locator('.part-break'), side = page.locator('.panel-side');
  await page.keyboard.type('First part. Last part.'); for (let i = 0; i < 'Last part.'.length; i++) await page.keyboard.press('ArrowLeft'); await insert('Sideways page'); await page.keyboard.type('Wide'); await expect(lines).toHaveText(['Part 2 · on a new page · A4 · sideways', 'Part 3 · on a new page · A4 · upright']);
  await page.getByRole('button', { name: 'Page setup' }).click(); await expect(side).toContainText('Part 2 of 3'); await side.getByLabel('Header', { exact: true }).fill('Tables'); await text(page).getByText('Last part.').click(); await expect(side).toContainText('Part 3 of 3'); await expect(side.getByLabel('Header', { exact: true })).toHaveValue(''); await expect(side.getByLabel(/^Direction/)).toHaveValue('p');
  await insert('Part with its own page setup'); await side.getByLabel(/^Columns/).selectOption('2'); await side.getByLabel('This part starts').selectOption('here'); await expect(lines.last()).toHaveText('Part 4 · on the same page · A4 · upright · 2 columns'); await page.keyboard.press('Control+End'); await saved(page); await page.reload(); await expect(lines).toHaveCount(3);
  // Page sizes in points: upright, sideways, upright with the last two parts on it.
  const printed = await PDFDocument.load(await page.pdf({ preferCSSPageSize: true })); expect(printed.getPages().map((p) => p.getWidth() > p.getHeight())).toEqual([false, true, false]); await expect(page.locator('.print-parts')).toHaveCount(0);
  await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word document/ }).click()]), back = await importDocx(await readFile(await file.path()), 'parts.docx');
  expect(partsOf(back.doc, back.meta).map((p) => [p.settings.landscape, p.settings.columns, p.settings.header, p.here])).toEqual([[false, 1, '', false], [true, 1, 'Tables', false], [false, 1, '', false], [false, 2, '', true]]);
  await page.getByRole('button', { name: 'Page setup' }).click(); await text(page).getByText('Wide').click(); await side.getByRole('button', { name: 'Join with the part before' }).click(); await expect(lines).toHaveCount(2); await expect(side).toContainText('Part 1 of 3'); await page.getByRole('button', { name: 'Undo' }).click(); await expect(lines).toHaveCount(3);
});

test('on a slow computer no letters are lost after a button or a dialog', async ({ page }) => {
  await register(page); await blank(page); await page.keyboard.type('Name: ');
  await page.evaluate(() => { const real = requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => { setTimeout(() => real(f), 600); return 0; }; });
  const form = page.getByRole('dialog'); await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Form field…' }).click(); await form.getByLabel('Name of the field').fill('Your name'); await form.getByRole('button', { name: 'Insert', exact: true }).click(); await page.keyboard.type('please');
  await page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: /^Bold/ }).click(); await page.keyboard.type(' now'); await expect(text(page)).toContainText('please now'); await expect(text(page).locator('strong')).toHaveText(' now');
});

test('a cover without header, left pages with their own, and pages counted from five', async ({ page }) => {
  await register(page); await blank(page); await title(page, 'Book'); await text(page).click(); for (const [i, s] of ['Cover', 'Second', 'Third'].entries()) { if (i) await page.keyboard.press('Control+Enter'); await page.keyboard.type(s); }
  await page.getByRole('button', { name: 'Page setup' }).click(); const side = page.locator('.page-setup'); await side.getByLabel('Header', { exact: true }).fill('My book'); await side.getByLabel('Page numbers').selectOption('right'); await side.getByLabel('With the number of all pages').check(); await side.getByLabel('The first number is').fill('5');
  await side.getByLabel('The first page is different').check(); await expect(page.locator('.page-head')).toHaveText(''); await side.getByLabel('First page: at the bottom', { exact: true }).fill('Accra 2027'); await side.getByLabel('Left and right pages are different').check(); await side.getByLabel('Left pages: at the top', { exact: true }).fill('Chapter one'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cover.png` }); await saved(page);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), read = async (data: Uint8Array) => { const pdf = await getDocument({ data, verbosity: 0 }).promise, out: string[] = []; for (let n = 1; n <= pdf.numPages; n++) out.push((await (await pdf.getPage(n)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' ').trim()); return out; };
  // Once as the browser prints it, and once as the server makes it.
  for (const pages of [await read(new Uint8Array(await page.pdf({ preferCSSPageSize: true }))), await read(new Uint8Array(await (await page.request.get(`/api/files/${page.url().split('/').pop()}/export?format=pdf`)).body()))]) {
    expect(pages).toHaveLength(3); expect(pages[0]).toContain('Accra 2027'); expect(pages[0]).not.toContain('My book'); expect(pages[0]).not.toMatch(/\b5\b/); const [left, right] = /Chapter one/.test(pages[1]!) ? [pages[1]!, pages[2]!] : [pages[2]!, pages[1]!];
    expect(left).toContain('Chapter one'); expect(left).not.toContain('My book'); expect(right).toContain('My book'); expect(pages[1]).toContain('6 / 3'); expect(pages[2]).toContain('7 / 3');
  }
});

test('labels and envelopes for a list of people stand on the paper to the millimetre', async ({ page }) => {
  await register(page); await blank(page); await page.getByRole('button', { name: 'Page setup' }).click(); await page.locator('.page-setup').getByLabel('Header', { exact: true }).fill('Not on labels'); await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Mail merge, labels, envelopes…' }).click(); const panel = page.locator('.merge');
  const people = ['Ama Mensah,PO Box 7,Accra', 'Kofi Boateng,,Kumasi', ...Array.from({ length: 20 }, (_, i) => `Guest ${i + 1},Road ${i + 1},Tamale`)];
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), panel.getByRole('button', { name: 'From this device…' }).click()]); await chooser.setFiles({ name: 'guests.csv', mimeType: 'text/csv', buffer: Buffer.from(`Name,Address,City\n${people.join('\n')}\n`) }); await panel.getByRole('button', { name: 'Labels and envelopes…' }).click();
  const d = page.getByRole('dialog', { name: 'Labels and envelopes' }), look = d.locator('.labels-page'); await expect(d.getByLabel('On each label')).toHaveValue('{Name}\n{Address}\n{City}'); await d.getByLabel('Begin at label').fill('3'); await expect(d.getByText('Page 1 of 2')).toBeVisible(); await d.getByLabel('First line in bold').check();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/labels.png` });
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), read = async () => { const pdf = await getDocument({ data: new Uint8Array(await page.pdf({ preferCSSPageSize: true })), verbosity: 0 }).promise, out: { w: number; h: number; words: { s: string; x: number; y: number }[] }[] = []; for (let n = 1; n <= pdf.numPages; n++) { const p = await pdf.getPage(n), [, , w, h] = p.view as [number, number, number, number], mm = (v: number) => (v * 25.4) / 72; out.push({ w: Math.round(mm(w)), h: Math.round(mm(h)), words: (await p.getTextContent()).items.flatMap((i) => ('str' in i && i.str.trim() ? [{ s: i.str, x: mm(i.transform[4]), y: mm(h - i.transform[5]) }] : [])) }); } return out; };
  const sheets = await read(); expect(sheets.map((s) => [s.w, s.h])).toEqual([[210, 297], [210, 297]]); expect(sheets.flatMap((s) => s.words.map((w) => w.s)).join(' ')).not.toContain('Not on labels');
  // The third place of the first row: 7.25 + 2 × 66 mm from the left, and 3 mm of room inside the label.
  const ama = sheets[0]!.words.find((w) => w.s.startsWith('Ama'))!; expect(Math.abs(ama.x - 142.25)).toBeLessThan(0.6); expect(ama.y).toBeGreaterThan(15.2); expect(ama.y).toBeLessThan(53); const kofi = sheets[0]!.words.find((w) => w.s === 'Kumasi')!; expect(Math.abs(kofi.x - 10.25)).toBeLessThan(0.6); expect(kofi.y).toBeGreaterThan(53.2);
  // What does not fit is told. Sizes of one's own are checked.
  await d.getByLabel('Letter size').fill('40'); await expect(d.getByText(/Too much text/)).toBeVisible(); await d.getByLabel('Letter size').fill('11'); await expect(d.getByText(/Too much text/)).toBeHidden(); await d.getByLabel('Sheet of labels').selectOption('own'); await d.getByLabel('Across', { exact: true }).fill('9'); await expect(d.getByRole('alert')).toContainText('wider than the paper'); await d.getByLabel('Across', { exact: true }).fill('3');
  await d.getByRole('button', { name: 'Envelopes' }).click(); await d.getByLabel('Sender').fill('Baobab School\nHo'); await expect(look).toContainText('Ama Mensah'); await d.getByRole('button', { name: 'Next page' }).click(); await expect(look.locator('.to p')).toHaveText(['Kofi Boateng', 'Kumasi']);
  if (process.env.SHOTS) { await page.screenshot({ path: `${process.env.SHOTS}/envelope.png` }); await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOTS}/envelope-phone.png` }); }
  const letters = await read(); expect(letters).toHaveLength(22); expect([letters[0]!.w, letters[0]!.h]).toEqual([220, 110]); expect(letters[1]!.words.map((w) => w.s).join(' ').normalize('NFKC').replace(/ /g, '')).toBe('BaobabSchoolHoKofiBoatengKumasi');
  // The sheet and the sender are remembered on this device, and the document prints as before.
  await d.getByRole('button', { name: 'Close' }).first().click(); await expect(page.locator('.labels-paper')).toHaveCount(0); expect((await read()).map((s) => [s.w, s.h])).toEqual([[210, 297]]); await panel.getByRole('button', { name: 'Labels and envelopes…' }).click(); await expect(d.getByLabel('Sender')).toHaveValue('Baobab School\nHo');
});

test('mail merge: words that depend on the list, and only some of its rows', async ({ page }) => {
  await register(page); await blank(page); const text = page.locator('.paper .ProseMirror'); await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Mail merge, labels, envelopes…' }).click(); const panel = page.locator('.merge');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), panel.getByRole('button', { name: 'From this device…' }).click()]); await chooser.setFiles([{ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('Title,Last name,City\nDr,Mensah,Accra\n,Boateng,Kumasi\nMrs,Diallo,Accra\n') }]); await expect(panel.getByText('3 rows')).toBeVisible();
  await text.click(); await page.keyboard.type('Dear '); await panel.getByRole('button', { name: 'If … then … otherwise' }).click(); const box = page.getByRole('dialog'); await box.getByLabel('How to compare').selectOption('filled'); await box.getByLabel('Then write').click(); await box.getByRole('button', { name: 'Title', exact: true }).click(); await page.keyboard.type(' '); await box.getByRole('button', { name: 'Last name' }).click(); await expect(box.getByLabel('Then write')).toHaveValue('{Title} {Last name}'); await box.getByLabel('Otherwise write').fill('friend'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/choice.png` }); await box.getByRole('button', { name: 'Insert', exact: true }).click(); await page.keyboard.type(',');
  await expect(text).toContainText('Dear «If Title is filled in: {Title} {Last name} | friend»,'); await panel.getByLabel('Show the text for one person').check(); await expect(text).toContainText('Dear Dr Mensah,'); await panel.getByRole('button', { name: 'Next person' }).click(); await expect(text).toContainText('Dear friend,'); await panel.getByLabel('Show the text for one person').uncheck();
  // Two clicks open the words again.
  await text.locator('.merge-field').dblclick(); await expect(box.getByLabel('Otherwise write')).toHaveValue('friend'); await box.getByLabel('Otherwise write').fill('neighbour'); await box.getByRole('button', { name: 'Save' }).click(); await expect(text).toContainText('| neighbour»');
  await panel.getByLabel('Only some rows').check(); await panel.getByLabel('Column').selectOption('City'); await panel.getByLabel('How to compare').selectOption('is'); await expect(panel).toContainText('0 of 3 rows'); await panel.getByLabel('Value').fill('accra'); await expect(panel).toContainText('2 of 3 rows');
  await panel.getByRole('button', { name: 'Another condition' }).click(); const second = panel.getByRole('group', { name: 'Condition 2' }); await second.getByLabel('Column').selectOption('City'); await second.getByLabel('How to compare').selectOption('not'); await second.getByLabel('Value').fill('Accra'); await expect(panel).toContainText('0 of 3 rows'); await panel.getByLabel('Take a row when').selectOption('any'); await expect(panel).toContainText('3 of 3 rows'); await second.getByRole('button', { name: 'Remove condition 2' }).click(); await expect(panel).toContainText('2 of 3 rows'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/choice2.png` });
  await panel.getByRole('button', { name: 'Make one document with all' }).click(); await expect(text).toContainText('Dear Dr Mensah,'); await expect(text).toContainText('Dear Mrs Diallo,'); await expect(text).not.toContainText('neighbour');
});

test('pages: the text is shown on paper, with its edges and footnotes, and typing goes on across the end of a page', async ({ page }) => {
  await register(page); await blank(page); const gaps = page.locator('.page-gap'), status = page.locator('.status'), line = 'The rains came early this year and the farmers of the valley planted maize before the market opened. ';
  await expect(status).toContainText('Page 1 of 1'); await page.keyboard.insertText(line.repeat(45)); await expect(gaps).toHaveCount(1); await expect(status).toContainText('Page 2 of 2');
  // One paragraph lies on both pages. What stands between them is no part of the text.
  expect(await text(page).textContent()).toBe(line.repeat(45)); expect(await gaps.evaluate((g) => g.parentElement!.tagName)).toBe('P');
  const high = () => page.locator('.paper').evaluate((p) => { const b = p.querySelector('.gap-band')!.getBoundingClientRect(), q = p.getBoundingClientRect(); return [b.top - q.top, q.bottom - b.bottom].map((x) => Math.abs(Math.round(x) - 1123) < 4); }); expect(await high()).toEqual([true, true]);
  // Up and down with the keys, and words in the middle of both.
  for (let i = 0; i < 40 && !(await status.textContent())!.includes('Page 1'); i++) { await page.keyboard.press('ArrowUp'); await page.waitForTimeout(60); } await page.keyboard.press('ArrowDown'); await expect(status).toContainText('Page 2 of 2'); await page.keyboard.type('Here '); await expect(text(page)).toContainText('Here '); await page.keyboard.press('ArrowUp'); await expect(status).toContainText('Page 1 of 2');
  await page.getByRole('button', { name: 'Page setup' }).click(); await page.getByLabel('Header', { exact: true }).fill('Harvest report'); await page.keyboard.press('Tab'); await expect(page.locator('.gap-head span').first()).toHaveAttribute('data-words', 'Harvest report');
  /* A key in the very moment the text gets the focus is lost: the editor puts the cursor back where it was. No hand is that quick. */ await text(page).focus(); await expect.poll(async () => { await page.keyboard.press('Control+Home'); await page.waitForTimeout(60); return text(page).evaluate((e) => { const s = getSelection()!, r = document.createRange(); r.setStart(e, 0); r.setEnd(s.anchorNode!, s.anchorOffset); return r.toString().length; }); }).toBe(0); await expect(status).toContainText('Page 1 of 2'); await page.getByRole('button', { name: 'Insert' }).click(); await page.getByRole('menuitem', { name: 'Footnote' }).click(); await expect(page.getByLabel('Footnote 1')).toBeFocused(); await page.keyboard.type('Asked at the market'); await expect(page.getByLabel('Footnote 1')).toBeInViewport(); await expect.poll(() => page.locator('.gap-band').evaluate((b) => { const up = b.getBoundingClientRect().y - document.querySelector('[aria-label="Footnote 1"]')!.getBoundingClientRect().y; return up > 0 && up < 150; })).toBe(true); await page.keyboard.press('Enter'); await expect(text(page)).toBeFocused(); await expect(status).toContainText('Page 1 of 2');
  // Going to a page by its number, and to the header with a double-click.
  await status.getByRole('button', { name: 'Page 1 of 2' }).click(); await page.getByLabel('Go to page').fill('2'); await page.keyboard.press('Enter'); await expect(status).toContainText('Page 2 of 2'); await expect(text(page)).toBeFocused(); await page.getByRole('button', { name: 'Close' }).click(); await page.locator('.gap-head').dblclick({ position: { x: 300, y: 40 } }); await expect(page.getByLabel('Header', { exact: true })).toBeFocused();
  await status.getByLabel('View').selectOption('sheet'); await expect(gaps).toHaveCount(0); await expect(status).not.toContainText(/Page \d/); await saved(page); await page.reload(); await expect(text(page)).toContainText('The rains'); await expect(gaps).toHaveCount(0); await status.getByLabel('View').selectOption('pages'); await expect(gaps).toHaveCount(1);
  await text(page).press('Control+End'); await page.getByRole('button', { name: 'Insert' }).click(); await page.getByRole('menuitem', { name: 'Page break' }).click(); await expect(gaps).toHaveCount(2); await expect(status).toContainText('Page 3 of 3'); await page.emulateMedia({ media: 'print' }); await expect(gaps.first()).toBeHidden(); await page.emulateMedia({ media: null });
  await page.setViewportSize({ width: 390, height: 800 }); await expect(gaps).toHaveCount(0);
});

test('the table of contents tells the pages and leads to them', async ({ page }) => {
  await register(page); await blank(page); await page.getByRole('combobox', { name: 'Style' }).selectOption({ label: 'Heading 1' }); await page.keyboard.type('Rain'); await page.keyboard.press('Enter'); await page.keyboard.press('Control+Enter'); await page.getByRole('combobox', { name: 'Style' }).selectOption({ label: 'Heading 1' }); await page.keyboard.type('Harvest'); await page.keyboard.press('Control+Home');
  await page.getByRole('button', { name: 'Insert' }).click(); await page.getByRole('menuitem', { name: 'Table of contents' }).click(); const lines = page.locator('.contents p'); await expect(lines).toHaveText(['Rain', 'Harvest']); await expect(lines.nth(1)).toHaveAttribute('data-page', '2');
  await lines.nth(1).click(); await expect(page.locator('.status')).toContainText('Page 2 of 2'); await page.keyboard.type('Good '); await expect(lines.nth(1)).toHaveText('Good Harvest');
});

test('a new look of words is a tracked change that can be taken back, also through Word', async ({ page }) => {
  await register(page); await blank(page); await text(page).click(); await page.keyboard.type('The rent is due.'); await page.getByRole('button', { name: 'Changes', exact: true }).click(); await page.getByLabel('Track changes').check(); const panel = page.locator('.changes');
  await text(page).getByText('The rent').dblclick({ position: { x: 5, y: 5 } }); await page.keyboard.press('Control+b'); await page.keyboard.press('Control+i'); await expect(panel.locator('li')).toHaveCount(1); await expect(panel.locator('li')).toContainText('Bold, Italic: The'); await expect(text(page).locator('strong')).toHaveText('The'); await expect(page.locator('.status')).toContainText('4 words');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/restyled.png` });
  await saved(page); const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Word document/ }).click(); })()]), { doc } = await importDocx(new Uint8Array(await readFile((await file.path())!))); expect([...walk(doc)].flatMap((n) => (n.marks ?? []).map((m) => m.type)).sort()).toEqual(['bold', 'italic', 'restyled']);
  await page.reload(); await page.getByRole('button', { name: 'Changes: 1' }).click(); await panel.getByRole('button', { name: 'Reject' }).click(); await expect(text(page).locator('strong, em')).toHaveCount(0); await expect(panel.getByText('There are no changes to look at.')).toBeVisible();
  await text(page).click(); await page.keyboard.press('Control+z'); await expect(text(page).locator('strong')).toHaveText('The'); await panel.getByRole('button', { name: 'Accept' }).click(); await expect(text(page).locator('strong')).toHaveText('The'); await expect(panel.locator('li')).toHaveCount(0);
});

test('headers and footers stand left, centre and right, say the page, and have a look of their own', async ({ page }) => {
  await register(page); await blank(page); await title(page, 'Harvest'); await text(page).click(); await page.keyboard.type('One'); await page.keyboard.press('Control+Enter'); await page.keyboard.type('Two');
  await page.getByRole('button', { name: 'Page setup' }).click(); const side = page.locator('.page-setup'), head = page.locator('.page-head .edge span');
  await side.getByLabel('Header', { exact: true }).fill('Ministry'); await side.getByLabel('Header, on the right').click(); await page.keyboard.type('Page '); await side.getByRole('button', { name: 'Put in: Header' }).click(); await page.getByRole('menuitem', { name: 'Page number' }).click(); await expect(side.getByLabel('Header, on the right')).toBeFocused(); await page.keyboard.type(' of {pages}'); await expect(side.getByLabel('Header, on the right')).toHaveValue('Page {page} of {pages}');
  await side.getByLabel('Footer, in the centre').click(); await side.getByRole('button', { name: 'Put in: Footer' }).click(); await page.getByRole('menuitem', { name: 'Title of the document' }).click();
  await expect(head).toHaveText(['Ministry', '', 'Page 1 of 2']); await expect(page.locator('.gap-head span').nth(2)).toHaveAttribute('data-words', 'Page 2 of 2'); await expect(page.locator('.page-foot .edge span')).toHaveText(['', 'Harvest', '']);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/edges0.png` });
  await side.getByText('Look of headers and footers').click(); await side.getByLabel('Bold').check(); await side.getByLabel('A line between them and the text').check(); await side.getByLabel('Size', { exact: true }).fill('12'); await expect(head.first()).toHaveCSS('font-weight', '700'); await expect(head.first()).toHaveCSS('font-size', '16px'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/edges.png` }); await saved(page);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), read = async (data: Uint8Array) => { const pdf = await getDocument({ data, verbosity: 0 }).promise, out: string[] = []; for (let n = 1; n <= pdf.numPages; n++) out.push((await (await pdf.getPage(n)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' ').trim()); return out; };
  const printed = await page.pdf({ preferCSSPageSize: true }), made = await (await page.request.get(`/api/files/${page.url().split('/').pop()}/export?format=pdf`)).body(); if (process.env.SHOTS) { const { writeFileSync } = await import('node:fs'); writeFileSync(`${process.env.SHOTS}/p1.pdf`, printed); writeFileSync(`${process.env.SHOTS}/p2.pdf`, made); }
  for (const pages of [await read(new Uint8Array(printed)), await read(new Uint8Array(made))]) { expect(pages).toHaveLength(2); pages.forEach((p, i) => { expect(p).toContain('Ministry'); expect(p).toMatch(new RegExp(`Page ?${i + 1} ?of ?2`)); expect(p).toContain('Harvest'); }); }
});

test('a logo stands in the header, only on the first page if wanted, in print, PDF and Word', async ({ page }) => {
  await register(page); await blank(page); await title(page, 'Letter'); await text(page).click(); await page.keyboard.type('One'); await page.keyboard.press('Control+Enter'); await page.keyboard.type('Two');
  await page.getByRole('button', { name: 'Page setup' }).click(); const side = page.locator('.page-setup'), head = page.locator('.page-head .edge img'), later = page.locator('.gap-head img'); await side.getByLabel('Header', { exact: true }).fill('Ministry');
  // A drawing twice as wide as high, green, so that it can be found again in a printed page.
  const png = Buffer.from(await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 200; const g = c.getContext('2d')!; g.fillStyle = '#00aa00'; g.fillRect(0, 0, 400, 200); return c.toDataURL('image/png').split(',')[1]!; }), 'base64');
  const wait = page.waitForEvent('filechooser'); await side.getByRole('button', { name: 'Logo or picture…' }).click(); await (await wait).setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
  await expect(side.getByLabel('Header', { exact: true })).toHaveValue('{logo} Ministry'); await expect(head).toBeVisible(); await expect(later).toBeVisible(); await expect(page.locator('.page-head')).toContainText('Ministry');
  await side.getByLabel('Height (mm)').fill('30'); await expect(side.getByLabel('Top', { exact: true })).toHaveValue('38'); const box = (await head.boundingBox())!; expect(Math.round(box.height)).toBe(113); expect(Math.round(box.width)).toBe(227);
  await side.getByLabel('Place of the picture').selectOption({ label: 'Top right' }); await side.getByLabel('Pages with the picture').selectOption('first'); await expect(later).toHaveCount(0); await expect(side.getByLabel('First page: at the top, on the right')).toHaveValue('{logo}'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/logo.png` }); await saved(page);
  const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs'), printed = await page.pdf({ preferCSSPageSize: true }), made = await (await page.request.get(`/api/files/${page.url().split('/').pop()}/export?format=pdf`)).body(); if (process.env.SHOTS) { const { writeFileSync } = await import('node:fs'); writeFileSync(`${process.env.SHOTS}/l1.pdf`, printed); writeFileSync(`${process.env.SHOTS}/l2.pdf`, made); }
  for (const data of [printed, made]) { const pdf = await getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise, pictures: number[] = []; expect(pdf.numPages).toBe(2); for (let n = 1; n <= 2; n++) { const ops = await (await pdf.getPage(n)).getOperatorList(); pictures.push(ops.fnArray.filter((f) => [OPS.paintImageXObject, OPS.paintInlineImageXObject].includes(f)).length); } expect(pictures).toEqual([1, 0]); }
  const wants = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: 'Word document (.docx)' }).click(); const { readFileSync } = await import('node:fs'), back = await importDocx(new Uint8Array(readFileSync((await (await wants).path())!)), 'x.docx'); expect([back.meta.firstHeader, back.meta.header, Math.round(back.meta.logoHeight), back.assets.has(back.meta.logo!)]).toEqual(['Ministry\t\t{logo}', 'Ministry', 30, true]);
  await page.reload(); await expect(head).toBeVisible(); await page.getByRole('button', { name: 'Page setup' }).click(); await side.getByRole('button', { name: 'Remove the picture' }).click(); await expect(head).toHaveCount(0); await expect(side.getByLabel('First page: at the top', { exact: true })).toHaveValue('Ministry');
});

test('table rows that go or are new wait for an answer, also through Word', async ({ page }) => {
  await register(page); await blank(page); await text(page).click(); await page.getByRole('button', { name: 'Insert' }).click(); await page.getByRole('menuitem', { name: 'Table', exact: true }).click();
  const rows = text(page).locator('tr'), panel = page.locator('.changes'), before = await rows.count(), menu = async (name: string) => { await page.getByRole('button', { name: 'Table', exact: true }).click(); await page.getByRole('menuitem', { name, exact: true }).click(); };
  await rows.nth(1).locator('td').first().click(); await page.keyboard.type('Rice'); await page.getByRole('button', { name: 'Changes', exact: true }).click(); await page.getByLabel('Track changes').check();
  await rows.nth(1).locator('td').first().click(); await menu('Row below'); await expect(rows).toHaveCount(before + 1); await rows.nth(2).locator('td').first().click(); await page.keyboard.type('Salt'); await expect(panel.locator('li')).toHaveCount(1); await expect(panel.locator('li')).toContainText('New table row: Salt');
  await rows.nth(1).locator('td').first().click(); await menu('Delete row'); await expect(rows).toHaveCount(before + 1); await expect(panel.locator('li')).toHaveCount(2); await expect(panel.locator('li').first()).toContainText('Deleted table row: Rice');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rows.png` });
  await panel.getByLabel('Show').selectOption('final'); await expect(rows.nth(1)).toBeHidden(); await panel.getByLabel('Show').selectOption('original'); await expect(rows.nth(1)).toBeVisible(); await expect(rows.nth(2)).toBeHidden(); await panel.getByLabel('Show').selectOption('all');
  await saved(page); const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Word document/ }).click(); })()]), { doc } = await importDocx(new Uint8Array(await readFile((await file.path())!))); expect([...walk(doc)].filter((n) => n.type === 'tableRow').map((n) => (n.attrs?.added ? '+' : n.attrs?.gone ? '-' : ' ')).join('')).toMatch(/^ -\+ *$/);
  await page.reload(); await page.getByRole('button', { name: 'Changes: 2' }).click(); await panel.locator('li').first().getByRole('button', { name: 'Accept' }).click(); await expect(rows).toHaveCount(before); await panel.getByRole('button', { name: 'Reject' }).click(); await expect(rows).toHaveCount(before - 1); await expect(text(page)).not.toContainText('Salt');
});

test('table columns that go or are new wait for an answer, also through Word', async ({ page }) => {
  await register(page); await blank(page); await text(page).click(); await page.getByRole('button', { name: 'Insert' }).click(); await page.getByRole('menuitem', { name: 'Table', exact: true }).click();
  const first = text(page).locator('tr').first().locator('th, td'), rows = text(page).locator('tr'), panel = page.locator('.changes'), before = await first.count(), menu = async (name: string) => { await page.getByRole('button', { name: 'Table', exact: true }).click(); await page.getByRole('menuitem', { name, exact: true }).click(); }, inside = (r: number, c: number) => rows.nth(r).locator('th, td').nth(c);
  await inside(0, 0).click(); await page.keyboard.type('Item'); await inside(1, 0).click(); await page.keyboard.type('Rice'); await page.getByRole('button', { name: 'Changes', exact: true }).click(); await page.getByLabel('Track changes').check();
  await inside(1, 0).click(); await menu('Column after'); await expect(first).toHaveCount(before + 1); await inside(1, 1).click(); await page.keyboard.type('40 kg'); await expect(panel.locator('li')).toHaveCount(1); await expect(panel.locator('li')).toContainText('New table column: 40 kg');
  await inside(1, 0).click(); await menu('Delete column'); await expect(first).toHaveCount(before + 1); await expect(panel.locator('li')).toHaveCount(2); await expect(panel.locator('li').first()).toContainText('Deleted table column: Item · Rice'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/columns.png` });
  await panel.getByLabel('Show').selectOption('final'); await expect(inside(0, 0)).toBeHidden(); await expect(inside(1, 1)).toBeVisible(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/columns-final.png` }); await panel.getByLabel('Show').selectOption('original'); await expect(inside(0, 0)).toBeVisible(); await expect(inside(1, 1)).toBeHidden(); await panel.getByLabel('Show').selectOption('all');
  await saved(page); const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Word document/ }).click(); })()]), { doc } = await importDocx(new Uint8Array(await readFile((await file.path())!))); if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/columns.docx`); expect([...walk(doc)].find((n) => n.type === 'tableRow')!.content!.map((n) => (n.attrs?.added ? '+' : n.attrs?.gone ? '-' : ' ')).join('')).toMatch(/^-\+ *$/);
  await page.reload(); await page.getByRole('button', { name: 'Changes: 2' }).click(); await panel.locator('li').first().getByRole('button', { name: 'Accept' }).click(); await expect(first).toHaveCount(before); await panel.getByRole('button', { name: 'Reject' }).click(); await expect(first).toHaveCount(before - 1); await expect(text(page)).not.toContainText('40 kg');
});

test('a chart stands in the text: made, changed, pulled larger, taken back, sent to Word and found again after a reload', async ({ page }) => {
  await register(page); await blank(page); const text = page.getByRole('textbox', { name: 'Document text' }), chart = text.locator('.charted'), box = page.getByRole('dialog'); await text.click(); await page.keyboard.type('Our harvest: ');
  await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Chart…' }).click(); await expect(box.locator('.chart-shown svg')).toBeVisible();
  await box.getByLabel('Kind of chart').selectOption('pie'); await expect(box.getByLabel('Row 2, column 1')).toHaveValue('First'); await box.getByLabel('Kind of chart').selectOption('column'); await box.getByLabel('Title', { exact: true }).fill('Bags of maize'); await box.getByLabel('Row 2, column 1').fill('May'); await box.getByLabel('Row 2, column 2').fill('55'); await box.getByLabel('Row 2, column 3').focus(); await expect(box.locator('.chart-shown')).toContainText('May'); await expect(box.locator('.chart-shown')).toContainText('Bags of maize');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/writer-chart-dialog.png` }); await box.getByRole('button', { name: 'Insert' }).click(); await expect(box).toHaveCount(0); await expect(chart.locator('svg')).toBeVisible(); await expect(chart).toHaveAttribute('aria-label', /^Chart: Bags of maize/); await page.keyboard.type(' and more.'); await expect(text).toContainText('and more.');
  await chart.click(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/writer-chart.png` }); const grip = (await chart.locator('.picture-grip').boundingBox())!, was = (await chart.boundingBox())!; await page.mouse.move(grip.x + 7, grip.y + 7); await page.mouse.down(); await page.mouse.move(grip.x - 100, grip.y - 40, { steps: 4 }); await page.mouse.up(); await expect.poll(async () => Math.round((await chart.boundingBox())!.width - was.width)).toBeLessThan(-90);
  await chart.dblclick(); await box.getByLabel('Title', { exact: true }).fill('Bags'); await box.getByLabel('What it shows').fill('Maize by month'); await box.getByRole('button', { name: 'Save' }).click(); await expect(chart).toHaveAttribute('aria-label', 'Maize by month'); await expect(chart).toContainText('Bags'); await page.keyboard.press('Control+z'); await expect(chart).toContainText('Bags of maize'); await page.keyboard.press('Control+y'); await expect(chart).toHaveAttribute('aria-label', 'Maize by month');
  await expect(page.locator('.saved')).toHaveText('Saved'); await page.reload(); await expect(chart).toContainText('Bags');
  await page.getByRole('button', { name: 'Download' }).click(); const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word/ }).click()]); const file = await d.path(); await page.goto('/'); const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await pick.setFiles({ name: 'back.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: await readFile(file) }); await expect(chart.locator('svg')).toBeVisible(); await expect(chart).toHaveAttribute('aria-label', 'Maize by month');
});

test('a text box: words go into it, text runs past it, it changes place and look, Enter leaves it, and Word gets it', async ({ page }) => {
  await register(page); await blank(page); const box = text(page).locator('.text-box'), tools = page.getByRole('button', { name: 'Text box' }), says = page.getByRole('dialog', { name: 'Text box' }); await page.keyboard.type('Opening hours'); await page.keyboard.press('Shift+Home');
  await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Text box' }).click(); await expect(box).toHaveText('Opening hours'); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('Monday to Friday'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.type(`${'The library lends books to everybody who lives in the town. '.repeat(14)}`); await expect(box).toHaveText('Opening hoursMonday to Friday'); await expect(tools).toHaveCount(0);
  await box.getByText('Monday').click(); await tools.click(); await says.getByRole('button', { name: 'Right' }).click(); await says.getByLabel('Width').selectOption('33'); await says.getByRole('button', { name: 'Blue' }).click(); await expect(box).toHaveCSS('float', 'right'); await expect(box).toHaveCSS('background-color', 'rgb(230, 240, 255)'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/textbox.png` }); await page.keyboard.press('Escape');
  const para = text(page).locator('p', { hasText: 'The library lends' }), tops = async () => [(await box.boundingBox())!, (await para.boundingBox())!].map((b) => Math.round(b.y)); const [a, b] = await tops(); expect(Math.abs(a! - b!)).toBeLessThan(12);
  await saved(page); await page.getByRole('button', { name: 'Download' }).click(); const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word/ }).click()]); const got = (await importDocx(new Uint8Array(await readFile(await d.path())), 'x.docx')).doc.content!; expect(got[0]!.type).toBe('textBox'); expect(got[0]!.attrs).toEqual({ side: 'right', width: 33, fill: '#e6f0ff', line: '#1b63d1' }); expect(plainText(got[0]!)).toBe('Opening hours\nMonday to Friday');
  await para.click(); await page.keyboard.press('Control+Home'); await box.getByText('Opening').click(); await tools.click(); await says.getByRole('button', { name: 'Keep only the words' }).click(); await expect(box).toHaveCount(0); await expect(text(page)).toContainText('Monday to Friday'); await page.keyboard.press('Control+z'); await expect(box).toHaveCount(1);
  await box.getByText('Opening').click(); await tools.click(); await says.getByRole('button', { name: 'Delete box' }).click(); await expect(box).toHaveCount(0); await expect(text(page)).not.toContainText('Monday');
  // Where a page ends, a box goes to the next one as a whole, and what comes after it follows.
  await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); for (let i = 1; i <= 30; i++) { await page.keyboard.type(`Line ${i}`); await page.keyboard.press('Enter'); } await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Text box' }).click(); for (const w of ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight']) { await page.keyboard.type(w); await page.keyboard.press('Enter'); } await page.keyboard.press('Enter'); await page.keyboard.type('After the box');
  const gap = text(page).locator('.page-gap'); await expect(gap).toHaveCount(1); await expect.poll(async () => { const g = (await gap.boundingBox())!, x = (await box.boundingBox())!, l = (await text(page).getByText('After the box').boundingBox())!; return x.y >= g.y + g.height - 1 && l.y >= x.y + x.height - 1; }).toBe(true); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/textbox-page.png` });
});

test('an index: words are marked, suggested and listed with their pages, and it goes to Word and back', async ({ page }) => {
  await register(page); await blank(page); const body = text(page), says = page.getByRole('dialog'), insert = async (item: string | RegExp) => { await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: item }).click(); }, index = body.locator('.word-index'), lines = index.locator('p');
  await body.click(); await page.keyboard.type('We asked Kofi Mensah about the wells near Lake Volta.'); await page.keyboard.press('Enter'); await page.keyboard.type('Many wells are dry.'); await page.keyboard.press('Control+Enter'); await page.keyboard.type('The wells of Kofi Mensah on Lake Volta are deep.'); await page.keyboard.press('Enter');
  await insert(/^Index$/); await expect(index).toContainText('Words you mark for the index will be listed here.');
  await page.evaluate(() => { const n = [...document.querySelectorAll('.tiptap > p')].find((x) => x.textContent!.includes('about the wells'))!.firstChild!, at = n.textContent!.indexOf('wells'), r = document.createRange(); r.setStart(n, at); r.setEnd(n, at + 6); getSelection()!.removeAllRanges(); getSelection()!.addRange(r); }); await page.waitForTimeout(100); await page.keyboard.press('Alt+Shift+X');
  const word = says.getByLabel('As it is written in the index'); await expect(word).toHaveValue('wells'); await says.getByLabel(/^Listed below/).fill('Water'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/index1.png` }); await says.getByRole('button', { name: 'Mark in all 3 paragraphs' }).click(); await expect(page.getByText('3 places are marked for the index.')).toBeVisible(); await expect(lines).toHaveText(['Water', 'wells, 1, 2']);
  await page.keyboard.press('Alt+Shift+X'); await says.getByRole('button', { name: 'Let Baobab suggest words…' }).click(); await expect(says.getByRole('checkbox')).toHaveCount(2); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/index2.png` }); await says.getByRole('button', { name: 'Mark them' }).click(); await expect(lines).toHaveText(['Kofi Mensah, 1, 2', 'Lake Volta, 1, 2', 'Water', 'wells, 1, 2']); await expect(index.locator('b')).toHaveText(['K', 'L', 'W']);
  await page.keyboard.press('Alt+Shift+X'); await word.fill('Pumps'); await says.getByLabel(/^Points to/).fill('Water'); await says.getByRole('button', { name: 'Mark here' }).click(); await expect(lines.nth(2)).toHaveText('Pumps, see Water'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/index3.png` });
  // Marks do not stand in the way of finding words.
  await page.keyboard.press('Control+f'); await page.getByRole('textbox', { name: 'Find', exact: true }).fill('Mensah on Lake Volta are'); await expect(page.locator('.tiptap .found').first()).toBeVisible(); await expect.poll(async () => (await page.locator('.tiptap .found').allTextContents()).join('')).toBe('Mensah on Lake Volta are'); await page.keyboard.press('Escape');
  // The flag above a word opens its mark. It takes no room in the line.
  const flag = body.locator('p > .index-mark').nth(1); await flag.evaluate((e) => e.scrollIntoView({ block: 'center' })); const at = (await flag.boundingBox())!; expect(at.width).toBe(0); await page.mouse.click(at.x + 1, at.y + 2); await expect(says).toBeVisible(); await says.getByRole('button', { name: /^Remove/ }).last().click(); await expect(says).toHaveCount(0);
  await page.keyboard.press('Control+z'); await expect(lines).toHaveCount(5); if (process.env.SHOTS) { await index.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/index4.png` }); } await index.getByText('2', { exact: true }).last().click(); await expect.poll(() => page.evaluate(() => getSelection()?.anchorNode?.parentElement?.closest('p')?.textContent)).toContain('are deep');
  await saved(page); await page.reload(); await expect(lines).toHaveText(['Kofi Mensah, 1, 2', 'Lake Volta, 1, 2', 'Pumps, see Water', 'Water', 'wells, 1, 2']);
  await page.getByRole('button', { name: 'Download' }).click(); const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word/ }).click()]), bytes = new Uint8Array(await readFile(await d.path())), got = (await importDocx(bytes, 'x.docx')).doc; expect([...walk(got)].filter((n) => n.type === 'indexMark')).toHaveLength(8); expect([...walk(got)].filter((n) => n.type === 'wordIndex')).toHaveLength(1); expect(plainText(got)).not.toContain('Pumps');
});

test('captions count by themselves, references follow them, and a list of figures shows the pages', async ({ page }) => {
  await register(page); await blank(page); const body = text(page), says = page.getByRole('dialog'), insert = async (item: string | RegExp) => { await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: item }).click(); };
  await insert('Reference to a heading'); await expect(says).toContainText('nothing to refer to yet'); await says.getByRole('button', { name: 'Close' }).last().click();
  await body.click(); await page.keyboard.type('# Water'); await page.keyboard.press('Enter');
  await insert(/^Caption…/); await says.getByLabel('Caption text').fill('A well'); await says.getByRole('button', { name: 'Insert', exact: true }).click(); await expect(body.locator('p').first()).toHaveText('Figure 1: A well'); await page.keyboard.press('Enter');
  await insert(/^Caption…/); await says.getByLabel('Caption text').fill('Two pumps'); await says.getByRole('button', { name: 'Insert', exact: true }).click(); await page.keyboard.press('Enter'); await page.keyboard.type('See ');
  const refer = async (what: string, shows?: string) => { await insert('Reference to a heading'); await says.getByRole('radio', { name: what }).check(); if (shows) await says.getByLabel('What to show').selectOption({ label: shows }); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/refer.png` }); await says.getByRole('button', { name: 'Insert', exact: true }).click(); await expect(says).toHaveCount(0); };
  await refer('Figure 2: Two pumps'); await page.keyboard.type(' in '); await refer('Water'); await page.keyboard.type(' on page '); await refer('Figure 2: Two pumps', 'The number of the page'); await expect(body.locator('p').nth(2)).toHaveText('See Figure 2 in Water on page 1'); await page.keyboard.press('Enter');
  await insert('List of figures or tables'); await says.getByRole('button', { name: 'Insert', exact: true }).click(); await expect(body.locator('.contents p')).toHaveText(['Figure 1: A well', 'Figure 2: Two pumps']); await expect(body.locator('.contents p').first()).toHaveAttribute('data-page', '1'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/captions.png` });
  // A caption that goes takes its number along; the others and what refers to them move up. A gone heading is told.
  await page.waitForTimeout(700); /* What comes later is undone by itself. */ await body.getByText('A well', { exact: false }).first().click({ clickCount: 3 }); await page.keyboard.press('Backspace'); await expect(body.locator('.cross-ref').first()).toHaveText('Figure 1'); await expect(body.locator('.contents p')).toHaveText(['Figure 1: Two pumps']); await page.keyboard.press('Control+z'); await expect(body.locator('.cross-ref').first()).toHaveText('Figure 2');
  await body.locator('.cross-ref').nth(1).dblclick(); await page.keyboard.press('Home'); await page.keyboard.type('Clean '); await expect(body.locator('.cross-ref').nth(1)).toHaveText('Clean Water');
  await saved(page); await page.reload(); await expect(body.locator('.cross-ref')).toHaveText(['Figure 2', 'Clean Water', '1']);
  await page.getByRole('button', { name: 'Download' }).click(); const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word/ }).click()]); const got = (await importDocx(new Uint8Array(await readFile(await d.path())), 'x.docx')).doc; expect(plainText(got)).toBe('Clean Water\nFigure 1: A well\nFigure 2: Two pumps\nSee Figure 2 in Clean Water on page …');
});

test('a word behind every page, a border around it and a large first letter: on screen, on paper and in Word', async ({ page }) => {
  await register(page); await blank(page); await page.keyboard.type(`Once ${'upon a time there was a village by a wide river. '.repeat(14)}`); await page.getByRole('button', { name: 'Line and paragraph spacing' }).click(); await page.getByRole('menuitem', { name: 'Large first letter: 3 lines' }).click(); const first = text(page).locator('p').first(); await expect(first).toHaveAttribute('data-drop', '3');
  await page.keyboard.press('Enter'); await expect(text(page).locator('p').nth(1)).not.toHaveAttribute('data-drop'); await page.keyboard.press('Control+Enter'); await page.keyboard.type('Second page');
  await page.getByRole('button', { name: 'Page setup' }).click(); await page.getByText('Watermark and border').click(); await page.getByLabel('Word behind the text').fill('DRAFT'); await page.getByLabel('Border around the page').selectOption('double');
  const sheet = page.locator('.paper.sheet'), drawn = (sel: string) => page.locator(sel).first().evaluate((e) => getComputedStyle(e, '::before').backgroundImage); await expect(sheet).toHaveCount(1); expect(await drawn('.paper.sheet')).toContain('DRAFT'); await expect(page.locator('.gap-head')).toHaveCount(1); expect(await drawn('.gap-head')).toContain('DRAFT'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sheet.png` });
  // It lies over the page and must not catch the mouse.
  await text(page).getByText('Second page').click(); await page.keyboard.press('End'); await page.keyboard.type('!'); await expect(text(page)).toContainText('Second page!');
  await saved(page); const paper = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true })); if (process.env.SHOTS) await writeFile(`${process.env.SHOTS}/sheet.pdf`, paper);
  await page.getByRole('button', { name: 'Download' }).click(); const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word/ }).click()]); const got = await importDocx(new Uint8Array(await readFile(await d.path())), 'x.docx'); expect(got.meta).toMatchObject({ watermark: 'DRAFT', pageBorder: 'double' }); expect(got.doc.content![0]!.attrs).toMatchObject({ drop: 3 });
});

test('a picture behind every page: faded or not, as wide as wanted, on screen, on paper and in Word', async ({ page }) => {
  await register(page); await blank(page); await page.keyboard.type(`Baobab ${'stands by a wide river and gives shade to all. '.repeat(30)}`); await page.keyboard.press('Control+Enter'); await page.keyboard.type('Second page');
  await page.getByRole('button', { name: 'Page setup' }).click(); await page.getByText('Watermark and border').click(); const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 600; const g = c.getContext('2d')!; g.fillStyle = '#1c7c4a'; g.beginPath(); g.arc(300, 300, 290, 0, 7); g.fill(); g.fillStyle = '#f0b429'; g.fillRect(260, 200, 80, 330); return c.toDataURL('image/png').split(',')[1]!; }), 'base64');
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Picture behind the text…' }).click()]); await choose.setFiles({ name: 'tree.png', mimeType: 'image/png', buffer: png }); await expect(page.getByLabel('Word behind the text')).toHaveCount(0);
  const drawn = (sel: string) => page.locator(sel).first().evaluate((e) => decodeURIComponent(getComputedStyle(e, '::before').backgroundImage)); await expect.poll(() => drawn('.paper.sheet')).toContain('opacity="0.3"'); expect(await drawn('.gap-head')).toContain('<image'); await page.getByLabel(/^Width: 80 % of the text/).fill('50'); await expect(page.getByLabel(/^Width: 50 % of the text/)).toBeVisible(); await expect.poll(() => drawn('.paper.sheet')).toMatch(/width="(79|80)/); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/under.png` });
  await saved(page); await page.reload(); await expect.poll(() => drawn('.paper.sheet')).toContain('opacity="0.3"'); const paper = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true })); if (process.env.SHOTS) await writeFile(`${process.env.SHOTS}/under.pdf`, paper);
  await page.getByRole('button', { name: 'Download' }).click(); const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word/ }).click()]); const file = await readFile(await d.path()), got = await importDocx(new Uint8Array(file), 'x.docx'); if (process.env.SHOTS) await writeFile(`${process.env.SHOTS}/under.docx`, file); expect(got.meta).toMatchObject({ watermarkWide: 50, watermarkPale: true, watermark: '' }); expect(got.assets.size).toBe(1);
  await page.getByRole('button', { name: 'Page setup' }).click(); await page.getByLabel('Faded, so that the text stays easy to read').uncheck(); await expect.poll(() => drawn('.paper.sheet')).not.toContain('opacity'); await page.getByRole('button', { name: 'Remove the picture' }).click(); await expect(page.locator('.paper.sheet')).toHaveCount(0); await expect(page.getByLabel('Word behind the text')).toBeVisible();
});

test('a diagram in the text is made from a list, changed again, and goes to Word as shapes', async ({ page }) => {
  await register(page); await blank(page); const says = page.getByRole('dialog', { name: /iagram/ }), points = says.getByLabel('Points, one on each line'), shown = text(page).locator('.charted .diagram-part');
  await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: 'Diagram…' }).click(); await expect(points).toHaveValue(/First/); await says.getByRole('button', { name: 'Circle', exact: true }).click(); await expect(points).toHaveValue(/Improve/); await points.fill('Plant\nWater\nHarvest'); await says.getByRole('button', { name: 'Step by step' }).click(); await expect(points).toHaveValue('Plant\nWater\nHarvest'); await expect(says.locator('.diagram-shown')).toContainText('Harvest'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/diagram-dialog.png` }); await says.getByRole('button', { name: 'Insert', exact: true }).click(); await expect(shown.filter({ hasText: 'Harvest' })).toHaveCount(1); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/diagram-text.png` });
  await page.waitForTimeout(700); await shown.filter({ hasText: 'Water' }).dblclick({ force: true }); await expect(points).toHaveValue('Plant\nWater\nHarvest'); await points.fill('Plant\nWater\nSell'); await says.getByRole('button', { name: 'Save' }).click(); await expect(text(page).locator('.charted')).toHaveCount(1); await expect(shown.filter({ hasText: 'Sell' })).toHaveCount(1); await page.keyboard.press('Control+z'); await expect(shown.filter({ hasText: 'Harvest' })).toHaveCount(1); await page.keyboard.press('Control+Shift+z'); await expect(shown.filter({ hasText: 'Sell' })).toHaveCount(1);
  await saved(page); await page.reload(); await expect(shown.filter({ hasText: 'Sell' })).toHaveCount(1); await page.getByRole('button', { name: 'Download' }).click(); const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Word/ }).click()]), got = (await importDocx(new Uint8Array(await readFile(await d.path())), 'x.docx', { diagram: async () => wordDiagram.read })).doc; expect(plainText(got)).toBe('Plant Water Sell');
});

test('lines and colour around paragraphs, and tab stops: drawn, kept, printed alike and sent to Word', async ({ page }) => {
  await register(page); await blank(page); const tools = page.getByRole('button', { name: 'Borders and shading' }), panel = page.locator('.frame-panel'), p = text(page).locator('p'), box = async (i: number) => (await p.nth(i).boundingBox())!;
  await page.keyboard.type('Before'); await page.keyboard.press('Enter'); await page.keyboard.type('Keep the seed dry'); await tools.click(); await panel.getByRole('button', { name: 'Take care' }).click(); await expect(p.nth(1)).toHaveCSS('background-color', 'rgb(253, 240, 230)'); await expect(p.nth(1)).toHaveCSS('border-left-width', '4px'); await panel.getByRole('button', { name: 'Above', exact: true }).click(); await panel.getByRole('button', { name: 'Below', exact: true }).click(); await expect(p.nth(1)).toHaveCSS('border-bottom-style', 'solid'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/frame.png` }); await page.keyboard.press('Escape'); await text(page).click(); await page.keyboard.press('Control+End');
  // A second paragraph goes into the same box: no line and no white between the two.
  await page.keyboard.press('Enter'); await page.keyboard.type('and away from rats'); await expect(p.nth(1)).toHaveCSS('border-bottom-width', '0px'); await expect(p.nth(2)).toHaveCSS('border-top-width', '0px'); await expect(p.nth(2)).not.toHaveCSS('border-bottom-width', '0px'); const a = await box(1), b = await box(2); expect(Math.abs(a.y + a.height - b.y)).toBeLessThan(1);
  // The words of a box begin where those outside it do; Enter in an empty paragraph leaves it.
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await expect(p).toHaveCount(4); await expect(p.nth(3)).not.toHaveAttribute('data-frame'); await expect(p.nth(2)).toHaveCSS('border-bottom-width', '4px'); await expect(p.nth(1)).toHaveCSS('border-top-width', '4px'); await expect(p.nth(1)).toHaveCSS('border-bottom-width', '0px'); await page.keyboard.type('Rice\t12.50'); await page.keyboard.press('Enter'); await page.keyboard.type('Beans and oil\t7.125');
  await page.keyboard.press('Shift+Home'); await page.keyboard.press('Shift+ArrowUp'); await page.getByRole('button', { name: 'Line and paragraph spacing' }).click(); await page.getByRole('menuitem', { name: 'Indents, spacing' }).click(); const says = page.getByRole('dialog', { name: 'Paragraph' }); await says.getByRole('button', { name: 'Add a tab stop' }).click(); await says.getByLabel('At (cm)').fill('8'); await says.getByLabel('Words stand').selectOption('Decimal sign'); await says.getByLabel('Before it').selectOption('Dots'); await says.getByLabel('Space after (points)').fill('4'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/stops.png` }); await says.getByRole('button', { name: 'Save' }).click();
  const sign = (i: number) => p.nth(i).evaluate((e) => { const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n: Node | null; while ((n = walk.nextNode())) { const at = n.textContent!.search(/\.\d/); if (at >= 0) { const r = document.createRange(); r.setStart(n, at); r.setEnd(n, at + 1); return r.getBoundingClientRect().left; } } return -1; }); await expect(text(page).locator('.jump')).toHaveCount(2);
  const left = (await box(0)).x; await expect.poll(async () => Math.round(await sign(3) - left)).toBeGreaterThan(300); for (const i of [3, 4]) expect(Math.abs((await sign(i)) - left - (8 / 2.54) * 96)).toBeLessThan(2); await expect(p.nth(4)).toHaveCSS('margin-bottom', /5\.3/); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/look.png` });
  // Typing goes on in the right place, and the tab moves with it.
  await page.keyboard.press('Control+End'); await page.keyboard.type('5'); await expect(p.nth(4)).toHaveText('Beans and oil\t7.1255'); await page.waitForTimeout(100); expect(Math.abs((await sign(4)) - (await sign(3)))).toBeLessThan(2);
  await saved(page); await page.reload(); await expect(text(page).locator('.jump')).toHaveCount(2); await expect(p.nth(1)).toHaveCSS('border-top-style', 'solid');
  const id = page.url().split('/').pop(), pdf = await (await page.request.get(`/api/files/${id}/export?format=pdf`)).body(); if (process.env.SHOTS) await writeFile(`${process.env.SHOTS}/look.pdf`, pdf); const got = (await importDocx(new Uint8Array(await (await page.request.get(`/api/files/${id}/export?format=docx`)).body()), 'x.docx')).doc.content!; expect(got[1]!.attrs).toEqual({ frame: 'tbl solid 3 #c05621', fill: '#fdf0e6' }); expect(got[4]!.attrs).toEqual({ stops: '226.8d.', spaceAfter: 4 });
});

test('the ruler: indents and tab stops are dragged, moved with keys, and taken away', async ({ page }) => {
  await register(page); await blank(page); const ruler = page.getByRole('group', { name: 'Ruler' }), grip = (name: string) => ruler.getByRole('slider', { name, exact: true }), p = text(page).locator('p').first(), says = page.getByRole('dialog', { name: 'Paragraph' }); await page.keyboard.type('Rice\tone'); const left = (await p.boundingBox())!.x, r = (await ruler.boundingBox())!, CM = 96 / 2.54, drag = async (name: string, to: number, down = 0) => { const b = (await grip(name).boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(to - 20, b.y + 4); await page.mouse.move(to, b.y + 4 + down); if (process.env.SHOTS && name === 'Left indent') await page.screenshot({ path: `${process.env.SHOTS}/ruler.png` }); await page.mouse.up(); };
  expect(Math.abs(r.x - (await page.locator('.paper').boundingBox())!.x)).toBeLessThan(1); await page.mouse.click(left + 6 * CM + 3, r.y + 8); await expect(grip('Tab stop: Left')).toHaveAttribute('aria-valuetext', '6 cm'); await expect(p.locator('.jump')).toHaveCount(1);
  await drag('Left indent', left + 2 * CM); await expect(grip('Left indent')).toHaveAttribute('aria-valuetext', '2 cm'); await expect(grip('First line')).toHaveAttribute('aria-valuetext', '2 cm'); await expect.poll(async () => Math.round((await p.boundingBox())!.x - left)).toBe(Math.round(2 * CM));
  await drag('First line', left + CM); await expect(grip('First line')).toHaveAttribute('aria-valuetext', '1 cm'); await grip('Right indent').focus(); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft'); await expect.poll(async () => parseFloat(await p.evaluate((e) => getComputedStyle(e).marginRight))).toBeCloseTo(CM, 0);
  await drag('Tab stop: Left', left + 8 * CM); await expect(grip('Tab stop: Left')).toHaveAttribute('aria-valuetext', '8 cm'); await grip('First line').dblclick(); await expect(says.getByLabel('At (cm)')).toHaveValue('8'); await expect(says.getByLabel('By (cm)')).toHaveValue('1'); await expect(says.getByLabel('Right indent (cm)')).toHaveValue('1'); await says.getByRole('button', { name: 'Cancel' }).click();
  await drag('Tab stop: Left', left + 8 * CM, 80); await expect(p.locator('.jump')).toHaveCount(0); await page.mouse.click(left + 4 * CM, r.y + 8); await grip('Tab stop: Left').focus(); await page.keyboard.press('ArrowRight'); await expect(grip('Tab stop: Left')).toHaveAttribute('aria-valuetext', '4.25 cm'); await page.keyboard.press('Delete'); await expect(p.locator('.jump')).toHaveCount(0);
  for (let i = 0; i < 40; i++) await page.keyboard.press('Enter'); await page.locator('.scroll').evaluate((e) => { e.scrollTop = 300; }); await expect.poll(async () => Math.round((await ruler.boundingBox())!.y - (await page.locator('.scroll').boundingBox())!.y)).toBe(0);
  await page.getByLabel('Zoom').selectOption('1.5'); await expect.poll(async () => Math.abs((await ruler.boundingBox())!.width - (await page.locator('.paper').boundingBox())!.width)).toBeLessThan(2); await page.getByRole('checkbox', { name: 'Ruler' }).uncheck(); await expect(ruler).toHaveCount(0); await page.reload(); await expect(text(page)).toBeVisible(); await expect(ruler).toHaveCount(0);
});

test('headings count themselves, in the list of contents and in references too, and lists have signs of their own', async ({ page }) => {
  await register(page); await blank(page); const menu = page.locator('.list-menu'), open = () => page.getByRole('button', { name: 'Kinds of lists and numbers' }).click(), shut = async () => { await page.keyboard.press('Escape'); await expect(menu).toHaveCount(0); }, style = (v: string) => page.getByLabel('Style', { exact: true }).selectOption(v), h = text(page).locator('h1, h2'), insert = async (name: string) => { await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name }).click(); };
  for (const [v, words] of [['1', 'Preface'], ['1', 'Water'], ['2', 'Wells'], ['2', 'Pumps']] as const) { await page.keyboard.type(words); await style(v); await text(page).focus(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); } await insert('Table of contents');
  await h.first().click(); await open(); await menu.getByRole('button', { name: '1 1.1 1.1.1' }).click(); await expect(h.nth(2)).toHaveAttribute('data-no', '2.1'); await menu.getByLabel('This heading has no number').check(); await expect(h.first()).not.toHaveAttribute('data-no'); await expect(h.nth(3)).toHaveAttribute('data-no', '1.2'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lists.png` }); await shut();
  await expect(page.locator('.contents p').nth(3)).toHaveText(/1\.2\s+Pumps/); await text(page).focus(); await page.keyboard.press('Control+End'); await page.keyboard.type('See '); await insert('Reference to a heading'); const says = page.getByRole('dialog', { name: 'Refer to' }); await says.getByText('1.2 Pumps').click(); await says.getByLabel('What to show').selectOption('number'); await says.getByRole('button', { name: 'Insert' }).click(); await expect(page.locator('.cross-ref')).toHaveText('1.2'); await page.keyboard.press('Enter');
  // A list whose numbers tell those above them, then one with brackets that goes on from it.
  await open(); await menu.getByRole('button', { name: '1. 1.1.' }).click(); await expect(menu).toHaveCount(0); await expect(text(page)).toBeFocused(); await page.keyboard.type('Dig'); await page.keyboard.press('Enter'); await page.keyboard.press('Tab'); await page.keyboard.type('By hand'); await page.keyboard.press('Enter'); await page.keyboard.type('By machine'); await expect(text(page).locator('ol[data-chain] ol li')).toHaveCount(2); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.type('Between'); await page.keyboard.press('Enter');
  await open(); await menu.getByRole('button', { name: '1) 2)' }).click(); await open(); await menu.getByRole('button', { name: 'Go on from the list before (2)' }).click(); await expect(text(page).locator('ol[start="2"]')).toHaveAttribute('data-close', ')'); await expect(text(page)).toBeFocused(); await page.keyboard.type('Test'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await open(); await menu.getByRole('button', { name: 'Ticks' }).click(); await expect(text(page)).toBeFocused(); await page.keyboard.type('Clean'); await expect(text(page).locator('ul[data-sign="✓"]')).toHaveText('Clean'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lists2.png` });
  await saved(page); await page.reload(); await expect(h.nth(3)).toHaveAttribute('data-no', '1.2'); await expect(page.locator('.cross-ref')).toHaveText('1.2'); const id = page.url().split('/').pop(); if (process.env.SHOTS) await writeFile(`${process.env.SHOTS}/lists.pdf`, await (await page.request.get(`/api/files/${id}/export?format=pdf`)).body());
  const got = await importDocx(new Uint8Array(await (await page.request.get(`/api/files/${id}/export?format=docx`)).body()), 'x.docx'); expect(got.meta.headingNumbers).toBe('decimal'); expect([...walk(got.doc)].filter((n) => /List$/.test(n.type)).map((n) => n.attrs)).toEqual([{ start: 1, type: null, chain: true }, { start: 1, type: null }, { start: 2, type: null, close: ')' }, { sign: '✓' }]);
});

test('a picture stands beside the text, is cut, turned and framed, and goes to Word and paper like that', async ({ page }) => {
  await register(page); await blank(page); const pic = text(page).locator('.picture'), frame = pic.locator('.picture-frame'), menu = page.locator('.picture-tools'), open = () => page.locator('.toolbar .wide-button').filter({ hasText: 'Picture' }).click(), size = async (l = pic) => { const b = (await l.boundingBox())!; return [Math.round(b.width), Math.round(b.height)]; };
  await page.keyboard.type('The well was dug in the dry season, when the water stands lowest, so that it never runs dry. '.repeat(5)); await page.keyboard.press('Enter'); await page.keyboard.type('After it.');
  const drawn = Buffer.from(await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 200; const g = c.getContext('2d')!; for (const [i, x] of ['#1b63d1', '#d69e2e'].entries()) { g.fillStyle = x; g.fillRect(i * 200, 0, 200, 200); } g.fillStyle = '#fff'; g.font = '90px sans-serif'; g.fillText('A', 70, 130); g.fillText('B', 270, 130); return (c.toDataURL('image/png')).split(',')[1]!; }), 'base64');
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Picture', exact: true }).click()]); await choose.setFiles({ name: 'well.png', mimeType: 'image/png', buffer: drawn }); await expect.poll(() => size()).toEqual([400, 200]);
  // Beside the text: it moves to the start of its paragraph, and the words stand next to it.
  await pic.click(); await open(); await menu.getByRole('button', { name: 'On the right' }).click(); await expect(pic).toHaveAttribute('data-side', 'right'); const at = (await pic.boundingBox())!, line = (await text(page).getByText('After it.').boundingBox())!; expect(at.x + at.width).toBeGreaterThan(line.x + 550); await menu.getByLabel('What the picture shows').fill('Two halves'); await expect(pic.locator('img')).toHaveAttribute('alt', 'Two halves');
  // Only the left half stays, by hand and by number.
  await menu.getByRole('button', { name: 'Cut…' }).click(); const says = page.getByRole('dialog', { name: 'Cut the edges' }); await says.getByRole('button', { name: 'Square' }).click(); await expect(says.getByLabel('Left')).toHaveValue('25'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/crop.png` });
  const hold = (await says.locator('[data-hold=e]').boundingBox())!, stage = (await says.locator('.crop-stage img').boundingBox())!; await says.getByRole('button', { name: 'Any shape' }).click(); await page.mouse.move(hold.x + hold.width / 2, hold.y + hold.height / 2); await page.mouse.down(); await page.mouse.move(hold.x + hold.width / 2 - stage.width * 0.1, hold.y + 40, { steps: 4 }); await page.mouse.up(); await expect.poll(async () => Math.round(Number(await says.getByLabel('Right').inputValue()))).toBe(35);
  await says.getByLabel('Left').fill('0'); await says.getByLabel('Right').fill('50'); await says.getByRole('button', { name: 'Save' }).click(); await expect(says).toHaveCount(0); await expect.poll(() => size()).toEqual([200, 200]); await expect.poll(async () => (await pic.locator('img').boundingBox())!.width).toBeCloseTo(400, 0);
  await open(); await menu.getByRole('button', { name: 'Oval' }).click(); await menu.getByRole('button', { name: 'Gold' }).click(); await menu.getByLabel('Width (cm)').fill('4'); await expect.poll(() => size()).toEqual([151, 151]); await menu.getByRole('button', { name: 'Turn to the right' }).click(); await expect(frame).toHaveCSS('outline-color', 'rgb(214, 158, 46)'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/picture.png` }); await page.keyboard.press('Escape');
  await saved(page); await page.reload(); await expect.poll(() => size()).toEqual([151, 151]); const id = page.url().split('/').pop(); if (process.env.SHOTS) await writeFile(`${process.env.SHOTS}/picture.pdf`, await (await page.request.get(`/api/files/${id}/export?format=pdf`)).body());
  const got = await importDocx(new Uint8Array(await (await page.request.get(`/api/files/${id}/export?format=docx`)).body()), 'x.docx'), image = [...walk(got.doc)].find((n) => n.type === 'image')!; expect(image.attrs).toMatchObject({ alt: 'Two halves', width: 151, side: 'right', crop: [0, 0, 0.5, 0], turn: 90, line: '#d69e2e', lineWidth: 2.25, form: 'oval' });
  // At the end of a page it goes to the next one together with its paragraph.
  await text(page).getByText('The well was').click(); await page.keyboard.press('End'); for (let i = 0; i < 28; i++) await page.keyboard.press('Enter'); const gap = text(page).locator('.page-gap'); await expect(gap).toHaveCount(1); await expect.poll(async () => { const g = (await gap.boundingBox())!, p = (await pic.boundingBox())!; return p.y >= g.y + g.height - 1; }).toBe(true); for (let i = 0; i < 28; i++) await page.keyboard.press('Backspace'); await expect(gap).toHaveCount(0); await page.waitForTimeout(700); await page.locator('.scroll').evaluate((e) => { e.scrollTop = 0; });
  await pic.click(); await open(); await menu.getByRole('button', { name: 'Reset' }).click(); await expect(pic).not.toHaveAttribute('data-side'); await page.keyboard.press('Escape'); await text(page).focus(); await page.keyboard.press('Control+z'); await expect(pic).toHaveAttribute('data-side', 'right');
});

test('numbers stand beside the lines, on every page from one or counted through, and in the PDF', async ({ page }) => {
  await register(page); await blank(page); for (let i = 1; i <= 34; i++) { await page.keyboard.type(i === 2 ? 'A paragraph that is long enough to need a second line on the paper, which then gets a number of its own as well.' : `Line ${i}`); await page.keyboard.press('Enter'); }
  const no = page.locator('.line-numbers i'), gap = text(page).locator('.page-gap'), side = page.locator('.panel-side'); await expect(gap).toHaveCount(1); await page.getByRole('button', { name: 'Page setup' }).click(); await side.getByLabel('Numbers beside the lines').selectOption({ label: 'Each page from 1' });
  await expect(no).toHaveCount(36); await expect(no.nth(2)).toHaveText('3'); const near = async (n: number, words: string) => { const a = (await no.nth(n).boundingBox())!, b = (await text(page).getByText(words, { exact: true }).boundingBox())!; return Math.abs(a.y + a.height / 2 - b.y - b.height / 2); }; expect(await near(3, 'Line 3')).toBeLessThan(4);
  const said = await no.allTextContents(), again = said.lastIndexOf('1'); expect(again).toBeGreaterThan(20); expect((await no.nth(again).boundingBox())!.y).toBeGreaterThan((await gap.boundingBox())!.y); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/numbers.png` });
  await side.getByLabel('Numbers beside the lines').selectOption({ label: 'Counted through' }); await side.getByLabel('Shown on').selectOption({ label: 'Every 5 lines' }); await expect(no).toHaveText(['5', '10', '15', '20', '25', '30', '35']); await saved(page); const id = page.url().split('/').pop(); const pdf = await (await page.request.get(`/api/files/${id}/export?format=pdf`)).body(); if (process.env.SHOTS) await writeFile(`${process.env.SHOTS}/numbers.pdf`, pdf);
});

test('the text stays under the mouse when the tools for a table come and go', async ({ page }) => {
  await register(page); await blank(page); for (let i = 0; i < 6; i++) { await page.keyboard.type(`Line ${i}`); await page.keyboard.press('Enter'); } await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: /^Table…?$/ }).click(); if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: 'Insert' }).click();
  const tools = page.locator('.toolbar .wide-button').filter({ hasText: 'Table' }), word = text(page).getByText('Line 2'), cell = text(page).locator('td, th').first(), y = async () => (await word.boundingBox())!.y; await cell.click(); await expect(tools).toBeVisible(); const at = await y(); await page.mouse.wheel(0, 60); await word.click(); await expect(tools).toHaveCount(0); const now = await y(); await cell.click(); await expect(tools).toBeVisible(); expect(Math.abs(await y() - now)).toBeLessThan(2); expect(at).toBeGreaterThan(0);
});

test('“Offline” is said at once when the network goes, even when the connection does not end by itself, and nothing is lost', async ({ page, context }) => {
  // The server never answers the goodbye of the browser, as when a cable is pulled out.
  await page.routeWebSocket(/\/live$/, (ws) => { const server = ws.connectToServer(); ws.onMessage((m) => server.send(m)); server.onMessage((m) => ws.send(m)); ws.onClose(() => { /* silence */ }); });
  await register(page); await blank(page); await text(page).click(); await page.keyboard.type('Before'); await saved(page); await context.setOffline(true); await expect(page.locator('.saved')).toContainText('Offline', { timeout: 2000 });
  await page.keyboard.type(' and after'); await expect(page.locator('.saved')).toContainText('Offline. Saved on this device'); await context.setOffline(false); await saved(page); await page.reload(); await expect(text(page)).toHaveText('Before and after');
});
test('a file is only saved when its pictures have arrived too', async ({ page }) => {
  let go = () => {}; const held = new Promise<void>((done) => { go = done; }); await page.route(/\/assets\/[0-9a-f]+$/, async (r) => { if (r.request().method() === 'PUT') await held; await r.continue(); });
  await register(page); await blank(page); await text(page).click(); await page.keyboard.type('Letter'); await saved(page); await page.getByRole('button', { name: 'Page setup' }).click(); const wait = page.waitForEvent('filechooser'); await page.locator('.page-setup').getByRole('button', { name: 'Logo or picture…' }).click();
  await (await wait).setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await expect(page.locator('.page-head .edge img')).toBeVisible(); await page.waitForTimeout(2500); await expect(page.locator('.saved')).toContainText('Saving…'); go(); await saved(page);
});

test('a picture stands behind or over the text at any place, is dragged, goes with its paragraph, and to Word', async ({ page }) => {
  await register(page); await blank(page); const pic = text(page).locator('.picture'), menu = page.locator('.picture-tools'), open = () => page.locator('.toolbar .wide-button').filter({ hasText: 'Picture' }).click(), box = async () => (await pic.boundingBox())!, para = (words: string) => text(page).locator('p').filter({ hasText: words });
  await page.keyboard.type('The first paragraph has a few words.'); await page.keyboard.press('Enter'); await page.keyboard.type('The second one tells of rain and wells. '.repeat(6)); await page.keyboard.press('Enter'); await page.keyboard.type('The third ends it.'); await para('The first').click();
  const drawn = Buffer.from(await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 200; c.height = 120; const g = c.getContext('2d')!; g.fillStyle = '#f2c14e'; g.fillRect(0, 0, 200, 120); return (c.toDataURL('image/png')).split(',')[1]!; }), 'base64');
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Picture', exact: true }).click()]); await choose.setFiles({ name: 'sun.png', mimeType: 'image/png', buffer: drawn }); await expect(pic).toBeVisible(); await expect.poll(async () => (await box()).width).toBeCloseTo(200, 0);
  // Out of the line: the words close up and the picture stays where it was.
  const was = await box(), second = (await para('The second').boundingBox())!; await pic.click(); await open(); await menu.getByRole('button', { name: 'Over the text' }).click(); await expect(pic).toHaveAttribute('data-side', 'front'); expect(Math.abs((await box()).x - was.x)).toBeLessThan(3); await expect.poll(async () => (await para('The second').boundingBox())!.y).toBeLessThan(second.y - 60); await page.keyboard.press('Escape');
  // Dragged over the third paragraph, which holds it from then on.
  let b = await box(); await page.mouse.move(b.x + 50, b.y + 50); await page.mouse.down(); await page.mouse.move(b.x + 150, b.y + 90, { steps: 5 }); const goal = (await para('The third').boundingBox())!; await page.mouse.move(b.x + 350, goal.y + 70, { steps: 5 }); await page.mouse.up(); await expect(para('The third').locator('.picture')).toHaveCount(1); let now = await box(); expect(Math.abs(now.x - b.x - 300)).toBeLessThan(2); expect(Math.abs(now.y - goal.y - 20)).toBeLessThan(2); await expect(para('The first').locator('.picture')).toHaveCount(0);
  // Alt and an arrow move it a little; the place can be typed too.
  await page.keyboard.press('Alt+ArrowLeft'); await expect.poll(async () => Math.round(now.x - (await box()).x)).toBe(4); await open(); await menu.getByLabel('From the left (cm)').fill('2'); await menu.getByLabel('Down from its paragraph (cm)').fill('0'); await menu.getByLabel('Down from its paragraph (cm)').press('Enter'); await expect.poll(async () => Math.round((await box()).x - (await para('The third').boundingBox())!.x)).toBe(76);
  // Behind the words a click goes to the text, and a double click where nothing is written takes the picture.
  await menu.getByRole('button', { name: 'Behind the text' }).click(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/free1.png` }); await page.keyboard.press('Escape'); await text(page).focus(); await page.keyboard.press('Escape'); await expect(pic).not.toHaveClass(/selectednode/); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/free2.png` });
  const words = (await para('The third').boundingBox())!; await page.mouse.click(words.x + 90, words.y + 8); await expect(pic).not.toHaveClass(/selectednode/); const caret = () => page.evaluate(() => { const s = getSelection(); return s?.anchorNode?.textContent?.startsWith('The third') ? s.anchorOffset : -1; }); await expect.poll(caret).toBeGreaterThan(0); await page.keyboard.press('End'); await expect.poll(caret).toBe('The third ends it.'.length); await page.keyboard.type(' Really.'); await expect(para('The third ends it. Really.')).toHaveCount(1); now = await box(); await page.mouse.dblclick(now.x + 100, now.y + 90); await expect(pic).toHaveClass(/selectednode/); await page.keyboard.press('Escape');
  // It goes where its paragraph goes, and is still there after opening again.
  await para('The first').click(); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await expect.poll(async () => (await box()).y).toBeGreaterThan(now.y + 10); now = await box(); await saved(page); await page.reload(); await expect.poll(async () => Math.round((await box()).y)).toBe(Math.round(now.y)); expect(Math.round((await box()).x)).toBe(Math.round(now.x));
  const id = page.url().split('/').pop(), got = await importDocx(new Uint8Array(await (await page.request.get(`/api/files/${id}/export?format=docx`)).body()), 'x.docx'), image = [...walk(got.doc)].find((n) => n.type === 'image')!; expect(image.attrs).toMatchObject({ side: 'behind', x: 76 }); expect(got.warnings).toEqual([]); if (process.env.SHOTS) await writeFile(`${process.env.SHOTS}/free.pdf`, await (await page.request.get(`/api/files/${id}/export?format=pdf`)).body());
  // On a narrow screen it stays within the text.
  await page.setViewportSize({ width: 380, height: 760 }); await expect.poll(async () => { const p = await box(); return p.x >= 0 && p.x + p.width <= 381; }).toBe(true);
});

import { createRequire as requires } from 'node:module';
import { readFileSync as readNow } from 'node:fs';
const axe = readNow(requires(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
test('the text is checked for grammar and style, without a connection, and mended with a press', async ({ page, context }) => {
  await register(page); await blank(page); const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/proof-${what}.png` }); }, panel = page.locator('.proof'), cards = panel.locator('li'), body = text(page);
  await page.keyboard.insertText('The the farmers bought a orange. He don’t know the price  of maize  today.'); await page.keyboard.press('Enter'); await page.keyboard.insertText('We met in order to talk. The field was ploughed by my brother.'); await saved(page);
  await page.keyboard.press('F7'); await expect(panel.getByRole('status')).toHaveText('7 suggestions'); await expect(body.locator('.hint-wrong')).toHaveCount(5); await expect(body.locator('.hint-clear')).toHaveCount(2); await shot('panel');
  await page.evaluate(axe); expect(await page.evaluate(async () => (await (window as unknown as { axe: { run(d: Document, o: object): Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe.run(document.querySelector('.panel-side') as unknown as Document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((v) => `${v.id} ${v.nodes[0]!.html}`))).toEqual([]);
  await cards.first().getByRole('button', { name: 'Change to: The' }).click(); await expect(body).toContainText('The farmers bought'); await panel.getByRole('button', { name: 'Change to: an' }).click(); await expect(body).toContainText('bought an orange'); await expect(panel.getByRole('status')).toHaveText('5 suggestions');
  // Without a connection it goes on, and one mistake can be mended everywhere.
  await context.setOffline(true); const spaces = cards.filter({ hasText: 'Spaces' }); await expect(spaces).toHaveCount(2); await spaces.first().getByRole('button', { name: 'More about this suggestion' }).click(); await page.getByRole('menuitem', { name: 'Change all 2 like this' }).click(); await expect(body).toContainText('the price of maize today'); await expect(panel.getByRole('status')).toHaveText('3 suggestions');
  await body.getByText('in order to').click(); await expect(cards.filter({ hasText: 'Shorter words' })).toHaveAttribute('aria-current', 'true'); await panel.getByRole('button', { name: 'Change to: to' }).click(); await expect(body).toContainText('We met to talk.');
  await cards.filter({ hasText: 'Who does it?' }).getByRole('button', { name: 'More about this suggestion' }).click(); await page.getByRole('menuitem', { name: 'Ignore these words' }).click(); await expect(panel.getByRole('status')).toHaveText('1 suggestion');
  await panel.getByRole('checkbox', { name: /Formal letter/ }).check(); await panel.getByRole('button', { name: 'Change to: he doesn’t' }).or(panel.getByRole('button', { name: 'Change to: He doesn’t' })).click(); await expect(body).toContainText('He doesn’t know'); await panel.getByRole('button', { name: 'Change to: does not' }).click(); await expect(body).toContainText('He does not know'); await expect(panel.getByRole('status')).toHaveText('Nothing found'); await context.setOffline(false);
  // One step back brings the old words again. While changes are tracked, a correction is a suggestion too.
  await body.press('Control+z'); await expect(body).toContainText('He doesn’t know'); await body.press('Control+Shift+E'); await panel.getByRole('button', { name: 'Change to: does not' }).click(); await expect(body.locator('del')).toHaveText('doesn’t'); await expect(body.locator('ins')).toHaveText('does not'); await expect(panel.getByRole('status')).toHaveText('Nothing found');
  // French is known by itself; another language is left in peace.
  await body.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.insertText('Les agriculteurs de la vallée ont vu que il pleut et ils sont contents.'); await expect(panel.getByRole('button', { name: 'Change to: qu’' })).toBeVisible(); await panel.getByLabel('Language of the text').selectOption('other'); await expect(panel.getByRole('status')).toHaveText('Nothing found'); await page.keyboard.press('F7'); await expect(panel).toHaveCount(0); await expect(body.locator('[class^=hint-]')).toHaveCount(0);
});

test('writing on a phone: the letter tools come first, and the keyboard on the screen leaves room for the words', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }), page = await context.newPage(), shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); }; await register(page); await blank(page); const tools = page.getByRole('toolbar', { name: 'Formatting' }), rail = page.getByRole('navigation', { name: 'Panels' });
  await text(page).tap(); for (let n = 1; n <= 14; n++) { await page.keyboard.type(`Line ${n}`); await page.keyboard.press('Enter'); } await page.keyboard.type('The last line'); await expect(tools.getByRole('button', { name: 'Bold', exact: true })).toBeInViewport({ ratio: 1 }); await expect(rail).toBeVisible(); await shot('phone1');
  // The keyboard opens: the line being written stays in sight, and only the tools for writing stay.
  await page.setViewportSize({ width: 390, height: 400 }); await expect(rail).toBeHidden(); await expect(text(page).getByText('The last line')).toBeInViewport({ ratio: 1 }); await expect(tools).toBeInViewport({ ratio: 1 }); await tools.getByRole('button', { name: 'Bold', exact: true }).tap(); await page.keyboard.type(' in bold'); await expect(text(page).locator('strong')).toHaveText(' in bold'); await shot('phone2');
  // It closes again. A small window without writing is no keyboard.
  await page.setViewportSize({ width: 390, height: 780 }); await expect(rail).toBeVisible(); await page.evaluate(() => (document.activeElement as HTMLElement).blur()); await page.setViewportSize({ width: 390, height: 400 }); await page.waitForTimeout(200); await expect(rail).toBeVisible(); await context.close();
});
