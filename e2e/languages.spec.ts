import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const words = JSON.parse(await readFile(new URL('../apps/web/src/lang/fr.json', import.meta.url), 'utf8')) as Record<string, string>;
/** The French of a sentence. A sentence that is not in the table is a mistake in the test. */
const fr = (s: string, values: Record<string, string> = {}) => { if (!words[s]) throw new Error(`No French for “${s}”`); return words[s].replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m); };
/** Nothing on the screen is still English, and nothing sticks out of its button or of the page: French is longer. */
async function french(page: Page, screen: string) {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fr-${screen}.png` });
  const found = await page.evaluate((words) => {
    const left = (s: string | null | undefined) => !!s && words[s.trim()] !== undefined && words[s.trim()] !== s.trim() && !Object.values(words).includes(s.trim()), out: string[] = [], seen = (e: Element) => e.checkVisibility() && !e.closest('[data-own], [contenteditable=true], .avatar');
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = walk.nextNode(); n; n = walk.nextNode()) if (seen(n.parentElement!) && left(n.textContent)) out.push(`text: ${n.textContent}`);
    for (const a of ['aria-label', 'title', 'placeholder', 'alt']) for (const e of document.querySelectorAll(`[${a}]`)) if (left(e.getAttribute(a))) out.push(`${a}: ${e.getAttribute(a)}`);
    for (const e of document.querySelectorAll('button, [role=tab], [role=menuitem], label, h1, h2, h3')) if (seen(e) && getComputedStyle(e).overflowX === 'visible' && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0) out.push(`sticks out: ${e.textContent!.slice(0, 60)}`);
    for (const e of document.querySelectorAll('button, a, input, select')) { const box = e.closest('aside, nav, dialog, header, [role=dialog], main'); if (!box || !seen(e) || e.closest('.sr')) continue; let p = e.parentElement; while (p && p !== box && !/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) p = p.parentElement; if (p === box && !/auto|scroll/.test(getComputedStyle(box).overflowX) && e.getBoundingClientRect().right > box.getBoundingClientRect().right + 1 && box.getBoundingClientRect().right > 0) out.push(`past the edge: ${e.textContent!.slice(0, 60)}`); }
    if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways'); return [...new Set(out)];
  }, words);
  expect.soft(found, screen).toEqual([]);
}
for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 380, height: 760 }]] as const) test(`everything is in French, on a ${name}`, async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport, locale: 'fr-CI', reducedMotion: 'reduce' }), page = await context.newPage(), wide = name === 'desktop', shot = (s: string) => french(page, `${name}-${s}`);
  // On some computers and phones the letters are a good deal wider than on others, so a wide kind is used here, or wide gaps where it is not there.
  await context.addInitScript(() => addEventListener('DOMContentLoaded', () => { const s = new CSSStyleSheet(); s.replaceSync(':root { font-family: "DejaVu Sans", Verdana, sans-serif !important; letter-spacing: .3px; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }));
  // The small browser of the tests falls over when it is asked for speech on the device; the full one answers.
  await context.addInitScript(() => { const K = (window as unknown as { webkitSpeechRecognition?: { available?: unknown } }).webkitSpeechRecognition; if (K) K.available = undefined; });
  /** Every panel at the side and every menu of a screen, one after the other. */
  const everyPanel = async (screen: string) => {
    const rail = page.locator('.rail button'), menus = page.locator('button[aria-expanded]:visible:enabled');
    for (let i = 0; i < await rail.count(); i++) { await rail.nth(i).click(); await shot(`${screen}-panel-${i}`); } if (await rail.count()) await rail.last().click();
    if (wide) for (let i = 0; i < await menus.count(); i++) { await menus.nth(i).click(); await shot(`${screen}-menu-${i}`); await page.keyboard.press('Escape'); }
  };
  await page.goto('/'); await expect(page.locator('html')).toHaveAttribute('lang', 'fr'); await expect(page.getByRole('heading', { name: fr('Sign in') })).toBeVisible(); await shot('sign-in');
  // What the server says is translated as well.
  await page.getByLabel(fr('Email')).fill('nobody@example.org'); await page.getByLabel(fr('Password')).fill('a long password 1'); await page.getByRole('button', { name: fr('Sign in'), exact: true }).click(); await expect(page.getByRole('alert')).toHaveText(fr('The email or password is not right.'));
  await page.getByRole('button', { name: fr('Create an account') }).click(); await page.getByLabel(fr('Your name')).fill('Awa Koné'); await page.getByLabel(fr('Email')).fill(`awa-${crypto.randomUUID().slice(0, 8)}@example.org`); await page.getByLabel(fr('Password')).fill('a long password 1'); await page.getByRole('button', { name: fr('Create account') }).click();
  await expect(page.getByRole('button', { name: fr('Blank document') })).toBeVisible(); await shot('home');
  await page.getByRole('button', { name: fr('Project proposal') }).click(); await expect(page.getByRole('textbox', { name: fr('Document text') })).toBeVisible(); await expect(page.locator('.saved')).toHaveText(fr('Saved')); await shot('writer');
  await everyPanel('writer'); await page.getByRole('textbox', { name: fr('Document text') }).locator('p').first().dblclick(); await page.keyboard.press('Alt+Shift+X'); await expect(page.getByRole('dialog').getByLabel(fr('As it is written in the index'))).toBeVisible(); await shot('index'); if (process.env.SHOTS && !wide) await page.screenshot({ path: `${process.env.SHOTS}/index5.png` }); await page.getByRole('button', { name: fr('Let Baobab suggest words…') }).click(); await shot('index-words'); await page.keyboard.press('Escape');
  await page.goto('/'); await page.getByRole('button', { name: fr('Monthly budget') }).click(); await expect(page.getByRole('grid')).toBeVisible(); await expect(page.locator('.saved')).toHaveText(fr('Saved')); await shot('sheets'); await everyPanel('sheets'); for (const x of ['Where this number comes from', 'Look for mistakes']) { await page.getByRole('button', { name: fr('More tools') }).click(); await page.getByRole('menuitem', { name: fr(x) }).click(); await expect(page.getByRole('complementary').getByText(fr(x === 'Look for mistakes' ? 'Baobab looks at all sheets for what often is a mistake. Not everything it finds is one.' : 'These formulas use it'))).toBeVisible(); await shot(x); } await page.getByRole('button', { name: fr('Data tools') }).click(); await page.getByRole('menuitem', { name: fr('Find the best result') }).click(); await page.getByRole('button', { name: fr('Add a limit') }).click(); await shot('best'); if (process.env.SHOTS && !wide) await page.screenshot({ path: `${process.env.SHOTS}/best-phone.png` }); await page.keyboard.press('Escape');
  { const tool = async (x: string) => { await page.getByRole('button', { name: fr('Data tools') }).click(); await page.getByRole('menuitem', { name: fr(x) }).click(); await expect(page.getByRole('dialog', { name: fr(x) }).or(page.getByRole('dialog', { name: fr('New scenario') }))).toBeVisible(); }, look = async (x: string) => { await shot(x); if (process.env.SHOTS && !wide) await page.screenshot({ path: `${process.env.SHOTS}/${x}-phone.png` }); }; await tool('Put sheets together'); await look('together'); await page.keyboard.press('Escape'); await tool('Try many numbers'); await page.getByRole('button', { name: fr('Change a second cell too') }).click(); await look('what-if'); await page.keyboard.press('Escape');
    await tool('Scenarios'); await page.getByLabel(fr('Name of the scenario')).fill('Bonne année'); await page.getByLabel(fr('Cells that change')).fill('B4:B5'); await look('new-scenario'); await page.getByRole('button', { name: fr('Save'), exact: true }).click(); await look('scenarios'); await page.getByRole('button', { name: fr('Compare'), exact: true }).click(); await look('compare'); await page.keyboard.press('Escape'); }
  await page.goto('/'); await page.getByRole('button', { name: fr('Lesson'), exact: true }).click(); await expect(page.locator('.saved')).toHaveText(fr('Saved')); await shot('slides'); await everyPanel('slides'); const some = async () => { await page.getByRole('button', { name: fr('Ways to present') }).click(); await page.getByRole('menuitem', { name: fr('Shows with some of the slides') }).click(); }; await some(); await page.getByLabel(fr('Name of the show')).fill('Conseil'); await page.getByRole('button', { name: fr('All'), exact: true }).click(); await shot('new-show'); if (process.env.SHOTS && !wide) await page.screenshot({ path: `${process.env.SHOTS}/own3.png` }); await page.getByRole('button', { name: fr('Save'), exact: true }).click(); await shot('own-shows'); if (process.env.SHOTS && !wide) await page.screenshot({ path: `${process.env.SHOTS}/own4.png` }); await page.keyboard.press('Escape');
  await page.goto('/'); await page.getByRole('button', { name: fr('Customer feedback') }).click(); await expect(page.locator('.saved')).toHaveText(fr('Saved')); await shot('forms'); await everyPanel('forms');
  for (const path of ['files', 'trash', 'teams', 'calendar', 'settings', 'organisation']) { await page.goto(`/${path}`); await expect(page.getByRole('heading').first()).toBeVisible(); await page.waitForLoadState('networkidle').catch(() => {}); await shot(path); if (path !== 'trash') await everyPanel(path); }
  await context.close();
});
test('the language is chosen in Settings, and stays', async ({ page }) => {
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible(); await page.getByLabel('Language').selectOption('fr'); await expect(page.getByRole('heading', { name: fr('Sign in') })).toBeVisible(); await page.reload(); await expect(page.getByRole('heading', { name: fr('Sign in') })).toBeVisible();
  await page.getByRole('button', { name: fr('Create an account') }).click(); await page.getByLabel(fr('Your name')).fill('Awa Koné'); await page.getByLabel(fr('Email')).fill(`awa-${crypto.randomUUID().slice(0, 8)}@example.org`); await page.getByLabel(fr('Password')).fill('a long password 1'); await page.getByRole('button', { name: fr('Create account') }).click(); await expect(page.getByRole('button', { name: fr('Blank document') })).toBeVisible();
  await page.goto('/settings'); await expect(page.getByLabel(fr('Language'))).toHaveValue('fr'); await page.getByLabel(fr('Language')).selectOption('en'); await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible(); await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('numbers with a decimal comma: the same sheet, in each way of writing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('baobab-language', 'fr')); await page.goto('/'); await page.getByRole('button', { name: fr('Create an account') }).click(); await page.getByLabel(fr('Your name')).fill('Awa Koné'); await page.getByLabel(fr('Email')).fill(`awa-${crypto.randomUUID().slice(0, 8)}@example.org`); await page.getByLabel(fr('Password')).fill('a long password 1'); await page.getByRole('button', { name: fr('Create account') }).click();
  await page.getByRole('button', { name: fr('Blank spreadsheet') }).click(); await expect(page.getByRole('grid')).toBeVisible(); const cell = (n: string) => page.getByRole('gridcell', { name: new RegExp(`^${n}(?!\\d)`) }), bar = page.getByRole('textbox', { name: fr('Formula or value') });
  const type = async (s: string) => { await page.keyboard.type(s); await page.keyboard.press('Enter'); };
  await cell('A1').click(); await type('1,5'); await type('1 234,25'); await type('3 mars 2026'); await type('=SUM(A1:A2;0,25)'); await type('route 5, Dakar');
  await expect(cell('A1')).toHaveText('1,5'); await expect(cell('A2')).toHaveText('1\u202f234,25'); await expect(cell('A3')).toHaveText('3 mars 2026'); await expect(cell('A4')).toHaveText('1236'); await expect(cell('A5')).toHaveText('route 5, Dakar');
  await cell('A4').click(); await expect(bar).toHaveValue('=SUM(A1:A2;0,25)'); await cell('A2').click(); await expect(bar).toHaveValue('1234,25'); await page.keyboard.press('F2'); await page.keyboard.press('Enter'); await expect(cell('A2')).toHaveText('1\u202f234,25');
  await cell('A4').click(); await page.keyboard.press('Control+['); await expect(page.locator('.steps li')).toHaveText('SUM(A1:A2;0,25)= 1236'); await page.keyboard.press('Control+['); await cell('A2').click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/comma.png` });
  await expect(page.locator('.saved')).toHaveText(fr('Saved')); const where = page.url(); await page.goto('/settings'); await Promise.all([page.waitForEvent('load'), page.getByLabel(fr('Numbers')).selectOption('point')]); await page.goto(where);
  await expect(cell('A2')).toHaveText('1,234.25'); await cell('A4').click(); await expect(bar).toHaveValue('=SUM(A1:A2,0.25)');
});

test('texts made by formulas belong to the file, and are the same for everybody', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('baobab-language', 'fr')); await page.goto('/'); await page.getByRole('button', { name: fr('Create an account') }).click(); await page.getByLabel(fr('Your name')).fill('Awa Koné'); await page.getByLabel(fr('Email')).fill(`awa-${crypto.randomUUID().slice(0, 8)}@example.org`); await page.getByLabel(fr('Password')).fill('a long password 1'); await page.getByRole('button', { name: fr('Create account') }).click();
  await page.getByRole('button', { name: fr('Blank spreadsheet') }).click(); await expect(page.getByRole('grid')).toBeVisible(); const cell = (n: string) => page.getByRole('gridcell', { name: new RegExp(`^${n}(?!\\d)`) });
  const type = async (s: string) => { await page.keyboard.type(s); await page.keyboard.press('Enter'); };
  await cell('A1').click(); await type('1234,5'); await type('="Total "&A1'); await type('=TEXT(DATE(2026;2;10);"j mmmm aaaa")'); await type('=TEXT(A1;"# ##0,00")');
  const french = async () => { await expect(cell('A2')).toHaveText('Total 1234,5'); await expect(cell('A3')).toHaveText('10 février 2026'); await expect(cell('A4')).toHaveText('1\u202f234,50'); }; await french();
  await expect(page.locator('.saved')).toHaveText(fr('Saved')); const where = page.url(); await page.goto('/settings'); await Promise.all([page.waitForEvent('load'), page.getByLabel(fr('Numbers')).selectOption('point')]); await page.goto(where); await expect(cell('A1')).toHaveText('1234.5'); await french();
  await page.getByRole('button', { name: fr('More tools') }).click(); await page.getByRole('menuitem', { name: fr('Texts made by formulas') }).click(); const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('radio', { name: fr('Comma and French months') })).toBeChecked();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/texts.png` });
  await dialog.getByRole('radio', { name: fr('Point and English months') }).check(); await dialog.getByRole('button', { name: fr('Save') }).click(); await expect(cell('A2')).toHaveText('Total 1234.5');
  await cell('A1').click(); await page.keyboard.press('Control+z'); await french();
});
