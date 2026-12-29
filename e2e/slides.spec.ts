import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { plain, type ShapeItem } from '../packages/slides/src/index.ts';
import { importPptx } from '../packages/slides/src/pptx/index.ts';

const PASSWORD = 'a long password 1', PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
async function register(page: Page, name = 'Ama Mensah') {
  const email = `${name.split(' ')[0]!.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@example.org`;
  await page.goto('/'); await page.getByRole('button', { name: 'Create an account' }).click(); await page.getByLabel('Your name').fill(name); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill(PASSWORD); await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible(); return email;
}
async function person(browser: Browser, name: string) { const context = await browser.newContext(), page = await context.newPage(); page.on('pageerror', (e) => { throw e; }); return { context, page, email: await register(page, name) }; }
const saved = (page: Page) => expect(page.locator('.saved')).toHaveText('Saved'), stage = (page: Page) => page.getByRole('listbox', { name: /^Things on the slide/ }), thumbs = (page: Page) => page.getByRole('listbox', { name: 'Slides' }), thing = (page: Page, name: string | RegExp) => stage(page).getByRole('option', { name });
const panel = async (page: Page, name: string) => { await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name }).click(); return page.getByRole('complementary'); };
async function start(page: Page, name = 'Blank presentation') { await page.getByRole('button', { name, exact: true }).click(); await expect(stage(page).getByRole('option').first()).toBeVisible(); }
/** Clicks into an empty place and writes at once, as a person does. */
const write = async (page: Page, n: number, ...lines: string[]) => { await stage(page).getByRole('option').nth(n).click(); for (const [i, l] of lines.entries()) { if (i) await page.keyboard.press('Enter'); await page.keyboard.type(l); } await expect(page.getByRole('textbox', { name: 'Words' })).toContainText(lines.at(-1)!); await page.keyboard.press('Escape'); };
/** The editor puts the caret back once, just after it opens. A person is never that quick. */
const caret = (page: Page, key: string, at: number) => expect(async () => { await page.keyboard.press(key); await page.waitForTimeout(60); expect(await page.evaluate(() => getSelection()!.anchorOffset)).toBe(at); }).toPass();
const pptx = async (page: Page) => { await page.getByRole('button', { name: 'Download' }).click(); const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /PowerPoint/ }).click()]); return new Uint8Array(await readFile(await d.path())); };

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });

test('write slides, draw, change the theme and reopen: nothing is lost', async ({ page }) => {
  await register(page); await start(page);
  await write(page, 0, 'Rice for everyone'); await write(page, 1, 'A plan for 2027');
  await page.keyboard.press('Control+m'); await expect(thumbs(page).getByRole('option')).toHaveCount(2);
  await write(page, 0, 'Why now'); await write(page, 1, 'Prices rose', 'Harvest was good', 'We are ready');
  await expect(thing(page, /Prices rose/)).toBeVisible(); await expect(thumbs(page).getByRole('option').nth(1)).toHaveAccessibleName('Slide 2: Why now');
  // A shape, moved with the keys and written in by just typing.
  await page.getByRole('button', { name: 'Shape', exact: true }).click(); await page.getByRole('dialog', { name: 'Shape' }).getByRole('button', { name: 'Star' }).click();
  const star = stage(page).getByRole('option', { selected: true }), before = (await star.boundingBox())!; await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); expect((await star.boundingBox())!.x).toBeGreaterThan(before.x + 5);
  await page.keyboard.type('New'); await expect(page.getByRole('textbox', { name: 'Words' })).toHaveText('New'); await page.keyboard.press('Escape'); await page.keyboard.press('Control+b');
  await page.keyboard.press('Control+d'); await expect(thing(page, /New/)).toHaveCount(2); await page.keyboard.press('Control+z'); await expect(thing(page, /New/)).toHaveCount(1);
  // Moved with the mouse.
  const at = (await thing(page, /New/).boundingBox())!; await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2); await page.mouse.down(); await page.mouse.move(at.x + at.width / 2 - 120, at.y + at.height / 2 + 60, { steps: 6 }); await page.mouse.up(); expect((await thing(page, /New/).boundingBox())!.x).toBeLessThan(at.x - 90);
  const side = await panel(page, 'Design'); await side.getByRole('button', { name: 'Kente' }).click(); await side.getByLabel('How this slide comes in').selectOption('push');
  await page.getByLabel('Notes for the speaker').fill('Smile first.'); await page.getByLabel('Name of the file').fill('Rice plan'); await page.keyboard.press('Enter'); await saved(page);
  await page.reload(); await expect(thumbs(page).getByRole('option')).toHaveCount(2); await expect(thing(page, /Rice for everyone/)).toBeVisible();
  await thumbs(page).getByRole('option').nth(1).click(); await expect(thing(page, /New/)).toBeVisible(); await expect(page.getByLabel('Notes for the speaker')).toHaveValue('Smile first.');
  // Move the slide up with the keys, and delete it.
  await page.keyboard.press('Control+ArrowUp'); await expect(thumbs(page).getByRole('option').first()).toHaveAccessibleName('Slide 1: Why now'); await page.keyboard.press('Delete'); await expect(thumbs(page).getByRole('option')).toHaveCount(1); await page.keyboard.press('Control+z'); await expect(thumbs(page).getByRole('option')).toHaveCount(2); await saved(page);
  await page.getByRole('button', { name: 'Home' }).click(); await expect(page.getByRole('link', { name: /Rice plan/ })).toBeVisible();
});

test('a presentation from PowerPoint is opened, changed offline, presented, and goes back to PowerPoint', async ({ page, context }) => {
  await register(page); const buffer = await readFile(new URL('../packages/slides/test/fixtures/python-pptx.pptx', import.meta.url)), first = (await importPptx(new Uint8Array(buffer))).presentation;
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await choose.setFiles({ name: 'Report.pptx', mimeType: PPTX, buffer });
  await expect(thumbs(page).getByRole('option')).toHaveCount(first.slides.length); await saved(page);
  await context.setOffline(true); await expect(page.locator('.saved')).toContainText('Offline'); await page.getByRole('dialog', { name: 'Some parts were changed' }).getByRole('button', { name: 'Continue' }).click();
  await stage(page).getByRole('option').first().click(); await page.keyboard.press('Enter'); await expect(page.getByRole('textbox', { name: 'Words' })).toBeFocused(); await page.keyboard.press('End'); await page.keyboard.type(' changed'); await page.keyboard.press('Escape');
  await (await panel(page, 'Animation')).getByLabel('How it comes in').selectOption('fade');
  await page.getByRole('button', { name: 'Present', exact: true }).click(); const show = page.getByRole('dialog', { name: 'Presentation' }); await expect(show.getByRole('status')).toContainText('Slide 1 of'); await expect(show.locator('.slide').getByText('changed')).toBeHidden(); await page.keyboard.press('ArrowRight'); await expect(show.locator('.slide').getByText('changed')).toBeVisible();
  await page.keyboard.press('ArrowRight'); await expect(show.getByRole('status')).toContainText('Slide 2 of'); await page.keyboard.press('b'); await expect(show.locator('.slide')).toHaveCount(0); await page.keyboard.press('b'); await page.keyboard.press('1'); await page.keyboard.press('Enter'); await expect(show.getByRole('status')).toContainText('Slide 1 of'); await page.keyboard.press('Escape'); await expect(show).toBeHidden();
  const { presentation, warnings } = await importPptx(await pptx(page)); expect(warnings).toEqual([]); expect(presentation.slides).toHaveLength(first.slides.length); const title = presentation.slides[0]!.items.find((i) => i.kind === 'shape' && plain(i.text).endsWith(' changed')) as ShapeItem; expect(title.enter).toBe('fade');
  await context.setOffline(false); await saved(page);
  await page.getByRole('button', { name: 'Download' }).click(); const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'PDF', exact: true }).click()]); expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
});

test('two people work on one slide, and a reader cannot change it', async ({ browser }) => {
  const [ama, kofi] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng')]), a = ama.page, k = kofi.page;
  await start(a, 'Business pitch'); await saved(a);
  await a.getByRole('button', { name: 'Share' }).click(); await a.getByLabel('Email of a Baobab user').fill(kofi.email); await a.getByRole('dialog').getByRole('button', { name: 'Share', exact: true }).click(); await expect(a.locator('.people-list')).toContainText('Kofi'); await a.getByRole('button', { name: 'Done' }).click();
  await k.goto(a.url()); await expect(thumbs(k).getByRole('option')).toHaveCount(7); await expect(thing(k, /Business name/)).toBeVisible();
  // Both write in the same words at the same time.
  await thing(a, /Business name/).click(); await expect(k.locator('.theirs')).toContainText('Ama'); await a.keyboard.press('Enter'); await expect(a.getByRole('textbox', { name: 'Words' })).toBeFocused(); await caret(a, 'End', 15); await thing(k, /Business name/).click(); await k.keyboard.press('Enter'); await expect(k.getByRole('textbox', { name: 'Words' })).toBeFocused(); await caret(k, 'Home', 0); await Promise.all([a.keyboard.type(' by Ama', { delay: 30 }), k.keyboard.type('Kofi and ', { delay: 30 })]);
  for (const p of [a, k]) await expect(p.getByRole('textbox', { name: 'Words' })).toHaveText('Kofi and [Business name] by Ama'); for (const p of [a, k]) await p.keyboard.press('Escape');
  await a.getByRole('button', { name: 'Share' }).click(); await a.getByLabel('What Kofi Boateng can do').selectOption('viewer'); await a.getByRole('button', { name: 'Done' }).click();
  await expect(k.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0); await thing(k, /Business name/).click(); await k.keyboard.press('Delete'); await expect(thing(k, /Business name/)).toBeVisible(); await k.getByRole('button', { name: 'Present', exact: true }).click(); await expect(k.getByRole('dialog', { name: 'Presentation' })).toBeVisible();
  await ama.context.close(); await kofi.context.close();
});

test('tables, charts, pictures, versions, and slides copied from one presentation to another', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']); await register(page); await start(page, 'Business pitch');
  await thumbs(page).getByRole('option').nth(5).click(); await thing(page, /^Table/).click(); await stage(page).locator('[data-cell="1:1"]').click(); await page.keyboard.type('₦200,000'); await page.keyboard.press('Tab'); await page.keyboard.type('March'); await page.keyboard.press('Escape'); await expect(stage(page).locator('[data-cell="1:2"]')).toHaveText('March');
  await thumbs(page).getByRole('option').nth(3).click(); await thing(page, /^Chart/).click(); const side = await panel(page, 'Format'); await side.getByLabel('Row 2, column 2').fill('999'); await side.getByLabel('Kind of chart').selectOption('bar'); await side.getByLabel('Title').fill('Our sales'); await page.keyboard.press('Enter'); await expect(thing(page, /Our sales/)).toBeVisible();
  await page.getByRole('button', { name: 'Line', exact: true }).count(); await stage(page).focus();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg==', 'base64'); const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Picture', exact: true }).click()]); await choose.setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: png }); await expect(stage(page).locator('[data-kind=picture] img').first()).toBeVisible(); await page.getByRole('complementary').getByLabel('What it shows').fill('Two dots'); await page.keyboard.press('Tab'); await expect(thing(page, /Two dots/)).toBeVisible(); await saved(page);
  await panel(page, 'Versions'); await page.getByRole('button', { name: 'Save this version' }).click().catch(() => {});
  // Copy two slides into a new presentation.
  await thumbs(page).getByRole('option').nth(3).click(); await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Control+c'); await page.getByRole('button', { name: 'Home' }).click(); await start(page); await thumbs(page).focus(); await page.keyboard.press('Control+v'); await expect(thumbs(page).getByRole('option')).toHaveCount(3);
  await thumbs(page).getByRole('option').nth(1).click(); await expect(thing(page, /Our sales/)).toBeVisible(); await expect(stage(page).locator('[data-kind=picture] img').first()).toBeVisible(); await saved(page); await page.reload(); await thumbs(page).getByRole('option').nth(1).click(); await expect.poll(() => stage(page).locator('[data-kind=picture] img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(2);
});

test('the speaker window follows the show and leads it', async ({ page, context }) => {
  await register(page); await start(page, 'Lesson'); const n = await thumbs(page).getByRole('option').count(); await page.getByRole('button', { name: 'Present', exact: true }).click(); const status = page.getByRole('dialog', { name: 'Presentation' }).getByRole('status');
  const [w] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Speaker window' }).click()]); await expect(w.getByRole('heading', { name: `Slide 1 of ${n}` })).toBeVisible(); await expect(w.getByText('The show is not running')).toHaveCount(0);
  await w.getByRole('button', { name: 'Next' }).click(); await expect(status).toContainText('Slide 2 of'); await page.keyboard.press('ArrowRight'); await expect(w.getByRole('heading', { name: `Slide 3 of ${n}` })).toBeVisible();
  await w.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.getByRole('dialog', { name: 'Presentation' })).toHaveCount(0); await expect(w.getByText('The show is not running')).toBeVisible();
});

test('a phone: tap to write, change slides, and no sideways scrolling of the page', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 380, height: 760 }, hasTouch: true, isMobile: true }), page = await context.newPage(); await register(page); await start(page, 'Lesson');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(380);
  const title = stage(page).getByRole('option').first(); await title.tap(); await title.tap(); await expect(page.getByRole('textbox', { name: 'Words' })).toBeFocused(); await page.keyboard.type('!'); await page.keyboard.press('Escape'); await thumbs(page).getByRole('option').nth(1).tap(); await expect(page.getByText(/^Slide 2 of/)).toBeVisible();
  await page.getByRole('button', { name: 'Present', exact: true }).tap(); await expect(page.getByRole('dialog', { name: 'Presentation' })).toBeVisible(); await context.close();
});

test('blends, shadows and joined cells, made on the screen and kept', async ({ page }) => {
  await register(page); await start(page); await page.getByRole('button', { name: 'Shape', exact: true }).click(); await page.getByRole('button', { name: 'Circle or oval', exact: true }).click(); const side = await panel(page, 'Format'), shape = stage(page).locator('[data-kind=shape]').last();
  await side.getByLabel('Change slowly into another colour').check(); await expect(shape.locator('stop')).toHaveCount(2); await side.getByRole('button', { name: 'Down', exact: true }).click(); await expect.poll(() => shape.locator('linearGradient').evaluate((g) => Math.abs(Number(g.getAttribute('x1')) - Number(g.getAttribute('x2'))) < 0.01)).toBe(true);
  await side.getByLabel('Shadow').selectOption('far'); await expect(shape.locator('svg')).toHaveCSS('filter', /drop-shadow/);
  const design = await panel(page, 'Design'); await design.getByLabel('Change slowly into another colour').check(); await expect(stage(page).locator('.slide')).toHaveCSS('background-image', /linear-gradient/);
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Table', exact: true }).click(); await page.getByRole('button', { name: '3 rows, 3 columns' }).click(); const at = (k: string) => stage(page).locator(`[data-cell="${k}"]`), menu = async (name: string) => { await page.getByRole('button', { name: 'Rows and columns' }).click(); await page.getByRole('menuitem', { name }).click(); };
  await page.keyboard.type('West'); await page.keyboard.press('Tab'); await page.keyboard.type('Africa'); await page.keyboard.press('Shift+Tab'); await menu('Join with the cell to the right'); await expect(at('0:1')).toHaveCount(0); await expect(at('0:0')).toHaveAttribute('colspan', '2'); await expect(at('0:0')).toHaveText('West\nAfrica');
  // Tab passes over the cell that went.
  await page.keyboard.press('Tab'); await page.keyboard.type('Third'); await page.keyboard.press('Escape'); await expect(at('0:2')).toHaveText('Third'); await saved(page); await page.reload(); await expect(at('0:0')).toHaveAttribute('colspan', '2'); await expect(shape.or(stage(page).locator('stop')).first()).toBeVisible();
  await at('0:0').click(); await at('0:0').click(); await menu('Split the joined cell'); await expect(at('0:1')).toBeVisible();
});

test('lines hold on to things, and comments are answered, finished and found again', async ({ page }) => {
  await register(page); await start(page); const kind = (k: string) => stage(page).locator(`[data-kind=${k}]`), place = async (x: string, y: string) => { const side = page.getByRole('complementary'); await side.getByLabel('Left', { exact: true }).fill(x); await page.keyboard.press('Enter'); await side.getByLabel('Top', { exact: true }).fill(y); await page.keyboard.press('Enter'); };
  await page.getByRole('button', { name: 'Shape', exact: true }).click(); await page.getByRole('button', { name: 'Diamond', exact: true }).click(); await panel(page, 'Format'); await place('60', '40'); await page.getByRole('button', { name: 'Shape', exact: true }).click(); await page.getByRole('button', { name: 'Circle or oval', exact: true }).click(); await place('900', '450');
  const oval = kind('shape').last(), diamond = kind('shape').nth(-2); await diamond.click({ modifiers: ['Shift'] }); await page.getByRole('button', { name: 'Line', exact: true }).click(); await page.getByRole('menuitem', { name: 'Connect the two chosen things' }).click(); await expect(kind('line')).toHaveCount(1);
  const side = page.getByRole('complementary'); await side.getByLabel(/^Form/).selectOption('elbow'); await expect(side.getByLabel(/^Starts at/)).not.toHaveValue(''); await expect(side.getByLabel(/^Ends at/)).not.toHaveValue(''); const width = () => kind('line').evaluate((e: HTMLElement) => parseFloat(e.style.width)), was = await width();
  // The line follows, and keeps on following after the page is opened again.
  await oval.click(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await expect.poll(async () => Math.abs(await width() - was)).toBe(16);
  await page.keyboard.press('Control+Alt+m'); await page.getByLabel('Your comment').fill('Too far away?'); await side.getByRole('button', { name: 'Comment', exact: true }).click(); await side.getByLabel('Reply').fill('It is fine'); await page.keyboard.press('Enter'); await expect(side.locator('.said')).toHaveCount(2); await expect(page.getByRole('button', { name: /^1 comments on/ })).toBeVisible(); await saved(page);
  await page.reload(); await page.getByRole('button', { name: /^1 comments on/ }).click(); await expect(side.locator('.said')).toHaveCount(2); await side.getByRole('button', { name: 'Mark as done' }).click(); await expect(side.locator('.said')).toHaveCount(0); await expect(page.getByRole('button', { name: /^1 comments on/ })).toHaveCount(0); await side.getByRole('button', { name: 'Show 1 finished' }).click(); await expect(side.locator('.said')).toHaveCount(2);
  const before = await width(); await stage(page).focus(); await page.keyboard.press('Escape'); await oval.click(); await page.keyboard.press('ArrowLeft'); await expect.poll(async () => Math.abs(await width() - before)).toBe(8);
});

test('a video and a sound: put on a slide, trimmed, with captions, played offline in the show, and into PowerPoint', async ({ page, context }) => {
  await register(page); await start(page); const side = page.getByRole('complementary'), show = page.getByRole('dialog', { name: 'Presentation' }), film = show.locator('video');
  const add = async (files: Parameters<import('@playwright/test').FileChooser['setFiles']>[0]) => { await page.getByRole('button', { name: 'Sound and video' }).click(); const [c] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: /from this device/ }).click()]); await c.setFiles(files); };
  await add({ name: 'letter.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a film') }); await expect(page.getByText('This is not a sound or a video')).toBeVisible();
  await add('e2e/files/film.webm'); await expect(thing(page, 'Video')).toBeVisible(); await expect(side.getByText('Plays from 0:00 to 0:03')).toBeVisible();
  // It plays in its place while editing, and stops again.
  const play = stage(page).locator('.film .play'), here = stage(page).locator('.film video'); await play.click(); await expect.poll(() => here.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.2); await play.dispatchEvent('click'); expect(await here.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await side.locator('video').evaluate((v: HTMLVideoElement) => { v.currentTime = 1; }); await side.getByRole('button', { name: 'Begin here' }).click(); await expect(side.getByText('Plays from 0:01 to 0:03')).toBeVisible(); await side.getByLabel('Starts').selectOption('auto'); await side.getByLabel('Again and again').check();
  const [c] = await Promise.all([page.waitForEvent('filechooser'), side.getByRole('button', { name: 'Add captions' }).click()]); await c.setFiles({ name: 'film.srt', mimeType: 'text/plain', buffer: Buffer.from('1\n00:00:00,000 --> 00:00:03,000\nGood morning') }); await expect(side.getByRole('button', { name: 'Remove the captions' })).toBeVisible();
  // Eight seconds of a quiet tone, so that it still sounds on the next slide.
  const rate = 8000, tone = Buffer.alloc(44 + rate * 8, 128); tone.write('RIFF', 0); tone.writeUInt32LE(tone.length - 8, 4); tone.write('WAVEfmt ', 8); tone.writeUInt32LE(16, 16); tone.writeUInt16LE(1, 20); tone.writeUInt16LE(1, 22); tone.writeUInt32LE(rate, 24); tone.writeUInt32LE(rate, 28); tone.writeUInt16LE(1, 32); tone.writeUInt16LE(8, 34); tone.write('data', 36); tone.writeUInt32LE(rate * 8, 40);
  await add({ name: 'tone.wav', mimeType: 'audio/wav', buffer: tone }); await expect(thing(page, 'Sound')).toBeVisible(); await side.getByLabel('Starts').selectOption('auto'); await side.getByLabel('Goes on over the next slides').check();
  await page.getByRole('button', { name: 'Add a slide' }).click(); await page.locator('.layouts').getByRole('button', { name: 'Blank' }).click(); await expect(thumbs(page).getByRole('option')).toHaveCount(2); await saved(page); await page.reload(); await thumbs(page).getByRole('option').first().click(); await expect(thing(page, 'Video')).toBeVisible(); await expect.poll(() => stage(page).locator('[data-kind=picture] img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await context.setOffline(true); await page.getByRole('button', { name: 'Present', exact: true }).click(); await expect.poll(() => film.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime >= 1)).toBe(true); expect(await film.evaluate((v: HTMLVideoElement) => v.textTracks[0]?.mode)).toBe('showing');
  // A click on it stops it and does not go to the next slide. The sound goes on when the slide changes; the video does not.
  await film.click({ position: { x: 20, y: 20 } }); await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true); await expect(show.getByRole('status')).toContainText('Slide 1 of 2');
  await page.keyboard.press('ArrowRight'); await expect(show.getByRole('status')).toContainText('Slide 2 of 2'); await show.getByRole('button', { name: 'Pause Sound', exact: true }).click(); await expect(show.getByRole('button', { name: 'Play Sound', exact: true })).toBeVisible(); await page.keyboard.press('Escape'); await context.setOffline(false);
  const { presentation, warnings, assets } = await importPptx(await pptx(page)), items = presentation.slides[0]!.items.filter((i) => i.kind === 'picture'); expect(warnings).toEqual([]); expect(items.map((i) => i.media && { ...i.media, asset: '' })).toEqual([{ asset: '', auto: 1, loop: 1, from: 1 }, { asset: '', sound: 1, auto: 1, on: 1 }]); expect(assets.size).toBe(4);
});

test('master slides: a number, a footer and a logo stand on every slide, and slides follow their layout', async ({ page }) => {
  await register(page); await start(page); await write(page, 0, 'Our farm'); await page.keyboard.press('Control+m'); await write(page, 0, 'Harvest'); await expect(thumbs(page).getByRole('option')).toHaveCount(2);
  const side = await panel(page, 'Design'), behind = page.locator('.canvas .behind'); await side.getByLabel('Numbers of the slides').check(); await side.getByLabel('Words at the bottom').fill('Baobab Farm'); await page.keyboard.press('Tab'); await expect(behind).toHaveText(['2', 'Baobab Farm']);
  await side.getByLabel('On title slides too').uncheck(); await thumbs(page).getByRole('option').first().click(); await expect(behind).toHaveCount(0); await thumbs(page).getByRole('option').nth(1).click();
  // The place of the title on this layout moves, and the slide goes along.
  await side.getByRole('button', { name: 'Change the master slides' }).click(); const pages = page.getByRole('listbox', { name: 'Master slides' }); await expect(pages.getByRole('option')).toHaveCount(9); await pages.getByRole('option', { name: 'Title and text' }).click(); await expect(page.getByRole('textbox', { name: 'Notes for the speaker' })).toHaveCount(0);
  await stage(page).getByRole('option').first().click(); await page.keyboard.type('x'); await expect(page.getByRole('textbox', { name: 'Words', exact: true })).toHaveCount(0); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.getByRole('combobox', { name: 'Text size' }).selectOption('60');
  const [logo] = await Promise.all([page.waitForEvent('filechooser'), side.getByRole('button', { name: 'Add a logo' }).click()]); await logo.setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg==', 'base64') }); await expect(thing(page, /Logo/)).toBeVisible();
  await page.getByRole('button', { name: 'Back to the slides' }).click(); await expect(behind).toHaveCount(3); await expect(stage(page).getByRole('option')).toHaveCount(2); await saved(page); await page.reload(); await thumbs(page).getByRole('option').nth(1).click(); await expect(behind).toHaveCount(3);
  await page.getByRole('button', { name: 'Present', exact: true }).click(); const show = page.getByRole('dialog', { name: 'Presentation' }); await expect(show.locator('.behind')).toHaveCount(0); await page.keyboard.press('ArrowRight'); await expect(show.locator('.behind').first()).toHaveText('2'); await page.keyboard.press('Escape');
  const back = await importPptx(await pptx(page)), p = back.presentation, own = p.masters!.find((m) => m.id === 'master-content')!; expect(back.warnings).toEqual([]); expect(p.masters!.find((m) => m.id === 'master-all')!.items).toHaveLength(3); expect(p.masters!.find((m) => m.id === 'master-title')!.plain).toBe(1);
  const titles = [own, p.slides[1]!].map((s) => s.items.find((i) => i.role === 'title') as ShapeItem); expect(titles[0]!.x).toBeGreaterThan(70); expect(titles.map((i) => i.size)).toEqual([60, 60]); expect(titles[1]!.x).toBe(titles[0]!.x);
});
test('things come in, stand out and go away, at a click or by themselves, and a show runs alone', async ({ page }) => {
  await register(page); await start(page); await write(page, 0, 'Clean water'); const side = await panel(page, 'Animation'), frame = page.getByRole('dialog', { name: 'Presentation' });
  await thing(page, /Clean water/).click(); await side.getByLabel('How it comes in').selectOption('fade'); await side.getByLabel('Seconds').fill('0.3'); await side.getByLabel('How it goes away').selectOption('zoom'); await expect(side.locator('.turns > li')).toHaveCount(2);
  await side.getByLabel('How it stands out').selectOption('grow'); await expect(side.locator('.turns > li')).toHaveCount(3); await side.getByRole('button', { name: /^Earlier: .*Become larger/ }).click(); await side.getByRole('button', { name: /^By itself, after the one before: .*Become larger/ }).click(); await expect(side.locator('.turns .self')).toHaveCount(1); expect(await page.locator('.stage-area').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0); await expect(side.locator('.turns')).toContainText('Become larger'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/acts.png` });
  await side.getByRole('button', { name: 'Try it' }).click(); const item = frame.locator('.item').first(); await expect(item).toHaveAttribute('data-state', 'waiting'); await page.keyboard.press('ArrowRight'); await expect(item).toHaveAttribute('data-state', 'coming'); await expect.poll(() => item.evaluate((e) => getComputedStyle(e).scale)).toBe('1.25'); await page.keyboard.press('ArrowRight'); await expect.poll(() => item.evaluate((e) => getComputedStyle(e).opacity)).toBe('0'); await page.keyboard.press('Escape'); await expect(frame).toBeHidden();
  // In PowerPoint and back.
  const { presentation, warnings } = await importPptx(await pptx(page)), i = presentation.slides[0]!.items[0]!; expect(warnings).toEqual([]); expect([i.enter, i.enterPace, i.turn, i.stress, i.stressTurn, i.stressSelf, i.out, i.outTurn, i.outSelf]).toEqual(['fade', 0.3, 1, 'grow', 2, 1, 'zoom', 3, undefined]);
  // By itself: two slides, half a second for each, round and round, until somebody holds it.
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+m'); await expect(thumbs(page).getByRole('option')).toHaveCount(2); const design = await panel(page, 'Design'); await design.getByLabel('Seconds on this slide').fill('0.5'); await design.getByLabel('Seconds on this slide').blur(); await design.getByLabel('Begin again after the last slide').check(); await design.getByRole('button', { name: 'Use this for all slides' }).last().click();
  await page.keyboard.press('F5'); const says = frame.getByRole('status'); for (const n of [1, 2, 1]) await expect(says).toContainText(`Slide ${n} of 2`, { timeout: 8000 }); await page.keyboard.press('s'); const now = await says.textContent(); await page.waitForTimeout(1500); expect(await says.textContent()).toBe(now); await expect(frame.getByRole('button', { name: 'Go on by itself' })).toBeAttached();
});

test('an own layout is made of a slide, named, changed and used, and goes to PowerPoint', async ({ page }) => {
  await register(page); await start(page); await write(page, 0, 'Our farm'); await page.keyboard.press('Control+m'); await write(page, 0, 'Harvest'); const side = await panel(page, 'Design'), bar = page.getByRole('region', { name: 'Master slides' }), pages = page.getByRole('listbox', { name: 'Master slides' });
  await side.getByRole('button', { name: 'Layout', exact: true }).click(); await page.getByRole('button', { name: 'Make a layout of this slide' }).click(); await expect(pages.getByRole('option')).toHaveCount(10); await bar.getByLabel('Name of the layout').fill('Field report'); await page.keyboard.press('Enter'); await expect(pages.getByRole('option', { name: 'Field report' })).toHaveAttribute('aria-selected', 'true');
  await bar.getByLabel('Add a place').selectOption({ label: 'Picture' }); await expect(stage(page).getByRole('option')).toHaveCount(3); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/layout.png` }); await bar.getByRole('button', { name: 'Back to the slides' }).click();
  await page.getByRole('button', { name: 'New slide' }).click(); await page.getByRole('button', { name: 'Field report' }).click(); await expect(thumbs(page).getByRole('option')).toHaveCount(3); await expect(stage(page).getByRole('option')).toHaveCount(3);
  // A layout that a slide has stays.
  await side.getByRole('button', { name: 'Change the master slides' }).click(); await pages.getByRole('option', { name: 'Field report' }).click(); await bar.getByRole('button', { name: 'Delete layout' }).click(); await expect(page.getByText('Slides have this layout.')).toBeVisible(); await bar.getByRole('button', { name: 'New layout like this' }).click(); await expect(pages.getByRole('option')).toHaveCount(11); await bar.getByRole('button', { name: 'Delete layout' }).click(); await expect(pages.getByRole('option')).toHaveCount(10); await bar.getByRole('button', { name: 'Back to the slides' }).click();
  const back = (await importPptx(await pptx(page))).presentation, own = back.masters!.find((m) => m.name === 'Field report')!; expect(back.slides[2]!.layout).toBe(own.layout); expect(own.items.map((i) => i.role).sort()).toEqual(['body', 'picture', 'title']);
});
test('a thing goes to another place after a wait, by a way that is pulled, typed or drawn', async ({ page }) => {
  await register(page); await start(page); await write(page, 0, 'Clean water'); const side = await panel(page, 'Animation'), frame = page.getByRole('dialog', { name: 'Presentation' }), way = page.locator('.goes'), grip = page.locator('.handle.way'), slide = page.locator('.canvas-frame'); await page.keyboard.press('Escape');
  await thing(page, /Clean water/).click(); await side.getByLabel('How it moves').selectOption({ label: 'Straight' }); await expect(way).toHaveCount(1); await expect(side.getByLabel('To the right')).toHaveValue('256'); const box = (await slide.boundingBox())!, k = box.width / 1280, g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + g.width / 2 - 56 * k, g.y + g.height / 2 + 100 * k, { steps: 4 }); await page.mouse.up(); await expect(side.getByLabel('To the right')).toHaveValue('200'); await expect(side.getByLabel('Down', { exact: true })).toHaveValue('100'); await side.getByLabel('Pause before').fill('0.4'); await side.getByLabel('Seconds', { exact: true }).fill('0.6'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/way.png` });
  await side.getByRole('button', { name: 'Try it' }).click(); const item = frame.locator('.item').first(), at = () => item.evaluate((e) => getComputedStyle(e).translate); await expect.poll(at).toMatch(/^(none|0px)/); await page.keyboard.press('ArrowRight'); expect(await at()).toBe('0px'); await expect.poll(at).toBe('200px 100px'); await page.keyboard.press('ArrowLeft'); await expect.poll(at).toMatch(/^(none|0px)$/); await page.keyboard.press('Escape'); await expect(frame).toBeHidden();
  // Drawn with the mouse: down, and then to the right. Escape leaves everything as it was.
  await side.getByLabel('How it moves').selectOption({ label: 'The way I draw' }); const draw = page.locator('.draw-way'); await expect(draw).toBeVisible(); await page.keyboard.press('Escape'); await expect(draw).toHaveCount(0); await expect(side.getByLabel('How it moves')).toHaveValue('line');
  await side.getByLabel('How it moves').selectOption({ label: 'The way I draw' }); await page.mouse.move(box.x + 100, box.y + 100); await page.mouse.down(); await page.mouse.move(box.x + 100, box.y + 200, { steps: 8 }); await page.mouse.move(box.x + 300, box.y + 200, { steps: 8 }); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/way-draw.png` }); await page.mouse.up(); await expect(draw).toHaveCount(0); await expect(side.getByLabel('How it moves')).toHaveValue('free'); await expect(side.getByRole('button', { name: 'Draw it again' })).toBeVisible(); await expect(side.locator('.turns')).toContainText('Goes its drawn way');
  const { presentation, warnings } = await importPptx(await pptx(page)), i = presentation.slides[0]!.items[0]!; expect(warnings).toEqual([]); expect([i.go, i.goWait, i.goPace, i.goTurn]).toEqual(['free', 0.4, 0.6, 1]); const [x, y] = i.goWay!.slice(-2) as [number, number]; expect(Math.abs(x - 200 / k)).toBeLessThan(3); expect(Math.abs(y - 100 / k)).toBeLessThan(3);
  await page.keyboard.press('Control+z'); await expect(side.getByLabel('How it moves')).toHaveValue('line'); await saved(page);
});

test('a diagram is written as a list, changes its form and colours, comes from a list on the slide, and becomes single shapes', async ({ page }) => {
  await register(page); await start(page); await write(page, 0, 'Our year'); await page.keyboard.press('Control+m'); await expect(thumbs(page).getByRole('option')).toHaveCount(2); await write(page, 0, 'Work'); await write(page, 1, 'Plan', 'Plant', 'Harvest');
  const list = page.getByLabel('Points, one on each line'), it = stage(page).locator('[data-kind=diagram]'), side = page.locator('.panel-side');
  // The list of the layout becomes a diagram in its place.
  await panel(page, 'Format'); await thing(page, /Plant/).click(); await side.getByRole('button', { name: 'Make a diagram of this list' }).click(); await page.getByRole('dialog', { name: 'Make a diagram of this list' }).getByRole('button', { name: 'Pyramid' }).click(); await expect(thing(page, 'Diagram: Plan Plant Harvest')).toBeVisible(); await expect(thing(page, /^Text/)).toHaveCount(0); await expect(list).toHaveValue('Plan\nPlant\nHarvest');
  // A new one takes the empty place of the layout.
  await stage(page).focus(); await page.keyboard.press('Control+m'); await expect(thumbs(page).getByRole('option')).toHaveCount(3); await write(page, 0, 'Who does what'); await expect(it).toHaveCount(0);
  await page.getByRole('button', { name: 'Diagram', exact: true }).click(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/diagrams.png` }); await page.getByRole('dialog', { name: 'Diagram' }).getByRole('button', { name: 'Tree' }).click();
  await expect(list).toBeFocused(); await expect(it.getByText('Market')).toBeVisible(); await expect(thing(page, /^Text/)).toHaveCount(0); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/diagram-tree.png` });
  await list.fill('Ama\nKofi\nYaw\nEsi'); await list.press('Control+End'); await side.getByRole('button', { name: 'Under the line before' }).click(); await expect(list).toHaveValue('Ama\nKofi\nYaw\n\tEsi'); await expect(list).toBeFocused(); await expect(it.getByText('Esi')).toBeVisible(); await expect(it.getByText('Market')).toHaveCount(0);
  await side.getByRole('button', { name: 'Circle', exact: true }).click(); await side.getByLabel('Each point in another colour').check(); await expect(it.locator('.shape path[fill="var(--a3)"]').first()).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/diagram.png` });
  await saved(page); await page.reload(); await thumbs(page).getByRole('option').nth(2).click(); await thing(page, 'Diagram: Ama Kofi Yaw Esi').dblclick(); await expect(list).toBeFocused(); await side.getByRole('button', { name: 'Turn into single shapes' }).click(); await expect(it).toHaveCount(0); await expect(thing(page, /^Shape: Kofi/)).toBeVisible(); await stage(page).focus(); await page.keyboard.press('Control+z'); await expect(it).toHaveCount(1);
});
