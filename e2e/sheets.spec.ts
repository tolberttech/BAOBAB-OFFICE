import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { bookOf, emptySheet, emptyWorkbook, type Workbook } from '../packages/sheets/src/index.ts';
import { exportXlsx, importXlsx } from '../packages/sheets/src/xlsx/index.ts';

const PASSWORD = 'a long password 1', XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
async function register(page: Page, name = 'Ama Mensah') {
  const email = `${name.split(' ')[0]!.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@example.org`;
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
  return email;
}
async function person(browser: Browser, name: string) { const context = await browser.newContext(), page = await context.newPage(); page.on('pageerror', (e) => { throw e; }); return { context, page, email: await register(page, name) }; }
const saved = (page: Page) => expect(page.locator('.saved')).toHaveText('Saved'), bar = (page: Page) => page.getByLabel('Formula or value');
/** A cell by its address, such as B12. */
const cell = (page: Page, a: string) => { const m = /^([A-Z])(\d+)$/.exec(a)!; return page.locator(`#cell-${Number(m[2]) - 1}-${m[1]!.charCodeAt(0) - 65}`); };
const go = async (page: Page, place: string) => { await page.getByLabel('Place. Type one to go there').fill(place); await page.keyboard.press('Enter'); };
const enter = async (page: Page, place: string, ...values: string[]) => { await go(page, place); for (const v of values) { await page.keyboard.type(v); await page.keyboard.press('Enter'); } };
async function start(page: Page, name = 'Blank spreadsheet') { await page.getByRole('button', { name }).click(); await expect(cell(page, 'A1')).toBeVisible(); }
async function drag(page: Page, from: string, to: string) { const a = (await cell(page, from).boundingBox())!, b = (await cell(page, to).boundingBox())!; await page.mouse.move(a.x + 12, a.y + 9); await page.mouse.down(); await page.mouse.move(b.x + 12, b.y + 9, { steps: 5 }); await page.mouse.up(); }

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });

test('type, calculate, format and reopen: nothing is lost', async ({ page }) => {
  await register(page); await start(page);
  await enter(page, 'A1', 'Item', 'Rice', 'Beans'); await enter(page, 'B1', 'Price'); await go(page, 'B2'); await page.keyboard.press('F2'); await page.keyboard.type('₦1,250.50'); await page.keyboard.press('Enter'); await page.keyboard.type('900'); await page.keyboard.press('Enter');
  // Suggest a function, then point at the cells to add up.
  await go(page, 'B4'); await page.keyboard.type('=su'); await expect(page.getByRole('option', { name: /^SUM / })).toHaveAttribute('aria-selected', 'true'); await page.keyboard.press('Tab');
  await drag(page, 'B2', 'B3'); await expect(bar(page)).toHaveValue('=SUM(B2:B3'); await page.keyboard.press('Enter');
  await expect(cell(page, 'B4')).toHaveText('₦2,150.50');
  await drag(page, 'A1', 'B1'); await page.keyboard.press('Control+b'); await page.getByRole('button', { name: 'Cell colour' }).click(); await page.getByRole('button', { name: '#d5f5e3' }).click();
  await enter(page, 'B2', '2000'); await expect(cell(page, 'B4')).toHaveText('₦2,900.00');
  await page.keyboard.press('Control+z'); await expect(cell(page, 'B4')).toHaveText('₦2,150.50'); await page.keyboard.press('Control+y'); await expect(cell(page, 'B4')).toHaveText('₦2,900.00');
  // A formula that cannot be read stays open and says why.
  await go(page, 'D1'); await page.keyboard.type('=2+*3'); await page.keyboard.press('Enter'); await expect(page.getByRole('alert')).toContainText('cannot stand here'); await page.keyboard.press('Escape');
  await enter(page, 'D1', '=B2/D9'); await go(page, 'D1'); await expect(page.locator('.why-text')).toHaveText('This divides by zero or by an empty cell.');
  await page.getByLabel('Name of the file').fill('Market'); await page.keyboard.press('Enter'); await saved(page);
  await page.reload();
  await expect(cell(page, 'B4')).toHaveText('₦2,900.00'); await expect(cell(page, 'A1')).toHaveCSS('background-color', 'rgb(213, 245, 227)');
  await page.getByRole('button', { name: 'Home' }).click(); await expect(page.getByRole('link', { name: /Market/ })).toContainText('Rice');
});

test('a budget from Excel: same results, edited without a connection, and back to Excel', async ({ page, context }) => {
  const w: Workbook = { ...emptyWorkbook('Budget'), sheets: [{ ...emptySheet('Budget'), cells: { A1: { v: 'Income', s: { b: 1, fill: '#0b1f4b', color: '#ffffff' } }, B1: { v: 250000 }, A2: { v: 'Rent' }, B2: { v: 80000 }, A3: { v: 'Food' }, B3: { v: 45500.75 }, A4: { v: 'Left' }, B4: { f: 'B1-SUM(B2:B3)', s: { nf: '#,##0.00' } }, B5: { f: 'IF(B4>0,"good","careful")' } } }, { ...emptySheet('Notes', 's2'), cells: { A1: { f: "Budget!B4*2" } } }] };
  await register(page);
  const file = { name: 'Budget 2026.xlsx', mimeType: XLSX, buffer: Buffer.from(exportXlsx(bookOf(w), { results: true })) };
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open Word or Excel file' }).click()]); await choose.setFiles(file);
  await expect(cell(page, 'B4')).toHaveText('124,499.25'); await expect(cell(page, 'B5')).toHaveText('good'); await saved(page);
  await context.setOffline(true); await expect(page.locator('.saved')).toContainText('Offline');
  await enter(page, 'B2', '220000'); await expect(cell(page, 'B4')).toHaveText('-15,500.75'); await expect(cell(page, 'B5')).toHaveText('careful');
  await expect(page.locator('.saved')).toHaveText('Offline. Saved on this device');
  // Excel and CSV files are made on this device, so they need no connection.
  await page.getByRole('button', { name: 'Download' }).click(); const [x] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Excel spreadsheet (.xlsx)' }).click()]);
  const { workbook } = await importXlsx(new Uint8Array(await readFile(await x.path())), 'x.xlsx'), back = bookOf(workbook), s = back.order[0]!;
  expect(back.input(s, 3, 1)).toBe('=B1-SUM(B2:B3)'); expect(back.text(s, 3, 1)).toBe('-15,500.75'); expect(back.text(back.order[1]!, 0, 0)).toBe('-31001.5'); expect(workbook.sheets[0]!.cells.A1!.s).toMatchObject({ b: 1, fill: '#0b1f4b' });
  await page.getByRole('button', { name: 'Download' }).click(); const [c] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'This sheet as text (.csv)' }).click()]); expect(await readFile(await c.path(), 'utf8')).toContain('Left,"-15,500.75"');
  await page.reload(); await expect(cell(page, 'B4')).toHaveText('-15,500.75');
  await context.setOffline(false); await saved(page);
  await page.getByRole('button', { name: 'Download' }).click(); const [o] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'The file it was imported from' }).click()]); expect((await readFile(await o.path())).equals(file.buffer)).toBe(true);
});

test('make a spreadsheet and open a CSV file without a connection', async ({ page, context }) => {
  await register(page); await page.waitForFunction(() => navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true)); await page.reload(); await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
  await context.setOffline(true); await page.reload();
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open Word or Excel file' }).click()]); await choose.setFiles({ name: 'pupils.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Phone,Marks\nAbéna,0244123456,61\nKwame,0201112223,74\n') });
  await expect(cell(page, 'B2')).toHaveText('0244123456'); await enter(page, 'C4', '=AVERAGE(C2:C3)'); await expect(cell(page, 'C4')).toHaveText('67.5');
  await page.getByRole('button', { name: 'Home' }).click(); await expect(page.getByRole('link', { name: /pupils/ })).toContainText('Not sent yet');
  await context.setOffline(false); await expect(page.getByRole('link', { name: /pupils/ })).not.toContainText('Not sent yet', { timeout: 20_000 });
});

test('two people work in one spreadsheet, and a reader cannot change it', async ({ browser }) => {
  const ama = await person(browser, 'Ama Mensah'), kofi = await person(browser, 'Kofi Boateng'), a = ama.page, k = kofi.page;
  await start(a); await enter(a, 'A1', '10', '20', '=SUM(A1:A2)'); await saved(a);
  await a.getByRole('button', { name: 'Share' }).click(); await a.getByLabel('Email of a Baobab user').fill(kofi.email); await a.getByRole('dialog').getByRole('button', { name: 'Share', exact: true }).click(); await expect(a.locator('.people-list')).toContainText('Kofi'); await a.getByRole('button', { name: 'Done' }).click();
  await k.goto(a.url()); await expect(cell(k, 'A3')).toHaveText('30');
  await go(k, 'A2'); await expect(a.locator('.mark', { hasText: 'Kofi Boateng' })).toBeVisible();
  // Ama puts a row in above while Kofi is typing. His number still lands in the cell he was in.
  await k.keyboard.type('5'); await go(a, 'A1'); await a.keyboard.press('Shift+F10'); await a.getByRole('menuitem', { name: 'Insert a row above' }).click(); await expect(k.getByLabel('Place. Type one to go there')).toHaveValue('A3'); await k.keyboard.type('0'); await k.keyboard.press('Enter');
  for (const p of [a, k]) await expect(cell(p, 'A4')).toHaveText('60');
  await a.getByRole('button', { name: 'Share' }).click(); await a.getByLabel('What Kofi Boateng can do').selectOption('viewer'); await a.getByRole('button', { name: 'Done' }).click();
  await expect(k.getByText('You can read this file.')).toBeVisible(); await go(k, 'A2'); await k.keyboard.type('999'); await expect(cell(k, 'A4')).toHaveText('60'); await expect(k.getByRole('toolbar')).toHaveCount(0);
  await ama.context.close(); await kofi.context.close();
});

test('charts: made from cells, follow the numbers, and can be changed by keyboard', async ({ page }) => {
  await register(page); await start(page);
  await enter(page, 'A1', 'Month', 'Jan', 'Feb', 'Mar'); await enter(page, 'B1', 'Sales', '10', '30', '20'); await enter(page, 'C1', 'Costs', '5', '8', '9');
  await go(page, 'A1:C4'); await page.getByRole('button', { name: 'Chart', exact: true }).first().click();
  const chart = page.locator('.on-sheet'), bars = chart.locator('.chart-view svg path'); await expect(bars).toHaveCount(6); await expect(chart.locator('figcaption')).toContainText('Column chart, 2 series, 3 points');
  await page.getByRole('complementary').getByLabel('Title').fill('Sales by month'); await page.keyboard.press('Enter');
  await page.getByLabel('Kind of chart').selectOption('line'); await expect(chart.locator('figcaption')).toContainText('Line chart');
  // The line tells the numbers of the month under the pointer.
  const b = (await chart.boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await expect(page.locator('.chart-tip')).toHaveText('Feb30Sales8Costs');
  await page.getByLabel('Kind of chart').selectOption('column'); const tall = async () => (await bars.nth(0).boundingBox())!.height, before = await tall(); await enter(page, 'B2', '40'); await expect.poll(tall).toBeGreaterThan(before * 2);
  await page.getByRole('button', { name: 'Change the chart Sales by month' }).focus(); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Delete chart' }).click(); await expect(chart).toHaveCount(0);
  await go(page, 'A1'); await page.keyboard.press('Control+z'); await expect(chart).toHaveCount(1); await saved(page);
});

test('sort, filter, colour rules, lists of choices and frozen rows', async ({ page }) => {
  await register(page); await start(page);
  await enter(page, 'A1', 'Name', 'Kofi', 'Ama', 'Zodwa', 'Chidi'); await enter(page, 'B1', 'Marks', '70', '50', '65', '40'); await enter(page, 'B6', '=SUBTOTAL(9,B2:B5)');
  await go(page, 'B2'); const tool = async (menu: string, item: string) => { await page.getByRole('button', { name: menu, exact: true }).click(); await page.getByRole('menuitem', { name: item }).click(); };
  await go(page, 'A1:B5'); await tool('Sort and filter', 'Sort A to Z'); await expect(cell(page, 'A2')).toHaveText('Ama'); await expect(cell(page, 'B2')).toHaveText('50');
  await tool('Sort and filter', 'Filter'); await page.getByRole('button', { name: 'Filter Name' }).click(); await page.getByRole('checkbox', { name: 'Kofi' }).uncheck(); await page.getByRole('button', { name: 'Apply' }).click();
  await expect(cell(page, 'A4')).toHaveCount(0); await expect(cell(page, 'B6')).toHaveText('155'); await expect(page.locator('.status')).toContainText('1 row is hidden by the filter'); await tool('Sort and filter', 'Remove the filter'); await expect(cell(page, 'B6')).toHaveText('225');
  await go(page, 'B2:B5'); await tool('More tools', 'Colour rules'); await page.getByLabel('When the value').selectOption('less'); await page.getByRole('textbox', { name: 'Value', exact: true }).fill('50'); await page.getByRole('complementary').getByRole('combobox', { name: /^Colour/ }).selectOption('Red'); await page.getByRole('button', { name: 'Add rule' }).click();
  await expect(cell(page, 'B3')).toHaveCSS('background-color', 'rgb(253, 226, 224)'); await expect(cell(page, 'B2')).not.toHaveCSS('background-color', 'rgb(253, 226, 224)');
  await go(page, 'C2:C5'); await tool('More tools', 'List of choices'); await page.getByRole('textbox', { name: 'Choices' }).fill('Pass, Fail'); await page.getByRole('button', { name: 'Save' }).click();
  await enter(page, 'C2', 'pass'); await expect(cell(page, 'C2')).toHaveText('Pass'); await page.getByRole('button', { name: 'Choose from the list' }).click(); await page.getByRole('menuitem', { name: 'Fail' }).click(); await expect(cell(page, 'C3')).toHaveText('Fail');
  await go(page, 'B2'); await tool('More tools', 'Keep rows above and columns left in view'); await go(page, 'A150'); await expect(cell(page, 'A150')).toBeVisible(); await expect(cell(page, 'A1')).toBeInViewport(); await expect(cell(page, 'A2')).toHaveCount(0);
});

test('sheets, versions, copy and paste, find and replace', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']); await register(page); await start(page);
  await enter(page, 'A1', '3', '4', '=A1*A2'); await saved(page);
  await page.getByRole('button', { name: 'Versions' }).click(); await page.getByLabel('Name this version').fill('Start'); await page.getByRole('button', { name: 'Save version' }).click(); await expect(page.getByRole('button', { name: /^Start/ })).toBeVisible();
  await go(page, 'A3'); await page.keyboard.press('Control+c'); await go(page, 'B3'); await page.keyboard.press('Control+v'); await expect(bar(page)).toHaveValue('=B1*B2');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('12');
  await go(page, 'A1:A3'); await page.keyboard.press('Control+x'); await page.getByRole('button', { name: 'Add a sheet' }).click(); await go(page, 'C1'); await page.keyboard.press('Control+v'); await expect(cell(page, 'C3')).toHaveText('12');
  await page.getByRole('tab', { name: 'Sheet2' }).dblclick(); await page.getByLabel('Name of the sheet').fill('Work'); await page.keyboard.press('Enter'); await expect(page.getByRole('tab', { name: 'Work' })).toHaveAttribute('aria-selected', 'true');
  await go(page, 'C1'); await page.keyboard.press('Control+f'); await page.getByLabel('Find', { exact: true }).fill('4'); await expect(page.locator('.found-count')).toHaveText('2 found'); await page.getByLabel('Replace with').fill('5'); await page.getByRole('button', { name: 'Replace all' }).click(); await expect(cell(page, 'C3')).toHaveText('15'); await page.getByRole('search').getByRole('button', { name: 'Close' }).click();
  await saved(page); await page.getByRole('button', { name: /^Start/ }).click(); await expect(page.getByRole('dialog').locator('.cell', { hasText: '12' })).toBeVisible(); await page.getByRole('button', { name: 'Go back to this version' }).click();
  await expect(page.getByRole('tab')).toHaveCount(1); await expect(cell(page, 'A3')).toHaveText('12'); await saved(page);
});

test('a phone: tap a cell, tap again to type, and no sideways scrolling of the page', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 380, height: 740 }, hasTouch: true, isMobile: true }), page = await context.newPage(); page.on('pageerror', (e) => { throw e; });
  await register(page); await start(page, 'Shop stock');
  await cell(page, 'A5').tap(); await expect(page.locator('.text-box.cell')).toHaveCount(0); await cell(page, 'A5').tap(); await page.keyboard.type('Rice'); await page.keyboard.press('Enter'); await expect(cell(page, 'A5')).toHaveText('Rice');
  await cell(page, 'B5').tap(); await bar(page).tap(); await page.keyboard.type('12'); await page.keyboard.press('Enter'); await expect(cell(page, 'B5')).toHaveText('12');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await context.close();
});

test('a large sheet opens and answers quickly', async ({ page }) => {
  const n = 10_000, lines = ['Day,Shop,Amount', ...Array.from({ length: n }, (_, i) => `${i + 1},Shop ${i % 7},${(i * 37) % 1000}`)]; await register(page);
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open Word or Excel file' }).click()]); await choose.setFiles({ name: 'sales.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) });
  await expect(cell(page, 'A2')).toHaveText('1', { timeout: 20_000 }); await enter(page, 'E1', '=SUMIF(B2:B10001,"Shop 3",C2:C10001)');
  let sum = 0; for (let i = 0; i < n; i++) if (i % 7 === 3) sum += (i * 37) % 1000; await expect(cell(page, 'E1')).toHaveText(String(sum));
  await go(page, 'A10001'); await expect(cell(page, 'A10001')).toHaveText(String(n)); expect(await page.locator('.cell').count()).toBeLessThan(1200);
});
