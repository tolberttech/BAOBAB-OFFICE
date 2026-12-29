import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Rules of WCAG 2.2 level A and AA that a program can check. Passing them is a floor, not proof that the screens are easy to use. */
async function scan(page: Page, screen: string) {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${screen}.png` });
  await page.evaluate(axe);
  const found = await page.evaluate(async () => {
    const { violations } = await (window as unknown as { axe: { run(d: Document, o: object): Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] });
    // While writing, the arrow keys move the caret and the table scrolls with it. axe cannot know that, and a table that took focus would take it from the text.
    const caret = (id: string, target: string) => id === 'scrollable-region-focusable' && document.querySelector(target)?.closest('[contenteditable=true]');
    // The initials on the account button are a picture hidden from screen readers; this experimental rule reads them as the button's words.
    const initials = (id: string, target: string) => id === 'label-content-name-mismatch' && document.querySelector(`${target} > .avatar[aria-hidden]`);
    // axe reads paragraphs that stand under each other as one word. The words must be in the name, whatever the spaces between them.
    const glued = (id: string, target: string) => id === 'label-content-name-mismatch' && (() => { const e = document.querySelector(target), bare = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toLowerCase(); return !!e && !!bare(e.textContent) && bare(e.getAttribute('aria-label')).includes(bare(e.textContent)); })();
    // The number of a row that is half scrolled away: axe compares it with what is drawn past the edge.
    const cut = (id: string, target: string) => id === 'color-contrast' && target.startsWith('.head') && (() => { const e = document.querySelector(target)?.getBoundingClientRect(), g = document.querySelector('.glass')?.getBoundingClientRect(); return !!e && !!g && e.bottom > g.bottom; })();
    // An event that is scrolled away under the days at the top. Moving to it brings it into view.
    const away = (id: string, target: string) => id === 'target-size' && (() => { const e = document.querySelector(target)?.closest('.cal-grid') && document.querySelector(target)!.getBoundingClientRect(), g = document.querySelector('.cal-top')?.getBoundingClientRect(); return !!e && !!g && e.top < g.bottom; })();
    return violations.map((v) => ({ ...v, nodes: v.nodes.filter((n) => !caret(v.id, n.target.join(' ')) && !initials(v.id, n.target.join(' ')) && !glued(v.id, n.target.join(' ')) && !cut(v.id, n.target.join(' ')) && !away(v.id, n.target.join(' '))) })).filter((v) => v.nodes.length).map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  });
  expect(found, screen).toEqual([]);
}

/** Nothing sticks out of a panel, also on a computer whose letters are wider than here. */
async function fits(page: Page, what = 'panel') {
  const out = () => page.locator('.panel-side').evaluate((e) => (e.scrollWidth <= e.clientWidth ? [] : [...e.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > e.getBoundingClientRect().left + e.clientWidth).map((x) => `${x.tagName} ${x.textContent!.slice(0, 40)}`)));
  expect(await out(), what).toEqual([]); const wide = await page.addStyleTag({ content: '.panel-side * { letter-spacing: .06em; }' }); expect(await out(), `${what} with wide letters`).toEqual([]); await wide.evaluate((e) => (e as HTMLElement).remove());
}
/** A new person on the home screen. The tour is cut into parts that run beside each other, so that each stays short. */
async function enter(browser: Browser, name: string, viewport: { width: number; height: number }, colorScheme: 'light' | 'dark', signIn = false) {
  const context = await browser.newContext({ viewport, colorScheme, reducedMotion: 'reduce' }), page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  if (signIn) await scan(page, `${name}-sign-in`);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill('Ama Mensah');
  await page.getByLabel('Email').fill(`ama-${crypto.randomUUID().slice(0, 8)}@example.org`);
  await page.getByLabel('Password').fill('a long password 1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'Blank document' })).toBeVisible(); return { page, context };
}

for (const [name, viewport, colorScheme] of [['desktop', { width: 1360, height: 850 }, 'light'], ['desktop-dark', { width: 1360, height: 850 }, 'dark'], ['phone', { width: 380, height: 760 }, 'light']] as const) {
  test(`accessibility rules, Writer and Home: ${name}`, async ({ browser }) => {
    const { page, context } = await enter(browser, name, viewport, colorScheme, true);
    await page.getByRole('button', { name: 'Project proposal' }).click();
    const text = page.getByRole('textbox', { name: 'Document text' });
    await text.getByText('[Explain the problem').click({ clickCount: 3 });
    await page.keyboard.press('Control+Alt+m');
    await page.getByPlaceholder('Comment', { exact: false }).first().fill('Say how many families.');
    await page.getByRole('button', { name: 'Comment', exact: true }).last().click();
    await expect(page.getByText('Say how many families.')).toBeVisible();
    await expect(page.locator('.saved')).toHaveText('Saved');
    // Nothing in the side panel may be cut off.
    await fits(page);
    await scan(page, `${name}-writer`);
    await page.getByRole('button', { name: 'Changes', exact: true }).click(); await page.getByLabel('Track changes').check(); await text.getByText('[Explain the problem').click({ clickCount: 3 }); await page.keyboard.type('Families walk four hours for water.');
    await expect(page.locator('.changes li').first()).toBeVisible(); await scan(page, `${name}-changes`); await page.keyboard.press('Control+/'); await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible(); await scan(page, `${name}-keys`); await page.keyboard.press('Escape'); await page.getByLabel('Track changes').uncheck(); await expect(page.locator('.saved')).toHaveText('Saved');
    const insert = async (item: string) => { await page.getByRole('button', { name: 'Insert', exact: true }).click(); await page.getByRole('menuitem', { name: item }).click(); };
    await insert('Mail merge, labels, envelopes…'); await page.getByLabel('Name of a field').fill('First name'); await page.getByRole('button', { name: 'Add field' }).click(); await scan(page, `${name}-merge`);
    await page.getByRole('button', { name: 'Labels and envelopes…' }).click(); await page.getByLabel('On each label').fill('Library'); await page.getByLabel('Sheet of labels').selectOption('own'); await scan(page, `${name}-labels`); await page.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click();
    await insert('Source or bibliography…'); await page.getByRole('button', { name: 'New source' }).click(); await page.getByLabel('Authors').fill('Mensah, Ama'); await page.getByLabel('Title').fill('Markets'); await scan(page, `${name}-source`); await page.getByRole('button', { name: 'Save' }).click(); await page.getByRole('button', { name: 'Cite' }).click(); await scan(page, `${name}-sources`);
    await insert('Chart…'); await expect(page.locator('.chart-shown svg')).toBeVisible(); await scan(page, `${name}-chart`); await page.getByRole('dialog').getByRole('button', { name: 'Insert', exact: true }).click(); await expect(page.locator('.charted svg')).toBeVisible(); await scan(page, `${name}-charted`); await page.keyboard.press('Control+z'); await expect(page.locator('.charted')).toHaveCount(0);
    await insert('Text box'); await page.keyboard.type('Beside the text'); await page.getByRole('button', { name: 'Text box' }).click(); await page.getByRole('dialog', { name: 'Text box' }).getByRole('button', { name: 'Red' }).click(); await scan(page, `${name}-text-box`); await page.getByRole('dialog', { name: 'Text box' }).getByRole('button', { name: 'Delete box' }).click(); await expect(page.locator('.text-box')).toHaveCount(0);
    await insert('Equation…'); await page.getByLabel('Equation as text').fill('x^2'); await scan(page, `${name}-equation`); await page.getByRole('dialog').getByRole('button', { name: 'Insert', exact: true }).click(); await insert('Form field…'); await page.getByText('Choice', { exact: true }).click(); await scan(page, `${name}-field`); await page.getByRole('dialog').getByLabel('Name of the field').fill('Region'); await page.getByLabel('Choices, one on each line').fill('North\nSouth'); await page.getByRole('dialog').getByRole('button', { name: 'Insert', exact: true }).click(); await insert('Lock all but the form fields'); await scan(page, `${name}-form`); await page.getByRole('button', { name: 'Change the form' }).click(); await insert('Part with its own page setup'); await scan(page, `${name}-part`); await insert('Symbol…'); await scan(page, `${name}-symbols`); await page.getByRole('button', { name: 'Done' }).click(); await expect(page.locator('.saved')).toHaveText('Saved');
    await page.getByRole('button', { name: 'Home' }).click();
    await expect(page.getByRole('link', { name: /Project proposal/ })).toBeVisible();
    await expect(page.getByText('waiting to reach the server')).toHaveCount(0);
    await scan(page, `${name}-home`);
    await context.close();
  });
  test(`accessibility rules, Sheets: ${name}`, async ({ browser }) => {
    const { page, context } = await enter(browser, name, viewport, colorScheme);
    await page.getByRole('button', { name: 'Monthly budget' }).click();
    await expect(page.locator('#cell-0-0')).toBeVisible(); await expect(page.locator('.saved')).toHaveText('Saved');
    await scan(page, `${name}-sheets`);
    for (const panel of ['Chart', 'Comments', 'Colour rules', 'Functions', 'Pivot table', 'Tables', 'Pictures']) { await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: panel }).click(); if (panel === 'Chart') { await page.locator('.sheet-area .grid').evaluate((g) => g.scrollTo(600, 0)); await page.getByRole('button', { name: /Change the chart/ }).focus(); await page.keyboard.press('Enter'); } if (panel === 'Comments') await page.getByRole('button', { name: /^Comment on/ }).click(); if (panel === 'Pivot table') { await scan(page, `${name}-no-pivot`); await page.getByRole('button', { name: 'Make a pivot table' }).click(); await expect(page.locator('.pivot')).toBeVisible(); await page.getByLabel('Add to Filter buttons').selectOption({ index: 1 }); await expect(page.locator('.slicer')).toBeVisible(); await page.locator('.slicer-items button').first().click(); } if (panel === 'Colour rules') expect((await page.locator('.rules li').first().boundingBox())!.height).toBeLessThan(70); await scan(page, `${name}-sheets-${panel}`); }
    await page.getByRole('complementary').getByRole('button', { name: 'Close' }).click();
    // A timeline, with a month chosen.
    await page.getByRole('button', { name: 'Add a sheet', exact: true }).click(); await page.locator('.grid-focus').evaluate((el) => { const d = new DataTransfer(); d.setData('text/plain', 'Date\tSales\n2026-01-10\t5\n2026-02-05\t7\n2026-04-05\t9'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Pivot table' }).click(); await page.getByRole('button', { name: 'Make a pivot table' }).click(); await page.getByLabel('Add to Filter buttons').selectOption({ label: 'Date (timeline)' }); await page.locator('.timeline').getByRole('button', { name: 'Feb 2026' }).click(); await scan(page, `${name}-timeline`); await page.getByRole('complementary').getByRole('button', { name: 'Close' }).click();
    for (const [menu, item] of [['Data tools', 'What may be typed here'], ['Data tools', 'Remove duplicates'], ['Data tools', 'Split text'], ['Data tools', 'Find the right number'], ['More tools', 'Link']] as const) { await page.getByRole('button', { name: menu, exact: true }).click(); await page.getByRole('menuitem', { name: item }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await scan(page, `${name}-sheets-${item}`); await page.keyboard.press('Escape'); }
    // Escape and Tab lead out of the cells, so nobody is caught there without a mouse.
    await page.getByRole('grid').focus(); await page.keyboard.press('Escape'); await page.keyboard.press('Tab'); expect(await page.evaluate(() => document.activeElement?.getAttribute('role'))).not.toBe('grid');
    await context.close();
  });
  test(`accessibility rules, Slides: ${name}`, async ({ browser }) => {
    const { page, context } = await enter(browser, name, viewport, colorScheme);
    await page.getByRole('button', { name: 'Business pitch' }).click(); const stage = page.getByRole('listbox', { name: /^Things on the slide/ }); await expect(stage.getByRole('option').first()).toBeVisible(); await expect(page.locator('.saved')).toHaveText('Saved');
    await scan(page, `${name}-slides`);
    await stage.getByRole('option').first().click(); for (const panel of ['Design', 'Format', 'Animation', 'Comments']) { await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: panel }).click(); await fits(page, panel); await scan(page, `${name}-slides-${panel.toLowerCase()}`); }
    await page.getByRole('button', { name: 'Sound and video' }).click(); const [film] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: /from this device/ }).click()]); await film.setFiles('e2e/files/film.webm'); await expect(page.locator('.media-panel video')).toBeVisible(); await fits(page); await scan(page, `${name}-slides-film`);
    await page.getByRole('button', { name: 'Diagram', exact: true }).click(); await scan(page, `${name}-slides-diagrams`); await page.getByRole('dialog', { name: 'Diagram' }).getByRole('button', { name: 'Timeline' }).click(); await expect(page.locator('.diagram-edit textarea')).toBeFocused(); await fits(page, 'diagram'); await scan(page, `${name}-slides-diagram`);
    await page.getByRole('button', { name: 'Sound and video' }).click(); await page.getByRole('menuitem', { name: 'Record your voice' }).click(); await scan(page, `${name}-slides-record`); await page.keyboard.press('Escape');
    await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Design' }).click(); await page.getByRole('button', { name: 'Change the master slides' }).click(); await page.getByRole('listbox', { name: 'Master slides' }).getByRole('option', { name: 'Two columns' }).click(); await fits(page, 'master slides'); await scan(page, `${name}-slides-masters`); await page.getByRole('button', { name: 'Back to the slides' }).click();
    await page.getByRole('complementary').getByRole('button', { name: 'Close' }).click(); await stage.focus(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('Tab'); expect(await page.evaluate(() => document.activeElement?.className)).not.toContain('canvas-focus');
    await page.getByRole('button', { name: 'Present', exact: true }).click(); await expect(page.getByRole('dialog', { name: 'Presentation' })).toBeVisible(); await scan(page, `${name}-show`); await page.keyboard.press('Escape'); await page.goto(`${page.url()}/speaker`); await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible(); await scan(page, `${name}-speaker`);
    await context.close();
  });
  test(`accessibility rules, Calendar: ${name}`, async ({ browser }) => {
    const { page, context } = await enter(browser, name, viewport, colorScheme), look = (view: string) => page.getByRole('group', { name: 'How to look at it' }).getByRole('button', { name: view, exact: true }).click(), small = name === 'phone'; await page.goto('/calendar'); if (small) { await page.getByRole('button', { name: 'Calendars', exact: true }).click(); await scan(page, `${name}-calendar-side`); }
    for (const words of ['Choir every day 9:00 at St Peter', 'Bank today 9:30', 'Harvest today', 'Party tomorrow 22:00-02:00', 'Budget tomorrow 14:00']) { if (small && !(await page.getByLabel('Write it in words').isVisible())) await page.getByRole('button', { name: 'Calendars', exact: true }).click(); await page.getByLabel('Write it in words').fill(words); if (words.startsWith('Choir')) await scan(page, `${name}-calendar-words`); await page.keyboard.press('Enter'); if (words.startsWith('Bank')) await page.getByRole('dialog').getByLabel('Repeats').selectOption('c'); if (words.startsWith('Bank')) await scan(page, `${name}-calendar-form`); await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.getByRole('dialog')).toBeHidden(); }
    for (const view of small ? ['Day', '3 days', 'Month', 'List'] : ['Day', 'Work week', 'Week', 'Month', 'List']) { await look(view); await scan(page, `${name}-calendar-${view.replace(' ', '-').toLowerCase()}`); }
    const other = await browser.newContext(), mail = `kofi-${crypto.randomUUID().slice(0, 8)}@example.org`; await other.request.post('/api/register', { data: { email: mail, name: 'Kofi', password: 'a long password 1' } }); await other.close(); if (small && !(await page.getByRole('button', { name: 'New event' }).first().isVisible())) await page.getByRole('button', { name: 'Calendars', exact: true }).click(); await page.getByRole('button', { name: 'New event' }).first().click(); await page.getByRole('textbox', { name: 'Guests' }).fill(mail); await page.getByRole('list', { name: 'People' }).getByRole('button').first().click(); await page.getByRole('button', { name: 'Find a time' }).click(); await expect(page.getByRole('group', { name: 'Good times' }).getByRole('button').first()).toBeVisible(); await expect(page.getByRole('group', { name: 'Good times' })).toBeInViewport(); await scan(page, `${name}-calendar-free`); await page.getByRole('button', { name: 'Cancel' }).click();
    await page.locator('main').getByRole('button', { name: /Choir/ }).first().click(); await scan(page, `${name}-calendar-card`); await page.getByRole('button', { name: 'Delete', exact: true }).click(); await scan(page, `${name}-calendar-which`); await page.keyboard.press('Escape'); if (small) await page.getByRole('button', { name: 'Calendars', exact: true }).click(); await page.getByRole('button', { name: 'Settings of My calendar' }).click(); await page.getByRole('button', { name: 'Make an address' }).click(); await expect(page.getByLabel('Secret address')).toBeVisible(); await scan(page, `${name}-calendar-settings`); await page.keyboard.press('Escape'); await page.goto('/'); await expect(page.getByRole('region', { name: 'Coming up' })).toBeVisible(); await scan(page, `${name}-home-soon`); await context.close();
  });
  test(`accessibility rules, Forms: ${name}`, async ({ browser }) => {
    const { page, context } = await enter(browser, name, viewport, colorScheme); await page.getByRole('button', { name: 'Class test' }).click(); await page.getByRole('button', { name: 'Edit question 2' }).click(); await page.getByRole('button', { name: 'Different ways on, by answer' }).click(); await scan(page, `${name}-forms-choice`);
    for (const kind of ['Grid', 'Ranking', 'Rating', 'Recommendation', 'Date or time', 'New part']) { await page.getByRole('button', { name: 'Add a question', exact: true }).click(); if (kind === 'Grid') await scan(page, `${name}-forms-kinds`); await page.getByRole('menuitem', { name: new RegExp(`^${kind}`) }).click(); await page.getByRole('textbox', { name: kind === 'New part' ? 'Title of this part' : 'Question', exact: true }).fill(`About ${kind}`); if (kind !== 'New part') await scan(page, `${name}-forms-${kind.split(' ')[0]}`); }
    await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Look and settings' }).click(); await scan(page, `${name}-forms-settings`); await page.getByRole('complementary').getByRole('button', { name: 'Close' }).click(); await page.getByRole('button', { name: 'Collect answers' }).click(); await page.getByRole('button', { name: 'Open for answers' }).click(); await page.getByLabel('Only people with a Baobab account').check(); await scan(page, `${name}-forms-collect`); await page.getByLabel('Everyone who has the address').check(); const url = new URL(await page.getByLabel('Address for people who answer').inputValue()).pathname, form = new URL(page.url()).pathname;
    await page.goto(url); await page.getByRole('button', { name: 'Next' }).click(); await scan(page, `${name}-forms-wrong`); await page.getByRole('textbox', { name: /Your name/ }).fill('Kofi'); await page.getByLabel('The Nile').check(); await page.getByLabel('11', { exact: true }).check(); await page.getByRole('textbox', { name: /12 × 12/ }).fill('144'); await page.getByRole('textbox', { name: /Explain/ }).fill('Sugar'); await page.getByRole('radio', { name: 'Statement 1: Agree' }).check(); await page.getByRole('radio', { name: '4 of 5' }).check({ force: true }); await page.getByRole('radio', { name: '9', exact: true }).check({ force: true }); await page.getByRole('button', { name: 'This order is right' }).click(); await scan(page, `${name}-forms-filled`); await page.getByRole('button', { name: 'Next' }).click(); await page.getByRole('button', { name: 'Send' }).click(); await expect(page.getByRole('heading', { name: 'Your answers have been sent' })).toBeVisible(); await scan(page, `${name}-forms-done`);
    await page.goto(form); await page.getByRole('button', { name: 'Answers (1)' }).click(); for (const view of ['Together', 'One by one', 'Table']) { await page.getByRole('button', { name: view, exact: true }).click(); await scan(page, `${name}-forms-${view.split(' ')[0]}`); } await context.close();
  });
  test(`accessibility rules, organisation: ${name}`, async ({ browser }) => {
    const { page, context } = await enter(browser, name, viewport, colorScheme); await page.goto('/organisation'); await scan(page, `${name}-org-start`); await page.getByLabel('Name of the organisation').fill('Baobab School'); await page.getByRole('button', { name: 'Start', exact: true }).click(); await expect(page.getByRole('heading', { name: '1 person' })).toBeVisible();
    await page.getByRole('button', { name: 'Invite people' }).click(); await scan(page, `${name}-org-invite`); await page.getByRole('button', { name: 'Make the link' }).click(); const link = await page.getByLabel('The link', { exact: true }).inputValue(); await scan(page, `${name}-org-link`); await page.getByRole('button', { name: 'Done' }).click();
    const other = await browser.newContext({ viewport, colorScheme }), b = await other.newPage(); await b.goto(link); await expect(b.getByText(/Baobab School invites you/)).toBeVisible(); await scan(b, `${name}-org-door`); await b.getByLabel('Your name').fill('Kofi Boateng'); await b.getByLabel('Email').fill(`kofi-${crypto.randomUUID()}@example.org`); await b.getByLabel('Password').fill('a long password 1'); await b.getByRole('button', { name: 'Create account' }).click(); await expect(b.getByRole('button', { name: 'Account' })).toBeVisible(); await b.goto('/organisation'); await expect(b.getByRole('heading', { name: '2 people' })).toBeVisible(); await scan(b, `${name}-org-member`);
    await page.reload(); await page.getByRole('button', { name: 'What to do with Kofi Boateng' }).click(); await scan(page, `${name}-org-menu`); await page.getByRole('menuitem', { name: 'Give a new password' }).click(); await scan(page, `${name}-org-sure`); await page.getByLabel('Your own password').fill('a long password 1'); await page.getByRole('button', { name: 'Make a new password' }).click(); await expect(page.locator('.org-given')).toBeVisible(); await scan(page, `${name}-org-given`); await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Rules', exact: true }).click(); await scan(page, `${name}-org-rules`); await page.getByRole('button', { name: 'Activity', exact: true }).click(); await expect(page.getByText('Started the organisation')).toBeVisible(); await scan(page, `${name}-org-log`); await context.close(); await other.close();
  });
  test(`accessibility rules, Drive and settings: ${name}`, async ({ browser }) => {
    const { page, context } = await enter(browser, name, viewport, colorScheme);
    await page.goto('/mine'); await page.getByRole('button', { name: 'New folder' }).click(); await page.getByLabel('Name', { exact: true }).fill('Contracts'); await scan(page, `${name}-new-folder`); await page.keyboard.press('Enter'); await expect(page.getByRole('link', { name: /Contracts/ })).toBeVisible();
    await page.getByRole('button', { name: 'Upload', exact: true }).click(); const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: 'Files' }).click()]); const d = await PDFDocument.create(), sheet = d.addPage(); sheet.drawText('Lease'); d.getForm().createTextField('Full name').addToPage(sheet, { x: 40, y: 500, width: 200, height: 20 }); await chooser.setFiles([{ name: 'Lease.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }]);
    await expect(page.locator('.notice')).toHaveCount(0); await page.getByLabel('Choose Contracts').check(); await scan(page, `${name}-drive`); await page.getByLabel('Choose Contracts').uncheck(); await page.getByRole('button', { name: 'Show as pictures' }).click(); await scan(page, `${name}-drive-grid`); await page.getByRole('button', { name: 'Show as a list' }).click();
    await page.getByRole('button', { name: 'More for Contracts' }).click(); await page.getByRole('menuitem', { name: 'Share' }).click(); await page.getByRole('button', { name: 'Make a link' }).click(); const link = await page.getByLabel('The link').inputValue(); await scan(page, `${name}-share`); await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('link', { name: /Lease/ }).click(); await expect(page.locator('.textLayer').getByText('Lease')).toBeVisible(); await scan(page, `${name}-pdf`); await page.getByRole('button', { name: 'Sign', exact: true }).click(); await scan(page, `${name}-sign`); await page.goto(link); await expect(page.getByText('This folder is empty.')).toBeVisible(); await scan(page, `${name}-visit`);
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings' }).or(page.getByRole('heading').first())).toBeVisible();
    await scan(page, `${name}-settings`);
    await context.close();
  });
}
