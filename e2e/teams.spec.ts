import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test, type Browser, type Page } from '@playwright/test';

const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg==', 'base64');
async function person(browser: Browser, name: string, options: Parameters<Browser['newContext']>[0] = {}) {
  const context = await browser.newContext(options), page = await context.newPage(), email = `${name.split(' ')[0]!.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@example.org`;
  await page.goto('/'); await page.getByRole('button', { name: 'Create an account' }).click(); await page.getByLabel('Your name').fill(name); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill('a long password 1'); await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'Blank spreadsheet' })).toBeVisible(); return { page, email, context };
}
const pick = async (page: Page, field: string, email: string) => { await page.getByRole('textbox', { name: field }).fill(email); await page.getByRole('list', { name: 'People' }).getByRole('button').first().click(); };
const say = async (page: Page, words: string, box = 'Write a message') => { const b = page.getByRole('textbox', { name: box }); await b.fill(words); if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) await page.getByRole('form', { name: box }).getByRole('button', { name: 'Send', exact: true }).click(); else await b.press('Enter'); if (box !== 'Write an answer') await expect(b).toHaveValue(''); };
const startChat = async (page: Page, ...emails: string[]) => { await page.goto('/teams'); await page.getByRole('button', { name: 'New', exact: true }).click(); await page.getByRole('menuitem', { name: 'Chat or group' }).click(); for (const e of emails) await pick(page, 'Who do you want to talk with?', e); await page.getByRole('button', { name: /^Start the/ }).click(); };
const said = (page: Page, words: string) => page.locator('.message').filter({ hasText: words });

test('two people talk: live, with answers, reactions, changes and a line for what is new', async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng')]);
  await startChat(a.page, b.email); await say(a.page, 'The *rice* has arrived.'); await say(a.page, 'Can you come at ten?');
  // Kofi is on the home screen and is told there.
  await expect(b.page.getByText('Ama Mensah: Can you come at ten?')).toBeVisible(); await expect(b.page.getByRole('link', { name: 'Teams 2 new' })).toBeVisible();
  await b.page.getByRole('button', { name: 'Open', exact: true }).click(); await expect(said(b.page, 'The rice has arrived.').locator('strong')).toHaveText('rice'); await expect(b.page.getByText('New', { exact: true }).last()).toBeVisible();
  await expect(a.page.getByText('Seen', { exact: true })).toBeVisible(); await expect(a.page.getByRole('main').or(a.page.locator('.talk-bar')).getByText('Online').first()).toBeVisible();
  await b.page.getByRole('textbox', { name: 'Write a message' }).pressSequentially('Yes'); await expect(a.page.getByText('Kofi Boateng is writing…')).toBeVisible(); await b.page.keyboard.press('Escape');
  await said(b.page, 'Can you come').hover(); await b.page.getByRole('toolbar').getByRole('button', { name: 'Answer', exact: true }).click(); await say(b.page, 'Yes, with the truck'); await expect(said(a.page, 'Yes, with the truck').locator('.quoted')).toContainText('Can you come at ten?');
  await said(a.page, 'with the truck').hover(); await a.page.getByRole('button', { name: 'Answer with 👍' }).click(); await expect(b.page.getByRole('button', { name: '👍 1 from Ama Mensah' })).toBeVisible();
  // Changing and deleting.
  await said(a.page, 'rice has arrived').hover(); await a.page.getByRole('toolbar').getByRole('button', { name: 'More', exact: true }).click(); await a.page.getByRole('menuitem', { name: 'Change' }).click(); await a.page.getByRole('textbox', { name: 'Change your message' }).fill('The beans have arrived.'); await a.page.keyboard.press('Enter'); await expect(said(b.page, 'The beans have arrived.')).toContainText('changed');
  await said(a.page, 'beans have').hover(); await a.page.getByRole('toolbar').getByRole('button', { name: 'More', exact: true }).click(); await a.page.getByRole('menuitem', { name: 'Delete' }).click(); await a.page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click(); await expect(b.page.getByText('This message was deleted').first()).toBeVisible(); await expect(b.page.getByText('beans')).toHaveCount(0);
  // Found by its words.
  await b.page.getByRole('searchbox', { name: 'Search messages' }).fill('truck'); await b.page.getByRole('main').getByRole('button', { name: /with the truck/ }).click(); await expect(said(b.page, 'Yes, with the truck')).toHaveAttribute('data-lit', 'true');
  await a.context.close(); await b.context.close();
});

test('messages can be read and written without a connection, and go out once when it returns', async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng')]);
  await startChat(a.page, b.email); await say(a.page, 'Hello Kofi'); await b.page.goto('/teams'); await b.page.getByRole('link', { name: /Ama Mensah/ }).click(); await expect(said(b.page, 'Hello Kofi')).toBeVisible();
  await b.page.evaluate(() => navigator.serviceWorker.ready); await b.page.waitForFunction(() => !!navigator.serviceWorker.controller); await b.context.setOffline(true);
  await say(b.page, 'Written on the bus'); await expect(b.page.getByText('Will be sent when you are online')).toBeVisible(); await say(a.page, 'Are you there?');
  await b.page.reload(); await expect(said(b.page, 'Hello Kofi')).toBeVisible(); await expect(said(b.page, 'Written on the bus')).toBeVisible();
  await b.context.setOffline(false); await expect(said(a.page, 'Written on the bus')).toHaveCount(1, { timeout: 20_000 }); await expect(said(b.page, 'Are you there?')).toBeVisible(); await expect(said(b.page, 'Written on the bus')).toHaveCount(1); await expect(b.page.getByText('Will be sent when you are online')).toHaveCount(0);
  await a.context.close(); await b.context.close();
});

test('a team: posts with answers, mentions, a closed channel, and files that open only for its people', async ({ browser }) => {
  const [a, b, c] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng'), person(browser, 'Esi Owusu')]);
  await a.page.goto('/teams'); await a.page.getByRole('button', { name: 'New team' }).click(); await a.page.getByLabel('Name of the team').fill('Harvest'); await pick(a.page, 'People', b.email); await pick(a.page, 'People', c.email); await a.page.getByRole('button', { name: 'Make the team' }).click();
  const post = a.page.getByRole('textbox', { name: 'Start a new post' }); await post.pressSequentially('Who drives, @Ko'); await expect(a.page.getByRole('option', { name: /Kofi Boateng/ })).toBeVisible(); await post.press('Enter'); await expect(post).toHaveValue('Who drives, @Kofi Boateng '); await post.press('Enter');
  await b.page.goto('/teams'); await expect(b.page.getByRole('link', { name: /General.*1 new/ })).toBeVisible(); await b.page.getByRole('link', { name: /Activity/ }).click(); await b.page.getByRole('main').getByRole('button', { name: /Who drives/ }).click(); await expect(said(b.page, 'Who drives')).toHaveAttribute('data-called', 'true');
  await b.page.getByRole('button', { name: 'Answer', exact: true }).last().click(); await say(b.page, 'I do', 'Write an answer'); await expect(a.page.getByRole('list', { name: 'Answers' })).toContainText('I do');
  // A channel for two of the three, with a picture and a document from Baobab that both may change.
  await a.page.getByRole('button', { name: 'Team Harvest' }).click(); await a.page.getByRole('menuitem', { name: 'New channel' }).click(); await a.page.getByLabel('Name of the channel').fill('Money'); await a.page.getByLabel('Only for chosen people').check(); await pick(a.page, 'Who may see it?', 'Kofi'); await a.page.getByRole('button', { name: 'Make the channel' }).click();
  await expect(b.page.getByRole('link', { name: 'Money' })).toBeVisible(); await expect(c.page.getByRole('link', { name: 'Money' })).toHaveCount(0);
  await a.page.getByRole('button', { name: 'Send a file or a poll' }).click(); const [chooser] = await Promise.all([a.page.waitForEvent('filechooser'), a.page.getByRole('menuitem', { name: 'From this device' }).click()]); await chooser.setFiles([{ name: 'field.png', mimeType: 'image/png', buffer: dot }, { name: 'costs.txt', mimeType: 'text/plain', buffer: Buffer.from('Seed 40') }]);
  await expect(a.page.getByRole('list', { name: 'Files to send' }).getByRole('listitem')).toHaveCount(2); await say(a.page, 'The costs', 'Start a new post');
  await b.page.getByRole('link', { name: 'Money' }).click(); await expect(b.page.getByRole('img', { name: 'field.png' })).toBeVisible({ timeout: 15_000 }); const card = b.page.getByRole('link', { name: /costs\.txt/ }), address = await card.getAttribute('href'); await card.click(); await expect(b.page.getByText('Seed 40')).toBeVisible();
  await c.page.goto(address!); await expect(c.page.getByText('Seed 40')).toHaveCount(0); await expect(c.page.getByText(/not found|no access|not here|not available/i).first()).toBeVisible();
  // Out of the team: no messages, no files.
  await a.page.getByRole('button', { name: 'Team Harvest' }).click(); await a.page.getByRole('menuitem', { name: 'People and settings' }).click(); await a.page.getByRole('button', { name: 'Remove Kofi Boateng' }).click(); await expect(a.page.getByLabel('What Kofi Boateng is in the team')).toHaveCount(0); await a.page.getByRole('button', { name: 'Done' }).click();
  await b.page.goto('/teams'); await expect(b.page.getByText('A team has its own channels for its subjects.')).toBeVisible(); expect((await b.context.request.get(`/api/files/${address!.split('/').pop()}`)).status()).toBe(404);
  await Promise.all([a, b, c].map((x) => x.context.close()));
});

test('a document is sent in a chat from the Share window, and opens there for changing', async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng')]);
  await startChat(a.page, b.email); await say(a.page, 'I am writing the letter'); await a.page.goto('/'); await a.page.getByRole('button', { name: 'Blank document' }).click(); await a.page.getByRole('textbox', { name: 'Document text' }).fill('Dear friends'); await expect(a.page.locator('.saved')).toHaveText('Saved');
  await a.page.getByRole('button', { name: 'Share', exact: true }).click(); await a.page.getByRole('button', { name: 'Send in a chat' }).click(); await a.page.getByLabel('People there can').selectOption('editor'); await a.page.getByRole('list', { name: 'Chats' }).getByRole('button', { name: /Kofi/ }).click(); await expect(a.page.getByText('Open to the people of these chats: Kofi Boateng')).toBeVisible();
  await b.page.goto('/teams'); await b.page.getByRole('link', { name: /Ama Mensah/ }).click(); await b.page.locator('a.file-card').click(); const text = b.page.getByRole('textbox', { name: 'Document text' }); await expect(text).toHaveText('Dear friends'); await text.press('Control+End'); await text.pressSequentially(' of the farm'); await expect(a.page.getByRole('textbox', { name: 'Document text', includeHidden: true })).toContainText('Dear friends of the farm');
  await a.context.close(); await b.context.close();
});

const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
async function scan(page: Page, screen: string) {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/teams-${screen}.png` });
  await page.evaluate(axe); const found = await page.evaluate(async () => (await (window as unknown as { axe: { run(d: Document, o: object): Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)); expect(found, screen).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${screen} fits`).toBe(true);
}
test('a status is seen by others and keeps notices away, and a message waits for its time', async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng')]); await startChat(a.page, b.email); await say(a.page, 'Hello Kofi'); await b.page.goto('/teams'); await b.page.getByRole('link', { name: /Ama Mensah/ }).click(); await expect(a.page.locator('.talk-bar').getByText('Online')).toBeVisible();
  await b.page.getByRole('button', { name: 'My status: Free to talk' }).click(); await b.page.getByRole('radio', { name: 'Do not disturb' }).check(); await b.page.getByLabel('In a few words').fill('Writing the report'); await b.page.getByLabel('For how long').selectOption('hour'); await scan(b.page, 'status'); await b.page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(b.page.getByRole('button', { name: 'My status: Do not disturb' })).toBeVisible(); await expect(a.page.locator('.talk-bar').getByText('Do not disturb · Writing the report')).toBeVisible();
  await b.page.goto('/'); await say(a.page, 'Are you there?'); await expect(b.page.getByRole('link', { name: 'Teams 1 new' })).toBeVisible(); await expect(b.page.getByText('Ama Mensah: Are you there?')).toHaveCount(0);
  // Planned: it waits, can be changed, and is sent.
  const box = a.page.getByRole('textbox', { name: 'Write a message' }); await box.fill('Good morning!'); await a.page.getByRole('button', { name: 'Send later' }).click(); await a.page.getByRole('menuitem', { name: 'Tomorrow morning' }).click(); await expect(box).toHaveValue(''); await expect(a.page.getByText('One message will be sent')).toBeVisible(); await a.page.reload(); await a.page.getByRole('button', { name: 'Show', exact: true }).click();
  const dialog = a.page.getByRole('dialog', { name: 'Planned messages' }); await dialog.getByLabel('Message').fill('Good morning, Kofi!'); await scan(a.page, 'planned'); await dialog.getByRole('button', { name: 'Save' }).click(); await dialog.getByRole('button', { name: 'Send now' }).click(); await expect(dialog.getByText('Nothing is planned here.')).toBeVisible(); await dialog.getByRole('button', { name: 'Close' }).click(); await expect(said(a.page, 'Good morning, Kofi!')).toBeVisible(); await expect(b.page.getByRole('link', { name: 'Teams 2 new' })).toBeVisible();
  await b.page.goto('/teams'); await b.page.getByRole('button', { name: 'My status: Do not disturb' }).click(); await b.page.getByRole('button', { name: 'Take it away' }).click(); await expect(a.page.locator('.talk-bar').getByText('Online', { exact: true })).toBeVisible();
  await a.context.close(); await b.context.close();
});
test('a poll is asked, answered and ended, and a pinned message stays at the top', async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, 'Ama Mensah', { viewport: { width: 1000, height: 700 } }), person(browser, 'Kofi Boateng', { viewport: { width: 380, height: 760 }, colorScheme: 'dark' })]); await startChat(a.page, b.email); await say(a.page, 'The meeting is at the *school*.');
  await a.page.getByRole('button', { name: 'Send a file or a poll' }).click(); await a.page.getByRole('menuitem', { name: 'Poll' }).click(); await a.page.getByLabel('Question').fill('Which day?'); await a.page.getByLabel('Choice 1', { exact: true }).fill('Monday'); await a.page.getByLabel('Choice 2', { exact: true }).fill('Friday'); await a.page.getByLabel('Choice 3', { exact: true }).fill('Friday'); await a.page.getByRole('dialog').getByRole('button', { name: 'Send' }).click(); await expect(a.page.getByText('Two choices are the same.')).toBeVisible(); await scan(a.page, 'new-poll');
  await a.page.getByRole('button', { name: 'Take choice 3 away' }).click(); await a.page.getByRole('dialog').getByRole('button', { name: 'Send' }).click(); await a.page.getByRole('button', { name: /^Monday/ }).click(); await expect(a.page.getByText('1 person has chosen.')).toBeVisible();
  await b.page.goto('/teams'); await b.page.getByRole('link', { name: /Ama Mensah/ }).click(); await b.page.getByRole('button', { name: /^Friday/ }).click(); await expect(a.page.getByRole('button', { name: 'Friday 1 from Kofi Boateng' })).toBeVisible(); await b.page.getByRole('button', { name: /^Monday/ }).click(); await expect(a.page.getByRole('button', { name: /^Monday 2 from/ })).toBeVisible(); await expect(a.page.getByRole('button', { name: 'Friday 0' })).toBeVisible();
  await said(a.page, 'at the school').hover(); await a.page.getByRole('toolbar').getByRole('button', { name: 'More', exact: true }).click(); await a.page.getByRole('menuitem', { name: 'Pin to the top' }).click(); const top = b.page.getByRole('region', { name: 'Pinned messages' }); await expect(top).toContainText('The meeting is at the school.'); await scan(b.page, 'poll-phone-dark'); await scan(a.page, 'poll');
  await a.page.getByRole('button', { name: 'End the poll' }).click(); await expect(b.page.getByText('This poll has ended. 2 people have chosen.')).toBeVisible(); await expect(b.page.getByRole('button', { name: /^Friday/ })).toBeDisabled(); await top.getByRole('button', { name: /Ama Mensah/ }).click(); await expect(said(b.page, 'at the school')).toHaveAttribute('data-lit', 'true'); await top.getByRole('button', { name: 'Take it off the top' }).click(); await expect(a.page.getByRole('region', { name: 'Pinned messages' })).toHaveCount(0); await a.context.close(); await b.context.close();
});
for (const [name, viewport, colorScheme] of [['desktop', { width: 1360, height: 850 }, 'light'], ['desktop-dark', { width: 1360, height: 850 }, 'dark'], ['phone', { width: 380, height: 760 }, 'light']] as const) test(`accessibility rules in Teams: ${name}`, async ({ browser }) => {
  const options = { viewport, colorScheme, hasTouch: name === 'phone', reducedMotion: 'reduce' as const }, [a, b] = await Promise.all([person(browser, 'Ama Mensah', options), person(browser, 'Kofi Boateng')]), p = a.page;
  await startChat(p, b.email); await scan(p, `${name}-empty`); await say(p, 'Prices:\n- *rice* `32`\n> as before\nhttps://example.org'); await say(p, '👍'); if (name === 'phone') await said(p, 'Prices').tap(); else await said(p, 'Prices').hover(); await p.getByRole('button', { name: 'Answer with ❤️' }).click(); await expect(p.getByRole('button', { name: '❤️ 1 from You' })).toBeVisible(); await scan(p, `${name}-chat`);
  await p.getByRole('button', { name: 'Picture signs', exact: true }).click(); await scan(p, `${name}-signs`); await p.getByRole('button', { name: 'happy', exact: false }).first().click(); await p.getByRole('textbox', { name: 'Write a message' }).fill(''); await p.getByRole('button', { name: 'Files', exact: true }).click(); await expect(p.getByText('No files have been sent here yet.')).toBeVisible(); await scan(p, `${name}-files`); await p.getByRole('button', { name: 'Close' }).click();
  if (name === 'phone') await p.getByRole('button', { name: 'All chats' }).click(); await scan(p, `${name}-list`); await p.getByRole('button', { name: 'New', exact: true }).click(); await p.getByRole('menuitem', { name: 'Team' }).click(); await p.getByLabel('Name of the team').fill('Harvest'); await pick(p, 'People', b.email); await scan(p, `${name}-new-team`); await p.getByRole('button', { name: 'Make the team' }).click();
  await say(p, 'Welcome everyone', 'Start a new post'); await p.getByRole('button', { name: 'Answer', exact: true }).last().click(); await scan(p, `${name}-channel`); await p.getByRole('button', { name: 'People', exact: true }).click(); await scan(p, `${name}-people`); await p.getByRole('button', { name: 'Close' }).click(); if (name === 'phone') await p.getByRole('button', { name: 'All chats' }).click();
  await p.getByRole('button', { name: 'Team Harvest' }).click(); await p.getByRole('menuitem', { name: 'People and settings' }).click(); await scan(p, `${name}-manage`); await p.keyboard.press('Escape'); await p.getByRole('link', { name: /Activity/ }).click(); await scan(p, `${name}-activity`); await a.context.close(); await b.context.close();
});
