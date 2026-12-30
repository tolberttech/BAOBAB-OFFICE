import { readFile, writeFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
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
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await choose.setFiles(file);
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
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await choose.setFiles({ name: 'pupils.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Phone,Marks\nAbéna,0244123456,61\nKwame,0201112223,74\n') });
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
  await go(page, 'C2:C5'); await tool('Data tools', 'What may be typed here'); await page.getByRole('textbox', { name: 'Choices' }).fill('Pass, Fail'); await page.getByRole('button', { name: 'Save' }).click();
  await enter(page, 'C2', 'pass'); await expect(cell(page, 'C2')).toHaveText('Pass'); await page.getByRole('button', { name: 'Choose from the list' }).click(); await page.getByRole('menuitem', { name: 'Fail' }).click(); await expect(cell(page, 'C3')).toHaveText('Fail');
  await go(page, 'B2'); await tool('More tools', 'Keep rows above and columns left in view'); await go(page, 'A150'); await expect(cell(page, 'A150')).toBeVisible(); await expect(cell(page, 'A1')).toBeInViewport(); await expect(cell(page, 'A2')).toHaveCount(0);
});

/** Pastes a table of sales: regions, products and amounts that are easy to add up. */
async function sales(page: Page) {
  const rows = [['Region', 'Product', 'Date', 'Sales'], ['Lagos', 'Tea', '2026-01-10', '100'], ['Accra', 'Tea', '2026-01-20', '50'], ['Lagos', 'Coffee', '2026-02-05', '30'], ['Accra', 'Coffee', '2026-02-15', '20']];
  await page.locator('.grid-focus').evaluate((el, text) => { const d = new DataTransfer(); d.setData('text/plain', text); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, rows.map((r) => r.join('\t')).join('\n'));
  await expect(cell(page, 'D5')).toHaveText('20');
}

test('a pivot table is made from a list, changed in its panel, and follows the numbers', async ({ page }) => {
  await register(page); await start(page); await sales(page); await go(page, 'A2'); await page.getByRole('toolbar').getByRole('button', { name: 'Pivot table' }).click();
  await expect(page.getByRole('tab', { name: 'Pivot table' })).toHaveAttribute('aria-selected', 'true'); await expect(cell(page, 'B4')).toHaveText('200'); await expect(cell(page, 'A2')).toHaveText('Accra');
  const panel = page.getByRole('complementary'); await panel.getByLabel('Add to Columns').selectOption('Product'); await expect(cell(page, 'B1')).toHaveText('Coffee'); await expect(cell(page, 'D3')).toHaveText('130');
  await panel.getByLabel('How to work out Sales').selectOption('Count'); await expect(cell(page, 'D3')).toHaveText('2'); await panel.getByLabel('How to work out Sales').selectOption('Sum');
  await panel.getByLabel('Add to Only count').selectOption('Region'); await panel.locator('.sieve summary').click(); await panel.getByRole('checkbox', { name: 'Accra' }).uncheck(); await expect(cell(page, 'D3')).toHaveText('130'); await expect(cell(page, 'A2')).toHaveText('Lagos');
  await panel.getByRole('button', { name: 'Remove Region' }).last().click(); await panel.getByRole('button', { name: 'Remove Region' }).click(); await panel.getByLabel('Add to Rows').selectOption('Date (month)'); await expect(cell(page, 'A2')).toHaveText('Jan 2026'); await expect(cell(page, 'D2')).toHaveText('150');
  // A new number, and a new row, are counted without pressing anything.
  await page.getByRole('tab', { name: 'Sheet1' }).click(); await enter(page, 'D2', '1100'); await enter(page, 'A6', 'Lagos'); await enter(page, 'B6', 'Tea'); await enter(page, 'C6', '2026-01-30'); await enter(page, 'D6', '7'); await page.getByRole('tab', { name: 'Pivot table' }).click(); await expect(cell(page, 'D2')).toHaveText('1157');
  // The cells belong to the formula: typing in one is explained, and Undo brings the table back.
  await enter(page, 'B2', 'x'); await go(page, 'A1'); await expect(cell(page, 'A1')).toHaveText('#SPILL!'); await expect(page.locator('.status')).toContainText('B2'); await page.keyboard.press('Control+z'); await expect(cell(page, 'D2')).toHaveText('1157');
  await go(page, 'B2'); await expect(page.locator('.status')).toContainText('Filled in by the formula in A1');
  // A value of one's own, from the sums.
  const side = page.getByRole('complementary'), dialog = page.getByRole('dialog'); await side.getByRole('button', { name: 'Own calculation' }).click(); await dialog.getByLabel('Name').fill('With tax'); await dialog.getByRole('button', { name: 'Add', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('square brackets'); await dialog.getByRole('button', { name: 'Sales', exact: true }).click(); await page.keyboard.type(' * 2'); await dialog.getByRole('button', { name: 'Add', exact: true }).click(); await expect(dialog).toHaveCount(0); await expect(page.getByRole('gridcell', { name: /With tax/ }).first()).toBeVisible(); await side.getByRole('button', { name: 'Remove With tax' }).click(); await expect(cell(page, 'D2')).toHaveText('1157');
  await saved(page); await page.reload(); await page.getByRole('tab', { name: 'Pivot table' }).click(); await expect(cell(page, 'D2')).toHaveText('1157');
});

test('names, results that spread, bars, signs and the highest numbers', async ({ page }) => {
  await register(page); await start(page); await sales(page);
  await go(page, 'D2:D5'); await go(page, 'Income'); await enter(page, 'F1', '=SUM(Income)'); await expect(cell(page, 'F1')).toHaveText('200'); await go(page, 'A1'); await go(page, 'income'); await expect(page.getByLabel('Place. Type one to go there')).toHaveValue('D2:D5');
  await go(page, 'F2'); await page.keyboard.type('=MAX(inc'); await expect(page.getByRole('option', { name: /^Income/ })).toBeVisible(); await page.keyboard.press('Tab'); await expect(bar(page)).toHaveValue('=MAX(Income'); await page.keyboard.press('Enter'); await expect(cell(page, 'F2')).toHaveText('100');
  await enter(page, 'G1', '=SORT(UNIQUE(A2:A5))'); await expect(cell(page, 'G2')).toHaveText('Lagos'); await enter(page, 'H1', '=COUNTA(G1#)'); await expect(cell(page, 'H1')).toHaveText('2');
  // Copying a filled cell without its formula copies the value.
  const tools = async (item: string) => { await page.getByRole('button', { name: 'More tools' }).click(); await page.getByRole('menuitem', { name: item }).click(); }, panel = page.getByRole('complementary');
  await tools('Names for cells'); await panel.getByRole('button', { name: 'Change the name Income' }).click(); await panel.getByLabel('Name', { exact: true }).fill('Takings'); await panel.getByRole('button', { name: 'Save' }).click(); await go(page, 'F1'); await expect(bar(page)).toHaveValue('=SUM(Takings)'); await expect(cell(page, 'F1')).toHaveText('200');
  await panel.getByLabel('Name', { exact: true }).fill('A1'); await panel.getByRole('button', { name: 'Add name' }).click(); await expect(panel.locator('.error')).toBeVisible();
  await go(page, 'D2:D5'); await tools('Colour rules'); const kind = panel.getByLabel('When the value'), add = panel.getByRole('button', { name: 'Add rule' });
  await kind.selectOption('bar'); await add.click(); await expect(cell(page, 'D2').locator('.data-bar u')).toHaveAttribute('style', /width: 100%/);
  await kind.selectOption('icons'); await panel.getByRole('combobox', { name: /^Signs/ }).selectOption('Traffic lights'); await add.click(); await expect(cell(page, 'D5').locator('.data-sign')).toBeVisible();
  await kind.selectOption('top'); await panel.getByLabel('How many').fill('1'); await add.click(); await expect(cell(page, 'D2')).toHaveCSS('background-color', 'rgb(213, 245, 227)'); await expect(cell(page, 'D3')).not.toHaveCSS('background-color', 'rgb(213, 245, 227)');
});

test('looks of a chart: values, a line among columns, parts of 100%, a trend, axes, and Excel keeps them', async ({ page }) => {
  await register(page); await start(page); await enter(page, 'A1', 'Month', 'Jan', 'Feb', 'Mar'); await enter(page, 'B1', 'Rice', '10', '30', '20'); await enter(page, 'C1', 'Maize', '30', '10', '20'); await go(page, 'A1:C4'); await page.getByRole('button', { name: 'Chart', exact: true }).first().click();
  const chart = page.locator('.on-sheet .chart-view'), side = page.getByRole('complementary'), values = chart.locator('.value'), bars = chart.locator('svg g[opacity] path'); await expect(values).toHaveCount(0); await side.getByLabel('Write the values').check(); await expect(values).toHaveText(['10', '30', '30', '10', '20', '20']);
  await side.getByRole('group', { name: 'Draw as a line' }).getByLabel('Maize').check(); await expect(bars).toHaveCount(3); await expect(chart.locator('svg circle')).toHaveCount(3); await side.getByLabel('Trend line').check(); await expect(chart.locator('.trend')).toHaveCount(2);
  await side.getByLabel('Stack the series').check(); await side.getByLabel('As parts of 100%').check(); await expect(values).toHaveText(['25%', '75%', '75%', '25%', '50%', '50%']); await expect(chart.locator('.trend')).toHaveCount(0); await side.getByLabel('Stack the series').uncheck();
  await side.getByText('Axes', { exact: true }).click(); await side.getByLabel('Name of the numbers').fill('Bags'); await side.getByLabel('Ends at').fill('60'); await page.keyboard.press('Enter'); await expect(chart.locator('.axis')).toHaveText('Bags'); await expect(chart.locator('.lines text').filter({ hasText: /^60$/ })).toHaveCount(1); await saved(page);
  await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Excel/ }).click()]), c = (await importXlsx(new Uint8Array(await readFile(await file.path())))).workbook.sheets[0]!.charts[0]!; expect([c.kind, c.labels, c.lines, c.trend, c.yTitle, c.max]).toEqual(['column', 1, [1], 1, 'Bags', 60]);
  for (const [kind, name] of [['doughnut', 'Doughnut chart'], ['radar', 'Radar chart']] as const) { await side.getByLabel('Kind of chart').selectOption(kind); await expect(chart.locator('figcaption')).toContainText(name); } await expect(chart.locator('.lines text')).toHaveText(['Jan', 'Feb', 'Mar']);
});
test('colours of a chart: one of its own, one that stands out, slices, and Excel keeps them', async ({ page }) => {
  await register(page); await start(page); await enter(page, 'A1', 'Month', 'Jan', 'Feb', 'Mar'); await enter(page, 'B1', 'Rice', '10', '30', '20'); await enter(page, 'C1', 'Maize', '30', '10', '20'); await enter(page, 'D1', 'Beans', '5', '6', '7'); await go(page, 'A1:D4'); await page.getByRole('button', { name: 'Chart', exact: true }).first().click();
  const side = page.getByRole('complementary'), chart = page.locator('.on-sheet .chart-view'), bars = chart.locator('svg g[opacity] path'), fills = () => bars.evaluateAll((x) => x.slice(0, 3).map((p) => p.getAttribute('fill'))), paints = side.locator('.paints'); await expect(bars).toHaveCount(9); await paints.getByText('Colours', { exact: true }).click();
  await paints.getByLabel('Maize', { exact: true }).fill('#663399'); await expect.poll(fills).toEqual(['#257de0', '#663399', '#00b894']); await paints.getByLabel('Let one stand out').selectOption('Maize'); await expect.poll(fills).toEqual(['#b9c0cc', '#663399', '#b9c0cc']);
  // The colour stays with its series when one before it goes.
  await side.getByRole('group', { name: 'Series shown' }).getByLabel('Rice').uncheck(); await expect(bars).toHaveCount(6); expect((await fills()).slice(0, 2)).toEqual(['#663399', '#b9c0cc']); await expect(paints.getByLabel('Let one stand out')).toHaveValue('0'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/paints.png` });
  await saved(page); await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Excel/ }).click()]), got = await importXlsx(new Uint8Array(await readFile(await file.path()))); expect(got.workbook.sheets[0]!.charts[0]!.colors).toEqual([[0, '#663399'], [1, '#b9c0cc']]); expect(got.warnings).toEqual([]);
  await paints.getByLabel('Let one stand out').selectOption('None'); await expect.poll(async () => (await fills())[0]).toBe('#663399'); await paints.getByRole('button', { name: 'Usual colours' }).click(); await expect.poll(async () => (await fills())[0]).toBe('#257de0');
  // A pie has a colour for each slice.
  await side.getByLabel('Kind of chart').selectOption('pie'); await expect(paints.getByRole('listitem')).toHaveText(['Jan', 'Feb', 'Mar']); await paints.getByLabel('Feb', { exact: true }).fill('#fafad2'); await expect(chart.locator('path[fill="#fafad2"]')).toHaveCount(1); await expect(paints.getByText('hard to see on white')).toBeVisible(); await saved(page); await page.reload(); await expect(chart.locator('path[fill="#fafad2"]')).toHaveCount(1);
});
test('single columns of a chart get their own colour, and one can stand out', async ({ page }) => {
  await register(page); await start(page); await enter(page, 'A1', 'Month', 'Jan', 'Feb', 'Mar'); await enter(page, 'B1', 'Rice', '10', '30', '20'); await go(page, 'A1:B4'); await page.getByRole('button', { name: 'Chart', exact: true }).first().click();
  const side = page.getByRole('complementary'), chart = page.locator('.on-sheet .chart-view'), bars = chart.locator('svg g[opacity] path'), fills = () => bars.evaluateAll((x) => x.map((p) => p.getAttribute('fill'))), paints = side.locator('.paints'), out = paints.getByLabel('Let one stand out'), one = paints.getByLabel('Give one a colour of its own'), own = paints.getByRole('list', { name: 'With a colour of their own' }); await expect(bars).toHaveCount(3); await paints.getByText('Colours', { exact: true }).click();
  await out.selectOption('Feb'); await expect.poll(fills).toEqual(['#b9c0cc', '#257de0', '#b9c0cc']); await expect(out).toHaveValue('1'); await out.selectOption('None'); await expect.poll(fills).toEqual(['#257de0', '#257de0', '#257de0']);
  await one.selectOption('Mar'); await expect.poll(fills).toEqual(['#257de0', '#257de0', '#f2a600']); await own.getByLabel('Mar', { exact: true }).fill('#8a1c1c'); await one.selectOption('Jan'); await expect.poll(fills).toEqual(['#f2a600', '#257de0', '#8a1c1c']); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/spots.png` });
  await saved(page); await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Excel/ }).click()]), got = await importXlsx(new Uint8Array(await readFile(await file.path()))); expect(got.workbook.sheets[0]!.charts[0]!.spots).toEqual([[0, 0, '#f2a600'], [0, 2, '#8a1c1c']]); expect(got.warnings).toEqual([]);
  await paints.getByRole('button', { name: 'Usual colour for Jan' }).click(); await expect.poll(fills).toEqual(['#257de0', '#257de0', '#8a1c1c']);
  // On a line it is a dot.
  await side.getByLabel('Kind of chart').selectOption('line'); const dot = chart.locator('circle[fill="#8a1c1c"]'); await expect(dot).toHaveCount(1); await saved(page); await page.reload(); await expect(dot).toHaveCount(1);
});
test('a chart shows the series that are chosen, and years can be its names', async ({ page }) => {
  await register(page); await start(page); await enter(page, 'A1', 'Year', '2021', '2022', '2023'); await enter(page, 'B1', 'Rice', '10', '30', '20'); await enter(page, 'C1', 'Maize', '30', '10', '20'); await enter(page, 'D1', 'Beans', '5', '6', '7'); await go(page, 'A1:D4'); await page.getByRole('button', { name: 'Chart', exact: true }).first().click();
  const chart = page.locator('.on-sheet .chart-view'), side = page.getByRole('complementary'), bars = chart.locator('svg g[opacity] path'), names = side.getByRole('group', { name: 'Series shown' }); await expect(names.getByRole('checkbox')).toHaveCount(4); await expect(bars).toHaveCount(12);
  await side.getByLabel('The first column holds names').check(); await expect(names.getByRole('checkbox')).toHaveCount(3); await expect(bars).toHaveCount(9); await expect(chart.locator('.lines text').filter({ hasText: /^2022$/ })).toHaveCount(1);
  // A line stays the same series when one before it goes.
  await side.getByRole('group', { name: 'Draw as a line' }).getByLabel('Beans').check(); await expect(bars).toHaveCount(6); await names.getByLabel('Maize').uncheck(); await expect(bars).toHaveCount(3); await expect(side.getByRole('group', { name: 'Draw as a line' }).getByLabel('Beans')).toBeChecked(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/series.png` });
  await names.getByLabel('Rice').uncheck(); await expect(names.getByLabel('Beans')).toBeDisabled(); await names.getByLabel('Rice').check(); await saved(page);
  await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Excel/ }).click()]), c = (await importXlsx(new Uint8Array(await readFile(await file.path())))).workbook.sheets[0]!.charts[0]!; expect([c.range, c.skip, c.first, c.lines]).toEqual(['A1:D4', [2], 'names', [1]]);
  await page.reload(); await expect(bars).toHaveCount(3);
});
test('rules about typing, links, small charts and tidying a list', async ({ page, context }) => {
  await register(page); await start(page); await sales(page); const tool = async (menu: string, item: string) => { await page.getByRole('button', { name: menu, exact: true }).click(); await page.getByRole('menuitem', { name: item }).click(); }, dialog = page.getByRole('dialog');
  // Typing: refused with a reason, or only warned about.
  await go(page, 'F2:F9'); await tool('Data tools', 'What may be typed here'); await dialog.getByLabel('Allow').first().selectOption('whole'); await dialog.getByLabel('Lowest').fill('1'); await dialog.getByRole('button', { name: 'Save' }).click(); await expect(dialog.getByRole('alert')).toHaveText('Fill in both limits.'); await dialog.getByLabel('Highest').fill('31'); await dialog.getByLabel('Hint when').fill('Day of the month'); await dialog.getByRole('button', { name: 'Save' }).click();
  await go(page, 'F2'); await expect(page.locator('.cell-card')).toHaveText('Day of the month'); await page.keyboard.type('45'); await page.keyboard.press('Enter'); await expect(page.getByRole('alert')).toHaveText('Type a whole number between 1 and 31.'); await page.keyboard.press('Escape'); await enter(page, 'F2', '30'); await expect(cell(page, 'F2')).toHaveText('30');
  await go(page, 'F2:F9'); await tool('Data tools', 'What may be typed here'); await expect(dialog.getByLabel('Highest')).toHaveValue('31'); await dialog.getByLabel('Only warn').check(); await dialog.getByRole('button', { name: 'Save' }).click(); await go(page, 'F3'); await page.keyboard.type('45'); await page.keyboard.press('Enter'); await expect(page.getByRole('alert')).toContainText('Press Enter again to keep it.'); await page.keyboard.press('Enter'); await expect(cell(page, 'F3')).toHaveText('45');
  await go(page, 'F3'); await expect(page.locator('.status')).toContainText('between 1 and 31');
  // Links
  await go(page, 'G1'); await tool('More tools', 'Link'); await dialog.getByLabel('Leads to').fill('javascript:alert(1)'); await dialog.getByRole('button', { name: 'Save' }).click(); await expect(dialog.getByRole('alert')).toBeVisible(); await dialog.getByLabel('Leads to').fill('B5'); await dialog.getByLabel('Text in the cell').fill('Last one'); await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(cell(page, 'G1')).toHaveText('Last one'); await page.locator('.cell-card button').click(); await expect(page.getByLabel('Place. Type one to go there')).toHaveValue('B5');
  await context.route('https://example.org/**', (r) => r.fulfill({ body: 'opened' })); await enter(page, 'G2', 'https://example.org/x'); const [tab] = await Promise.all([page.waitForEvent('popup'), cell(page, 'G2').click({ modifiers: ['Control'] })]); expect(tab.url()).toBe('https://example.org/x'); await tab.close();
  // Small charts
  await go(page, 'D2:D5'); await tool('More tools', 'Small charts'); await dialog.getByLabel('Kind of chart').selectOption('column'); await dialog.getByRole('button', { name: 'Add', exact: true }).click(); await expect(cell(page, 'D6').locator('.spark rect')).toHaveCount(4); await page.keyboard.press('Control+z'); await expect(cell(page, 'D6').locator('.spark')).toHaveCount(0);
  // Lists
  await go(page, 'A2'); await tool('Data tools', 'Remove duplicates'); for (const n of ['Product', 'Date', 'Sales']) await dialog.getByLabel(n).uncheck(); for (const n of ['30', 'Last one', 'Column E']) if (await dialog.getByLabel(n).count()) await dialog.getByLabel(n).uncheck(); await dialog.getByRole('button', { name: 'Remove', exact: true }).click(); await expect(page.getByText('2 repeated rows were removed.')).toBeVisible(); await expect(cell(page, 'A4')).toHaveText(''); await page.getByRole('button', { name: 'Undo' }).last().click(); await expect(cell(page, 'A4')).toHaveText('Lagos');
  await enter(page, 'A10', 'ama   mensah', 'kofi boateng'); await go(page, 'A10:A11'); await tool('Data tools', 'Remove extra spaces'); await tool('Data tools', 'Each Word'); await expect(cell(page, 'A10')).toHaveText('Ama Mensah'); await tool('Data tools', 'Split text'); await expect(dialog.getByRole('cell', { name: 'Boateng' })).toBeVisible(); await dialog.getByRole('button', { name: 'Split', exact: true }).click(); await expect(cell(page, 'B11')).toHaveText('Boateng');
  // The input that gives a result
  await enter(page, 'A13', '100'); await enter(page, 'B13', '=A13*1.2'); await go(page, 'B13'); await tool('Data tools', 'Find the right number'); await dialog.getByLabel('Should give').fill('300'); await dialog.getByLabel('By changing').fill('A13'); await dialog.getByRole('button', { name: 'Find' }).click(); await expect(cell(page, 'A13')).toHaveText('250'); await expect(cell(page, 'B13')).toHaveText('300');
});

test('comments on cells: two people talk, the comment follows its cell, and it goes to Excel', async ({ browser }) => {
  const [a, b] = await Promise.all([person(browser, 'Ama Mensah'), person(browser, 'Kofi Boateng')]);
  await start(a.page); await enter(a.page, 'B2', '500'); await go(a.page, 'B2'); await a.page.keyboard.press('Shift+F2'); await a.page.getByLabel('Your comment').fill('Is this number right?'); await a.page.getByRole('complementary').getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(cell(a.page, 'B2').locator('.noted')).toBeVisible(); await saved(a.page);
  await a.page.getByRole('button', { name: 'Share' }).click(); await a.page.getByLabel('Email of a Baobab user').fill(b.email); await a.page.getByRole('dialog').getByRole('button', { name: 'Share', exact: true }).click(); await expect(a.page.locator('.people-list')).toContainText('Kofi'); await a.page.getByRole('button', { name: 'Done', exact: true }).click();
  await b.page.goto(a.page.url()); await cell(b.page, 'B2').hover(); await expect(b.page.locator('.note-card')).toContainText('Is this number right?');
  await b.page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Comments' }).click(); await b.page.getByLabel('Reply').fill('Yes, I checked.'); await b.page.keyboard.press('Enter'); await expect(a.page.locator('.said')).toHaveCount(2);
  // Only the writer or the owner may delete, and rows put in above move the comment with its cell.
  await expect(b.page.getByRole('button', { name: 'Delete comment' })).toHaveCount(1); await expect(a.page.getByRole('button', { name: 'Delete comment' })).toHaveCount(2);
  await go(a.page, 'A1'); await a.page.keyboard.press('Shift+F10'); await a.page.getByRole('menuitem', { name: 'Insert a row above' }).click(); await expect(cell(b.page, 'B3').locator('.noted')).toBeVisible();
  await b.page.getByRole('button', { name: 'Mark as done' }).click(); await expect(cell(a.page, 'B3').locator('.noted')).toHaveCount(0); await saved(b.page); await saved(a.page);
  await a.page.getByRole('button', { name: /Download/ }).first().click(); const [file] = await Promise.all([a.page.waitForEvent('download'), a.page.getByRole('menuitem', { name: /Excel/ }).click()]);
  const back = await importXlsx(new Uint8Array(await readFile(await file.path()))); expect(back.workbook.sheets[0]!.notes!.map((n) => n.text).join(' ')).toContain('Yes, I checked.');
  await a.context.close(); await b.context.close();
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

test('a table: names in formulas, new rows by themselves, totals, and back from Excel', async ({ page }) => {
  await register(page); await start(page); await page.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'Item\tQty\tPrice\nTea\t2\t300\nRice\t5\t1000'); document.querySelector('.grid-focus')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await expect(cell(page, 'C3')).toHaveText('1000');
  await go(page, 'B2'); await page.getByRole('button', { name: 'Table', exact: true }).click(); await expect(page.getByLabel('Cells', { exact: true })).toHaveValue('A1:C3'); await page.getByRole('button', { name: 'Make a table' }).click();
  // The columns are offered while typing, one formula fills the column, and Tab in the last cell begins a row.
  await enter(page, 'D1', 'Worth'); await go(page, 'D2'); await page.keyboard.type('=[@Q'); await expect(page.getByRole('option', { name: 'Qty' })).toBeVisible(); await page.keyboard.press('Tab'); await page.keyboard.type('*[@Pr'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await expect(cell(page, 'D3')).toHaveText('5000');
  await go(page, 'D3'); await page.keyboard.press('Tab'); for (const v of ['Oil', '4', '900']) { await page.keyboard.type(v); await page.keyboard.press('Tab'); } await expect(cell(page, 'D4')).toHaveText('3600');
  await enter(page, 'F1', '=SUM(Table1[Worth])'); await expect(cell(page, 'F1')).toHaveText('9200'); await enter(page, 'A5', 'Milk'); await enter(page, 'B5', '10'); await enter(page, 'C5', '50'); await expect(cell(page, 'F1')).toHaveText('9700');
  await go(page, 'A2'); await page.getByRole('button', { name: 'Table', exact: true }).click(); const panel = page.locator('.panel-side'); await panel.getByLabel('Name').click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('Stock'); await panel.getByLabel('Name').press('Enter'); await panel.getByLabel('Totals in the last row').check(); await expect(cell(page, 'D6')).toHaveText('9700');
  await panel.locator('.chip', { hasText: 'Qty' }).getByRole('combobox').selectOption('largest'); await expect(cell(page, 'B6')).toHaveText('10'); await go(page, 'F1'); await expect(bar(page)).toHaveValue('=SUM(Stock[Worth])');
  // Hidden rows do not count in the totals.
  await page.getByRole('button', { name: 'Filter Item' }).click(); await page.getByRole('dialog', { name: 'Filter' }).getByLabel('Rice').uncheck(); await page.getByRole('dialog', { name: 'Filter' }).getByRole('button', { name: 'Apply' }).click(); await expect(cell(page, 'D6')).toHaveText('4700'); await expect(cell(page, 'F1')).toHaveText('9700');
  await saved(page); await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Excel spreadsheet (.xlsx)' }).click()]);
  const { workbook, warnings } = await importXlsx(new Uint8Array(await readFile((await file.path())!)), 'x'); expect(warnings).toEqual([]); expect(workbook.sheets[0]!.tables).toMatchObject([{ name: 'Stock', range: 'A1:D6', look: 'blue', totals: 1 }]);
});

test('a phone: tap a cell, tap again to type, and no sideways scrolling of the page', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 380, height: 740 }, hasTouch: true, isMobile: true }), page = await context.newPage(); page.on('pageerror', (e) => { throw e; });
  await register(page); await start(page, 'Shop stock');
  await cell(page, 'A5').tap(); await expect(page.locator('.cell-box.cell')).toHaveCount(0); await cell(page, 'A5').tap(); await page.keyboard.type('Rice'); await page.keyboard.press('Enter'); await expect(cell(page, 'A5')).toHaveText('Rice');
  await cell(page, 'B5').tap(); await bar(page).tap(); await page.keyboard.type('12'); await page.keyboard.press('Enter'); await expect(cell(page, 'B5')).toHaveText('12');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await context.close();
});

test('a large sheet opens and answers quickly', async ({ page }) => {
  const n = 10_000, lines = ['Day,Shop,Amount', ...Array.from({ length: n }, (_, i) => `${i + 1},Shop ${i % 7},${(i * 37) % 1000}`)]; await register(page);
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await choose.setFiles({ name: 'sales.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) });
  await expect(cell(page, 'A2')).toHaveText('1', { timeout: 20_000 }); await enter(page, 'E1', '=SUMIF(B2:B10001,"Shop 3",C2:C10001)');
  let sum = 0; for (let i = 0; i < n; i++) if (i % 7 === 3) sum += (i * 37) % 1000; await expect(cell(page, 'E1')).toHaveText(String(sum));
  await go(page, 'A10001'); await expect(cell(page, 'A10001')).toHaveText(String(n)); expect(await page.locator('.cell').count()).toBeLessThan(1200);
});

const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
test('pictures: added, moved, described, and carried through an Excel file', async ({ page }) => {
  await register(page); await start(page); await go(page, 'B3');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('toolbar').getByRole('button', { name: 'Picture', exact: true }).click()]); await chooser.setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: DOT });
  const box = page.locator('.on-sheet'), seen = box.locator('img'); await expect(seen).toBeVisible(); const at = (await box.boundingBox())!, home = (await cell(page, 'B3').boundingBox())!; expect(Math.abs(at.x - home.x) + Math.abs(at.y - home.y)).toBeLessThan(4);
  await page.getByLabel('What the picture shows').fill('A dot'); await page.getByLabel('Width', { exact: true }).fill('120'); await page.keyboard.press('Enter'); await expect(seen).toHaveAttribute('alt', 'A dot'); await expect.poll(async () => { const b = (await box.boundingBox())!; return [Math.round(b.width), Math.round(b.height)]; }).toEqual([120, 120]);
  // Pulled with the pointer, then a step with the keyboard.
  const b = (await box.boundingBox())!; await page.mouse.move(b.x + 40, b.y + 60); await page.mouse.down(); await page.mouse.move(b.x + 140, b.y + 110, { steps: 4 }); await page.mouse.up(); await page.keyboard.press('ArrowRight'); await expect.poll(async () => Math.round((await box.boundingBox())!.x - b.x)).toBe(110);
  // It goes along when a row is put in above it.
  await go(page, 'A1'); const y = (await box.boundingBox())!.y; await page.keyboard.press('Shift+F10'); await page.getByRole('menuitem', { name: 'Insert a row above' }).click(); await expect.poll(async () => (await box.boundingBox())!.y).toBeGreaterThan(y + 10); await saved(page);
  await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Excel/ }).click()]), bytes = await readFile((await file.path())!); expect(Object.keys(unzipSync(new Uint8Array(bytes)))).toContain('xl/media/image1.png');
  await page.goto('/'); const [open] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await open.setFiles({ name: 'again.xlsx', mimeType: XLSX, buffer: bytes }); await expect(page.getByRole('img', { name: 'A dot' })).toBeVisible();
  await page.getByRole('button', { name: 'Change the picture A dot' }).focus(); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Delete picture' }).click(); await expect(box).toHaveCount(0);
});

test('a picture on a sheet is cut, turned, mirrored and framed, also in the Excel file', async ({ page }) => {
  await register(page); await start(page); await go(page, 'B3'); const box = page.locator('.on-sheet'), side = page, size = async () => { const b = (await box.boundingBox())!; return [Math.round(b.width), Math.round(b.height)]; };
  const drawn = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 100; const g = c.getContext('2d')!; for (const [i, x] of ['#1b63d1', '#d69e2e', '#1c7c4a'].entries()) { g.fillStyle = x; g.fillRect(i * 100, 0, 100, 100); g.fillStyle = '#fff'; g.font = '60px sans-serif'; g.fillText('ABC'[i]!, i * 100 + 28, 72); } return c.toDataURL('image/png').split(',')[1]!; }), 'base64');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('toolbar').getByRole('button', { name: 'Picture', exact: true }).click()]); await chooser.setFiles({ name: 'abc.png', mimeType: 'image/png', buffer: drawn }); await expect(box.locator('img')).toBeVisible(); const [w, h] = await size();
  await side.getByRole('button', { name: 'Cut…' }).click(); const says = page.getByRole('dialog', { name: 'Cut the edges' }); await says.getByLabel('Left').fill('0'); await says.getByLabel('Right').fill('33.33'); await says.getByRole('button', { name: 'Save' }).click(); await expect.poll(async () => Math.abs((await size())[0]! - w! * 0.6667)).toBeLessThan(2); expect((await size())[1]).toBe(h);
  const [cw, ch] = await size(); await side.getByRole('button', { name: 'Turn to the right' }).click(); await expect.poll(size).toEqual([ch, cw]); await side.getByRole('button', { name: 'Rounded' }).click(); await side.getByRole('button', { name: 'Black' }).click(); await expect(box.locator('.cut-picture > span')).toHaveCSS('outline-color', 'rgb(26, 32, 44)'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sheetpic.png` }); await saved(page);
  await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Excel/ }).click()]), bytes = await readFile((await file.path())!); if (process.env.SHOTS) await writeFile(`${process.env.SHOTS}/sheetpic.xlsx`, bytes); const xml = Buffer.from(unzipSync(new Uint8Array(bytes))['xl/drawings/drawing1.xml']!).toString(); expect(xml).toContain('rot="5400000"'); expect(xml).toMatch(/<a:srcRect l="0" t="0" r="333\d0" b="0"\/>/);
  await page.getByRole('button', { name: 'Undo' }).click(); await expect(box.locator('.cut-picture > span')).not.toHaveCSS('outline-color', 'rgb(26, 32, 44)');
});

test('a locked sheet can only be filled in where that is meant', async ({ page }) => {
  await register(page); await start(page); await enter(page, 'A1', 'Name', 'Town'); await go(page, 'B1:B2');
  await page.getByRole('button', { name: 'This sheet' }).click(); const lock = page.getByRole('menuitem', { name: 'Lock this sheet' }); await expect(lock).toBeInViewport({ ratio: 1 }); await lock.click();
  const field = page.getByLabel('Cells that may still be filled in'); await expect(field).toBeFocused(); await expect(field).toHaveValue('B1:B2'); await field.fill('nonsense!'); await page.getByRole('button', { name: 'Lock', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('Write places such as'); await field.fill('B1:B2'); await page.keyboard.press('Enter'); await expect(page.getByRole('dialog')).toHaveCount(0);
  await go(page, 'A1'); await page.keyboard.type('x'); await expect(page.getByText('This part of the sheet is locked.')).toBeVisible(); await page.keyboard.press('Delete'); await expect(cell(page, 'A1')).toHaveText('Name'); await enter(page, 'B1', 'Ama', 'Accra'); await expect(cell(page, 'B2')).toHaveText('Accra');
  await saved(page); await page.reload(); await go(page, 'A2'); await page.keyboard.press('Delete'); await expect(cell(page, 'A2')).toHaveText('Town');
  await page.getByRole('button', { name: 'This sheet' }).click(); await page.getByRole('menuitem', { name: 'Unlock, or change what is locked' }).click(); await page.getByRole('button', { name: 'Unlock' }).click(); await go(page, 'A2'); await page.keyboard.press('Delete'); await expect(cell(page, 'A2')).toHaveText('');
});

test('groups fold away, also for a reader, and a pivot number shows the rows behind it', async ({ browser }) => {
  const ama = await person(browser, 'Ama Mensah'), kofi = await person(browser, 'Kofi Boateng'), { page } = ama, k = kofi.page; await start(page);
  await enter(page, 'A1', 'Shop', 'Accra', 'Lagos', 'Accra', 'End'); await enter(page, 'B1', 'Sales', '4', '5', '9'); await go(page, 'A2:A4'); await page.keyboard.press('Alt+Shift+ArrowRight');
  await page.getByRole('button', { name: 'Fold rows 2–4' }).click(); await expect(cell(page, 'A3')).toHaveCount(0); await expect(cell(page, 'A5')).toHaveText('End'); await saved(page);
  await page.getByRole('button', { name: 'Share' }).click(); await page.getByLabel('Email of a Baobab user').fill(kofi.email); await page.getByRole('dialog').getByRole('button', { name: 'Share', exact: true }).click(); await page.getByLabel('What Kofi Boateng can do').selectOption('viewer'); await page.getByRole('button', { name: 'Done' }).click();
  await k.goto(page.url()); await k.getByRole('button', { name: 'Open rows 2–4' }).click(); await expect(cell(k, 'A3')).toHaveText('Lagos'); await expect(cell(page, 'A3')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show rows to level 2' }).click(); await expect(cell(page, 'A3')).toHaveText('Lagos'); await go(page, 'A2:A4'); await page.keyboard.press('Alt+Shift+ArrowLeft'); await expect(page.getByRole('button', { name: 'Fold rows 2–4' })).toHaveCount(0);
  await go(page, 'A5'); await page.keyboard.press('Delete'); await go(page, 'A1:B4'); await page.getByRole('toolbar').getByRole('button', { name: 'Pivot table' }).click(); await expect(cell(page, 'A2')).toHaveText('Accra'); await expect(cell(page, 'B2')).toHaveText('13');
  await cell(page, 'B2').dblclick(); await expect(page.getByRole('tab', { name: 'Rows behind B2' })).toHaveAttribute('aria-selected', 'true'); await expect(cell(page, 'A1')).toHaveText('Shop'); await expect(cell(page, 'B2')).toHaveText('4'); await expect(cell(page, 'B3')).toHaveText('9'); await expect(cell(page, 'A4')).toHaveText('');
  await ama.context.close(); await kofi.context.close();
});

test('several areas are chosen with Ctrl, formatted, added up and deleted together', async ({ page }) => {
  await register(page); await start(page); await enter(page, 'A1', 'Item', '1', '2', '3', '4'); await enter(page, 'C1', 'Other', '10', '20', '30', '40'); const status = page.locator('.status'), click = async (a: string) => { const b = (await cell(page, a).boundingBox())!; await page.keyboard.down('Control'); await page.mouse.click(b.x + 12, b.y + 9); await page.keyboard.up('Control'); };
  await drag(page, 'A2', 'A3'); await page.keyboard.down('Control'); await drag(page, 'C3', 'C4'); await page.keyboard.up('Control'); await expect(page.locator('.chosen').first()).toBeVisible(); await expect(status).toContainText('2 areas'); await expect(status).toContainText('Sum: 53'); await expect(page.getByLabel('Place. Type one to go there')).toHaveValue('A2:A3, C3:C4');
  await page.keyboard.press('Control+b'); for (const [a, w] of [['A2', '700'], ['C4', '700'], ['A4', '400'], ['C2', '400']] as const) await expect(cell(page, a).locator('.words')).toHaveCSS('font-weight', w); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/areas.png` });
  await click('A5'); await expect(status).toContainText('3 areas'); await click('A5'); await expect(status).toContainText('2 areas'); await page.keyboard.press('Control+c'); await expect(page.getByText('Areas can be copied together')).toBeVisible(); await page.keyboard.press('Escape'); await expect(status).not.toContainText('areas');
  // The numbers of rows, and in a formula.
  const rows = page.locator('.heads.down .head'); await rows.nth(1).click(); await rows.nth(3).click({ modifiers: ['Control'] }); await cell(page, 'A2').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Delete 2 rows' }).click(); await expect(cell(page, 'A2')).toHaveText('2'); await expect(cell(page, 'A3')).toHaveText('4');
  await go(page, 'E1'); await page.keyboard.type('=SUM('); await drag(page, 'A2', 'A3'); await click('C2'); await expect(bar(page)).toHaveValue('=SUM(A2:A3,C2'); await page.keyboard.press('Enter'); await expect(cell(page, 'E1')).toHaveText('26');
  // The keyboard alone is enough.
  await go(page, 'A1'); await page.keyboard.press('Shift+F8'); await expect(status).toContainText('Choose more'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown'); await expect(page.getByLabel('Place. Type one to go there')).toHaveValue('A1, C1:C2');
});

test('filter buttons show one value, several or everything, for a table and for a pivot table', async ({ page }) => {
  await register(page); await start(page); await sales(page); await go(page, 'A2'); await page.getByRole('toolbar').getByRole('button', { name: 'Table', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Make a table' }).click();
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Tables' }).click(); const adder = page.getByLabel('Add to Filter buttons'), names = await adder.locator('option').allTextContents(); await adder.selectOption({ label: names[1]! });
  const box = page.locator('.slicer'), items = box.locator('.slicer-items button'); await expect(box).toBeVisible(); const all = await items.count(), first = items.first(), word = (await first.textContent())!; await first.click(); await expect(items.locator('visible=true').and(page.locator('[aria-pressed=true]'))).toHaveCount(1); const seen = await page.locator('.cell[aria-colindex="1"]').allTextContents(); expect(seen.slice(1).filter(Boolean).every((x) => x === word)).toBe(true);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/slicer.png` });
  await box.getByRole('button', { name: 'Choose several' }).click(); await items.nth(1).click(); await expect(box.locator('.slicer-items [aria-pressed=true]')).toHaveCount(2); expect(all).toBe(2); await expect(box.getByRole('button', { name: 'Show everything' })).toBeDisabled(); await items.nth(1).click(); await expect(box.locator('.slicer-items [aria-pressed=true]')).toHaveCount(1); await box.getByRole('button', { name: 'Show everything' }).click(); await expect(box.locator('.slicer-items [aria-pressed=true]')).toHaveCount(all);
  // It is moved by its heading and removed with a key.
  const b = (await box.locator('header b').boundingBox())!; await page.mouse.move(b.x + 5, b.y + 5); await page.mouse.down(); await page.mouse.move(b.x + 65, b.y + 85, { steps: 4 }); await page.mouse.up(); await expect.poll(async () => Math.round((await box.locator('header b').boundingBox())!.y - b.y)).toBe(80); await page.keyboard.press('Delete'); await expect(box).toHaveCount(0);
  // For a pivot table.
  await go(page, 'A2'); await page.getByRole('toolbar').getByRole('button', { name: 'Pivot table' }).click(); await expect(cell(page, 'A2')).toHaveText('Accra'); await page.getByLabel('Add to Filter buttons').selectOption({ label: names[1]! }); await box.getByRole('button', { name: 'Accra' }).click(); await expect(cell(page, 'A3')).not.toHaveText('Lagos'); await expect(cell(page, 'A2')).toHaveText('Accra'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/slicer2.png` });
  await saved(page); await page.reload(); await page.getByRole('tab', { name: 'Pivot table' }).click(); await box.getByRole('button', { name: 'Show everything' }).click(); await expect(cell(page, 'A3')).toHaveText('Lagos');
});

test('a timeline counts one month, several drawn over, or any two days', async ({ page }) => {
  await register(page); await start(page); await sales(page); await go(page, 'A2'); await page.getByRole('toolbar').getByRole('button', { name: 'Pivot table' }).click(); await expect(cell(page, 'B4')).toHaveText('200');
  await page.getByLabel('Add to Filter buttons').selectOption({ label: 'Date (timeline)' }); const line = page.getByRole('region', { name: 'Timeline of Date' }); await expect(line).toBeVisible(); const total = (n: string, at = 'B4') => expect(cell(page, at)).toHaveText(n);
  await line.getByLabel('Show the time in').selectOption('Months'); const jan = line.getByRole('button', { name: 'Jan 2026' }), feb = line.getByRole('button', { name: 'Feb 2026' }); await expect(feb).toHaveAttribute('aria-pressed', 'true'); await jan.click(); await total('150'); await expect(feb).toHaveAttribute('aria-pressed', 'false'); await expect(line).toContainText('1 Jan 2026 to 31 Jan 2026');
  // The keyboard goes along it, and with Shift takes more.
  await page.keyboard.press('Shift+ArrowRight'); await total('200'); await expect(line.getByLabel('To', { exact: true })).toHaveValue('2026-02-28'); await feb.click(); await total('50');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/timeline.png` });
  await line.getByLabel('Show the time in').selectOption('Days'); await line.getByRole('button', { name: 'Show everything' }).click(); await total('200'); const ten = line.getByRole('button', { name: '10 Jan 2026' }), fourteen = line.getByRole('button', { name: '14 Jan 2026' }); await ten.scrollIntoViewIfNeeded(); await ten.hover(); await page.mouse.down(); await fourteen.hover(); await expect(ten).toHaveAttribute('aria-pressed', 'true'); await page.mouse.up(); await total('100', 'B3');
  await line.getByLabel('To', { exact: true }).fill('2026-02-05'); await total('180'); await line.getByLabel('From', { exact: true }).fill(''); await expect(line).toContainText('up to 5 Feb 2026'); await expect(page.getByRole('region', { name: 'Only count' })).toContainText('up to 5 Feb 2026');
  await page.keyboard.press('Escape'); await saved(page); await page.reload(); await page.getByRole('tab', { name: 'Pivot table' }).click(); await expect(line).toContainText('up to 5 Feb 2026'); await line.getByRole('button', { name: 'Remove this timeline' }).click(); await expect(line).toHaveCount(0);
});

test('all templates at once, and a project plan that draws its own bars', async ({ page }) => {
  await register(page); await page.getByRole('button', { name: 'Spreadsheets', exact: true }).click(); const more = page.getByRole('button', { name: 'Show all templates' }), plan = page.getByRole('button', { name: 'Project plan', exact: true });
  await expect(plan).not.toBeInViewport(); await more.click(); await expect(page.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true'); await expect(plan).toBeInViewport(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/gallery.png` });
  await plan.click(); await expect(cell(page, 'A1')).toBeVisible(); await enter(page, 'A5', 'Dig'); await enter(page, 'C5', '2026-03-04'); await enter(page, 'D5', '10'); await enter(page, 'E5', '100%');
  const fill = (a: string) => cell(page, a).evaluate((e) => getComputedStyle(e).backgroundColor), green = 'rgb(159, 207, 179)'; await expect(cell(page, 'G4')).toHaveText('2 Mar'); await expect.poll(() => fill('G5')).toBe(green); expect(await fill('H5')).toBe(green); expect(await fill('I5')).not.toBe(green);
  // Words under the title run on past the column that is held. Once the rest has moved away they end there.
  const note = page.locator('.pane .words', { hasText: 'The bars draw themselves' }); await expect(note).toHaveCount(2); await page.locator('.grid').evaluate((e) => { e.scrollLeft = 400; }); await expect(note).toHaveCount(1);
});

test('functions are found by what they do, and the keys of Excel work', async ({ page }) => {
  await register(page); await start(page); await enter(page, 'A1', 'Region', 'North', 'South', 'North'); await enter(page, 'B1', 'Sales', '10', '20', '30');
  await go(page, 'D1'); await page.keyboard.press('Shift+F3'); const panel = page.locator('.function-list'); await page.getByLabel('Find a function').fill('loan payment'); await expect(panel.getByRole('button', { name: /^PMT/ })).toContainText('The payment per period for a loan.');
  await page.getByLabel('Find a function').fill(''); await page.getByRole('combobox', { name: /^Group/ }).selectOption('Engineering'); await expect(panel.getByRole('button', { name: /^CONVERT/ })).toBeVisible(); await expect(panel.getByRole('button', { name: /^SUM/ })).toHaveCount(0);
  await page.getByRole('combobox', { name: /^Group/ }).selectOption('Lists and tables'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/functions.png` }); await panel.getByRole('button', { name: /^GROUPBY/ }).click(); await expect(bar(page)).toHaveValue('=GROUPBY('); await expect(page.locator('.hint-box').first()).toContainText('Adds up a list per group');
  await page.keyboard.type('A1:A4,B1:B4,SUM)'); await page.keyboard.press('Enter'); await expect(cell(page, 'D1')).toHaveText('North'); await expect(cell(page, 'E1')).toHaveText('40'); await expect(cell(page, 'D3')).toHaveText('Total'); await expect(cell(page, 'E3')).toHaveText('60');
  await enter(page, 'G1', '=CONVERT(1,"mi","km")', '=LET(f,LAMBDA(x,x*2),f(21))'); await expect(cell(page, 'G1')).toHaveText('1.609344'); await expect(cell(page, 'G2')).toHaveText('42');
  // Formulas instead of results, and the places a formula uses.
  await go(page, 'G1'); await page.keyboard.press('Control+Backquote'); await expect(cell(page, 'G2')).toContainText('=LET(f'); await go(page, 'D1'); await expect(cell(page, 'D1')).toContainText('=GROUPBY'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/formulas.png` }); await page.keyboard.press('Control+Backquote'); await expect(cell(page, 'G2')).toHaveText('42');
  // Looks of numbers, the cell above, a border, a filter and rows by key.
  await go(page, 'B2'); await page.keyboard.press('Control+Shift+Digit1'); await expect(cell(page, 'B2')).toHaveText('10.00'); await page.keyboard.press('Control+Shift+Digit5'); await expect(cell(page, 'B2')).toHaveText('1000%'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await expect(cell(page, 'B2')).toHaveText('10');
  await go(page, 'B5'); await page.keyboard.press("Control+'"); await expect(bar(page)).toHaveValue('30'); await page.keyboard.press('Enter'); await expect(cell(page, 'B5')).toHaveText('30'); await go(page, 'C1'); await page.keyboard.press('Control+Shift+Semicolon'); await expect(bar(page)).toHaveValue(/^\d\d:\d\d$/); await page.keyboard.press('Escape');
  await go(page, 'A2'); await page.keyboard.press('Control+Alt+Equal'); await expect(cell(page, 'A2')).toHaveText(''); await expect(cell(page, 'A3')).toHaveText('North'); await page.keyboard.press('Control+Alt+Minus'); await expect(cell(page, 'A2')).toHaveText('North'); await page.keyboard.press('Control+Shift+L'); await expect(page.getByRole('button', { name: /^Filter/ }).first()).toBeVisible();
  await page.keyboard.press('Control+g'); await expect(page.getByLabel('Place. Type one to go there')).toBeFocused();
});
test('look ahead: a new sheet with a chart goes on with the list', async ({ page }) => {
  await register(page); await start(page);
  const at = (i: number) => 200 + 4 * i + [0, 8, 20, 34, 18, 2, -8, -20, -30, -18, -8, 2][i % 12]!, rows = Array.from({ length: 36 }, (_, i) => `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01\t${at(i)}`);
  await page.locator('.grid-focus').evaluate((el, text) => { const d = new DataTransfer(); d.setData('text/plain', text); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, ['Month\tSales', ...rows].join('\n')); await go(page, 'A3');
  const dialog = page.getByRole('dialog'), open = async () => { await page.getByRole('button', { name: 'Data tools', exact: true }).click(); await page.getByRole('menuitem', { name: 'Look ahead' }).click(); };
  await open(); await expect(dialog.getByLabel('Times')).toHaveValue('0'); await expect(dialog.getByLabel('Numbers to go on with')).toHaveValue('1'); await expect(dialog.getByLabel('How many steps')).toHaveValue('12'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ahead-1.png` }); await dialog.getByRole('button', { name: 'Make a sheet' }).click();
  await expect(page.getByRole('tab', { name: 'Forecast' })).toHaveAttribute('aria-selected', 'true'); await expect(page.locator('.sheet-area figure')).toBeVisible(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ahead-2.png` });
  await go(page, 'C39'); await expect(cell(page, 'A39')).toHaveText('2026-02-01'); await expect(cell(page, 'C39')).toHaveText('356'); await saved(page);
  await page.getByRole('tab', { name: 'Forecast' }).focus(); await go(page, 'J1'); await open(); await expect(dialog).toBeVisible();
});

test('text boxes and shapes: written in on the sheet, showing a cell, moved with keys, and in the Excel file', async ({ page }) => {
  await register(page); await start(page); await enter(page, 'A1', 'Sales', '120'); await go(page, 'C3'); const tools = page.getByRole('toolbar'), shapes = page.locator('.on-sheet .sheet-shape');
  await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.getByRole('button', { name: 'Text box', exact: true }).click(); await expect(page.getByLabel('Words in the shape')).toBeFocused(); await page.keyboard.type('Best month'); await page.keyboard.press('Enter'); await page.keyboard.type('so far'); await page.keyboard.press('Escape');
  await expect(shapes.first()).toHaveText('Best month\nso far', { useInnerText: true }); await expect(cell(page, 'C3')).toHaveText('');
  // A second one shows a cell, and changes with it.
  await go(page, 'F3'); await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.getByRole('button', { name: 'Circle or oval' }).click(); await expect(page.getByLabel('Words in the shape')).toBeFocused(); await page.keyboard.type('=A2'); await page.keyboard.press('Escape'); await expect(shapes.nth(1)).toHaveText('120');
  await enter(page, 'A2', '=100+45'); await expect(shapes.nth(1)).toHaveText('145');
  const box = page.locator('.on-sheet').nth(1), was = (await box.boundingBox())!; await box.click({ position: { x: 20, y: 70 } }); await page.keyboard.press('ArrowDown'); await expect.poll(async () => Math.round((await box.boundingBox())!.y - was.y)).toBe(10); await page.keyboard.press('Shift+ArrowRight'); await expect.poll(async () => Math.round((await box.boundingBox())!.width - was.width)).toBe(10);
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Shapes' }).click(); const side = page.getByRole('complementary'); await side.getByRole('combobox', { name: 'Shape', exact: true }).selectOption('star'); await side.getByRole('button', { name: 'Filling' }).click(); await page.getByRole('button', { name: '#f0b429' }).click(); await side.getByLabel('Text size').selectOption('20'); await side.getByRole('button', { name: 'Bold' }).click(); await expect(box.locator('.sheet-shape path')).toHaveAttribute('fill', '#f0b429');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/shapes.png` });
  await side.getByRole('button', { name: 'Make a copy' }).click(); await expect(shapes).toHaveCount(3); await page.locator('.on-sheet.on').click({ position: { x: 40, y: 60 } }); await page.keyboard.press('Delete'); await expect(shapes).toHaveCount(2); await page.keyboard.press('Control+z'); await expect(shapes).toHaveCount(3); await page.keyboard.press('Control+y'); await expect(shapes).toHaveCount(2);
  await saved(page); const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Excel/ }).click(); })()]); if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/shapes.xlsx`);
  const { workbook, warnings } = await importXlsx(new Uint8Array(await readFile((await file.path())!))); expect(warnings).toEqual([]); expect(workbook.sheets[0]!.shapes!.map((x) => [x.shape, x.text, x.fill])).toEqual([['rect', 'Best month\nso far', '#ffffff'], ['star', '145', '#f0b429']]);
  await page.reload(); await expect(shapes.nth(1)).toHaveText('145');
});

test('lines hang on shapes, follow them, have corners, and Excel gets them', async ({ page }) => {
  await register(page); await start(page); const tools = page.getByRole('toolbar'), side = page.getByRole('complementary'), add = async (name: string) => { await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.getByRole('button', { name, exact: true }).click(); }, forms = page.locator('.on-sheet:not(.rod)'), rod = page.locator('.on-sheet.rod'), box = async (l: Locator) => (await l.boundingBox())!;
  const shape = async (cell: string, name: string, says: string) => { await go(page, cell); await add(name); await expect(page.getByLabel('Words in the shape')).toBeFocused(); await page.keyboard.type(says); await page.keyboard.press('Escape'); };
  await shape('B2', 'Rectangle', 'Order'); await shape('E9', 'Diamond', 'Paid?');
  // With the first shape chosen, a new arrow goes from it to the next one.
  await forms.first().click({ position: { x: 100, y: 12 } }); await add('Arrow with corners'); await expect(side.getByLabel('Starts at')).toHaveValue(/./); await expect(side.getByLabel('Starts at').locator('option:checked')).toHaveText('Order'); await expect(side.getByLabel('Ends at').locator('option:checked')).toHaveText('Paid?'); await expect(side.getByRole('combobox', { name: /^Form/ })).toHaveValue('elbow');
  const joined = async (a: Side, b: Side) => { const [p, q, r] = [await box(forms.first()), await box(forms.nth(1)), await box(rod)], at = (z: typeof p, s: number) => [s === 1 ? z.x : s === 3 ? z.x + z.width : z.x + z.width / 2, s === 0 ? z.y : s === 2 ? z.y + z.height : z.y + z.height / 2], [m, n] = [at(p, a), at(q, b)]; return Math.max(Math.abs(Math.min(m[0]!, n[0]!) - r.x), Math.abs(Math.max(m[0]!, n[0]!) - r.x - r.width), Math.abs(Math.min(m[1]!, n[1]!) - r.y), Math.abs(Math.max(m[1]!, n[1]!) - r.y - r.height)); };
  type Side = 0 | 1 | 2 | 3; const from = Number(await side.getByLabel('Side').first().inputValue()) as Side, to = Number(await side.getByLabel('Side').nth(1).inputValue()) as Side; expect([[3, 1], [2, 0]]).toContainEqual([from, to]); await expect.poll(() => joined(from, to)).toBeLessThan(3); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/flow1.png` });
  // The line follows while the shape is still being pulled, and afterwards.
  const f = await box(forms.nth(1)); await page.mouse.move(f.x + f.width / 2, f.y + 40); await page.mouse.down(); await page.mouse.move(f.x + f.width / 2 - 60, f.y + 100, { steps: 6 }); await expect.poll(() => joined(from, to)).toBeLessThan(3); expect(Math.abs((await box(forms.nth(1))).y - f.y - 60)).toBeLessThan(3); await page.mouse.up(); await expect.poll(() => joined(from, to)).toBeLessThan(3);
  // An end is pulled off and lands on another side; cells under the empty part of the line can still be chosen.
  const ends = page.locator('.rod-end'), r = await box(rod); await page.mouse.click(r.x + r.width - 4, r.y + 4); await expect(ends).toHaveCount(0); await expect(page.getByLabel(/^Place/)).toHaveValue(/^[A-Z]+\d+$/); await page.mouse.click(from === 3 ? r.x + 16 : r.x + 1, from === 3 ? r.y + 1 : r.y + 16); await expect(ends).toHaveCount(2);
  const e = await box(ends.nth(1)), g = await box(forms.nth(1)), goal = from === 3 ? [g.x + g.width / 2, g.y + 3] : [g.x + 3, g.y + g.height / 2]; await page.mouse.move(e.x + 6, e.y + 6); await page.mouse.down(); await page.mouse.move(goal[0]!, goal[1]!, { steps: 8 }); await expect(page.locator('.rod-dock')).toHaveCount(4); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/flow2.png` }); await page.mouse.up(); await expect(page.locator('.rod-dock')).toHaveCount(0); const now = from === 3 ? 0 : 1; await expect.poll(() => joined(from, now)).toBeLessThan(3);
  await saved(page); const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Excel/ }).click(); })()]); if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/flow.xlsx`); const { workbook, warnings } = await importXlsx(new Uint8Array(await readFile((await file.path())!))), list = workbook.sheets[0]!.shapes!; expect(warnings).toEqual([]); expect(list[2]).toMatchObject({ bend: 'elbow', end: 1, from: { id: list[0]!.id, side: from }, to: { id: list[1]!.id, side: now } });
  // The panel lets go of an end; without its shape the line stays.
  await page.reload(); await expect.poll(() => joined(from, now)).toBeLessThan(3); await forms.first().click({ position: { x: 100, y: 12 } }); await page.keyboard.press('Delete'); await expect(forms).toHaveCount(1); await expect(rod).toHaveCount(1);
});
test('lines and arrows lie on the sheet, shapes are turned and throw a shadow, and Excel gets them', async ({ page }) => {
  await register(page); await start(page); await go(page, 'B3'); const tools = page.getByRole('toolbar'), side = page.getByRole('complementary'), rod = page.locator('.on-sheet').first(), add = async (name: string) => { await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.getByRole('button', { name, exact: true }).click(); };
  await add('Arrow'); await expect(rod.getByRole('img', { name: 'Arrow' })).toBeVisible(); await side.getByLabel('Arrow at the beginning').check(); await expect(rod.locator('.sheet-shape path:not(.reach)')).toHaveCount(3); await side.getByLabel('Kind of line').selectOption('dash'); await expect(rod.locator('.sheet-shape path').first()).toHaveAttribute('stroke-dasharray', /\d/);
  // Made higher with the keys it slants, and it can be told to go up.
  await rod.click({ position: { x: 60, y: 8 } }); for (let n = 0; n < 6; n++) await page.keyboard.press('Shift+ArrowDown'); await expect(side.getByLabel('The way it goes')).toHaveValue('down'); await side.getByLabel('The way it goes').selectOption('up'); expect((await rod.boundingBox())!.height).toBeGreaterThan(60);
  await go(page, 'E8'); await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.locator('.sheet-shapes').first().getByRole('button', { name: 'Arrow right', exact: true }).click(); await expect(page.getByLabel('Words in the shape')).toBeFocused(); await page.keyboard.type('North'); await page.keyboard.press('Escape'); const form = page.locator('.on-sheet').nth(1); await form.click({ position: { x: 100, y: 50 } }); await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Shapes' }).click(); if (!(await side.getByText(/^Turned by/).count())) await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Shapes' }).click();
  await side.getByLabel(/^Turned by/).fill('270'); await side.getByLabel('Shadow').check(); await expect(form).toHaveCSS('transform', /matrix\(/); const was = (await form.boundingBox())!, grip = (await form.locator('.grip').boundingBox())!; expect(was.height).toBeGreaterThan(was.width);
  // The grip of a turned shape pulls the way the pointer goes, and the corner across from it stays.
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2); await page.mouse.down(); await page.mouse.move(grip.x + grip.width / 2 + 40, grip.y + grip.height / 2 - 30, { steps: 5 }); await page.mouse.up(); await expect.poll(async () => { const b = (await form.boundingBox())!; return [b.width - was.width, b.height - was.height, b.x - was.x, b.y + b.height - was.y - was.height].map(Math.round).map((n) => Math.abs(n) < 2 ? 0 : n); }).toEqual([40, 30, 0, 0]); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/turned.png` });
  await saved(page); const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Excel/ }).click(); })()]); if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/turned.xlsx`); const { workbook, warnings } = await importXlsx(new Uint8Array(await readFile((await file.path())!))); expect(warnings).toEqual([]); expect(workbook.sheets[0]!.shapes).toMatchObject([{ way: 'up', start: 1, end: 1, dash: 'dash' }, { turn: 270, shadow: 1, text: 'North' }]);
  await page.reload(); await expect(rod.getByRole('img', { name: 'Arrow' })).toBeVisible();
});

test('one word of a cell looks different: chosen while typing, seen at once, kept by a change, and in the Excel file', async ({ page }) => {
  await register(page); await start(page); await go(page, 'B2'); const tools = page.getByRole('toolbar'), at = cell(page, 'B2'), box = page.getByRole('textbox', { name: 'Edit cell' }), choose = (a: number, b: number) => box.evaluate((el: HTMLTextAreaElement, [x, y]) => { el.setSelectionRange(x!, y!); el.dispatchEvent(new Event('select', { bubbles: true })); }, [a, b]);
  await page.keyboard.type('Area in m2'); await choose(0, 4); await page.keyboard.press('Control+b'); await expect(page.locator('.typed-parts span').first()).toHaveText('Area'); await tools.getByRole('button', { name: 'Text colour' }).click(); await page.getByRole('button', { name: '#c2410c' }).or(page.locator('.swatches button').nth(4)).first().click();
  await expect(box).toBeFocused(); await choose(9, 10); await tools.getByRole('button', { name: 'More text formatting' }).click(); await page.getByRole('menuitem', { name: 'Superscript' }).click(); await expect(box).toBeFocused(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/runs1.png` }); await page.keyboard.press('Enter');
  const parts = at.locator('.words span span'); await expect(parts).toHaveText(['Area', ' in m', '2']); await expect(parts.first()).toHaveCSS('font-weight', '700'); await expect(parts.nth(2)).toHaveCSS('vertical-align', 'super'); await expect(parts.nth(1)).toHaveCSS('font-weight', '400');
  await at.dblclick(); await page.keyboard.press('Home'); await page.keyboard.type('My '); await page.keyboard.press('Enter'); await expect(at).toHaveText('My Area in m2'); await expect(parts.last()).toHaveText('2'); await page.keyboard.press('Control+z'); await expect(parts).toHaveText(['Area', ' in m', '2']);
  await go(page, 'B2'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/runs2.png` }); await tools.getByRole('button', { name: 'Bold', exact: true }).click(); await tools.getByRole('button', { name: 'Bold', exact: true }).click(); await expect(parts.first()).toHaveCSS('font-weight', '400');
  await saved(page); const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Excel/ }).click(); })()]);
  const { workbook } = await importXlsx(new Uint8Array(await readFile((await file.path())!))); expect(workbook.sheets[0]!.cells.B2!.s!.runs!.at.at(-1)).toEqual([9, 10, { up: 1 }]); await page.reload(); await expect(parts.last()).toHaveText('2');
});

test('single words in a shape: with the toolbar while writing, kept in the file and in Excel', async ({ page }) => {
  await register(page); await start(page); await go(page, 'B3'); const tools = page.getByRole('toolbar'), shape = page.locator('.on-sheet .sheet-shape').first(), words = page.getByLabel('Words in the shape'), look = (text: string) => shape.locator('.words span span').filter({ hasText: text });
  await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.getByRole('button', { name: 'Text box', exact: true }).click(); await expect(words).toBeFocused(); await page.keyboard.type('Harvest is '); await page.keyboard.press('Control+b'); await page.keyboard.type('good'); await page.keyboard.press('Control+b'); await page.keyboard.type(' now');
  // The last word is chosen and gets a colour and a size from the toolbar; the writing goes on.
  for (let n = 0; n < 3; n++) await page.keyboard.press('Shift+ArrowLeft'); await expect(tools.getByRole('button', { name: 'Bold', exact: true })).toHaveAttribute('aria-pressed', 'false'); await tools.getByRole('button', { name: 'Text colour' }).click(); await page.getByRole('button', { name: '#b3321f' }).click(); await expect(words.locator('span', { hasText: 'now' })).toHaveCSS('color', 'rgb(179, 50, 31)'); await tools.getByRole('button', { name: 'Italic' }).click(); await expect(words).toBeFocused(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/shape-words.png` });
  // A press on the sheet ends the writing, and the cell behind it stayed as it was.
  await cell(page, 'A9').click(); await expect(words).toHaveCount(0); await expect(shape).toHaveText('Harvest is good now'); await expect(look('good')).toHaveCSS('font-weight', '700'); await expect(look('now')).toHaveCSS('color', 'rgb(179, 50, 31)'); await expect(look('now')).toHaveCSS('font-style', 'italic'); await expect(look('Harvest')).toHaveCSS('font-weight', '400');
  // Chosen as a whole, the toolbar is for all of its words.
  await shape.click({ position: { x: 20, y: 60 } }); await tools.getByRole('button', { name: 'Underline' }).click(); await expect(look('good')).toHaveCSS('text-decoration-line', 'underline'); await tools.getByRole('button', { name: 'Bold', exact: true }).click(); await expect(look('Harvest')).toHaveCSS('font-weight', '700');
  await saved(page); await page.reload(); await expect(look('good')).toHaveCSS('font-weight', '700'); const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Excel/ }).click(); })()]); if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/shape-words.xlsx`); const { workbook, warnings } = await importXlsx(new Uint8Array(await readFile((await file.path())!))); expect(warnings).toEqual([]); expect(workbook.sheets[0]!.shapes![0]!.text).toBe('Harvest is good now');
});

test('a sheet on paper with a logo, another header on the first page, and as many pages as wanted', async ({ page }) => {
  await register(page); await page.setViewportSize({ width: 1280, height: 860 }); const list = emptySheet('Harvest', 's1'); for (let r = 1; r <= 120; r++) for (let c = 0; c < 16; c++) list.cells[`${String.fromCharCode(65 + c)}${r}`] = { v: r === 1 ? `Month ${c}` : r * c }; list.rows = 200;
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await choose.setFiles({ name: 'Harvest.xlsx', mimeType: XLSX, buffer: Buffer.from(exportXlsx(bookOf({ ...emptyWorkbook(), sheets: [list] }))) }); await expect(cell(page, 'A1')).toHaveText('Month 0');
  await page.keyboard.press('Control+p'); const box = page.getByRole('dialog', { name: 'Print' }), sheet = box.locator('.sheet-page'), count = box.getByRole('status'), logo = sheet.locator('.paper-logo img'), next = box.getByRole('button', { name: 'Next page' });
  await box.getByLabel('How large').selectOption('pages'); await expect(box.getByLabel('Pages across')).toHaveValue('2'); await expect(count).toHaveText(/^Page 1 of 8/); await box.getByLabel('Pages down').fill('2'); await expect(count).toHaveText(/^Page 1 of 2/); await box.getByLabel('Pages across').fill('1'); await expect(count).toHaveText(/^Page 1 of 2/); await box.getByLabel('Pages down').fill(''); await expect(box.getByLabel('Pages down')).toHaveValue('');
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 100; const g = c.getContext('2d')!; g.fillStyle = '#1d7a46'; g.fillRect(0, 0, 300, 100); g.fillStyle = '#f2b705'; g.beginPath(); g.arc(50, 50, 36, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1]!; });
  await box.getByLabel('Header', { exact: true }).fill('Every page'); const wait = page.waitForEvent('filechooser'); await box.getByRole('button', { name: 'Logo or picture…' }).click(); await (await wait).setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }); await expect(logo).toBeVisible(); await expect(box.getByLabel('Height (mm)')).toHaveValue('15');
  await box.getByLabel('Another header and footer on the first page').check(); await box.getByLabel('Header of the first page', { exact: true }).fill('Welcome'); await expect(sheet).toContainText('Welcome'); await expect(sheet).not.toContainText('Every page');
  // The words stand under the picture.
  const at = async (l: typeof logo) => (await l.boundingBox())!, a = await at(logo), b = await at(sheet.getByText('Welcome')); expect(b.y).toBeGreaterThan(a.y + a.height - 2); expect(a.width / a.height).toBeCloseTo(3, 1); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/paper-logo.png` });
  await box.getByLabel('Place of the picture').selectOption({ label: 'Bottom right' }); await box.getByLabel('Pages with the picture').selectOption('first'); await expect(logo).toBeVisible(); await next.click(); await expect(logo).toHaveCount(0); await expect(sheet).toContainText('Every page'); await expect(sheet).not.toContainText('Welcome'); await box.getByRole('button', { name: 'Previous page' }).click();
  if (process.env.SHOTS) { await box.getByRole('button', { name: 'Remove the picture' }).scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/paper-logo-foot.png` }); }
  // Left pages have others, at first mirrored.
  await box.getByLabel('Others on left pages, as in a book').check(); await expect(box.getByLabel('Header of the left pages, on the right')).toHaveValue('Every page'); await box.getByLabel('Footer of the left pages', { exact: true }).fill('Left {page}'); await next.click(); await expect(sheet).toContainText('Left 2'); const page2 = await at(sheet), head = await at(sheet.getByText('Every page')); expect(head.x + head.width / 2).toBeGreaterThan(page2.x + page2.width / 2); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/paper-left.png` }); await next.click(); await expect(sheet).not.toContainText('Left'); await box.getByRole('button', { name: 'Previous page' }).click();
  // What the browser prints is as large as the PDF of the server.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), right = async (data: Uint8Array) => { const d = await getDocument({ data, verbosity: 0 }).promise, items = (await (await d.getPage(1)).getTextContent()).items, word = items.find((x) => 'str' in x && x.str === 'Month 15'); return [d.numPages, word && 'transform' in word ? word.transform[4] as number : 0, items.filter((x) => 'str' in x && x.str === '0').length] as const; };
  const printed = await page.pdf({ preferCSSPageSize: true, printBackground: true }); await saved(page); const [f] = await Promise.all([page.waitForEvent('download'), box.getByRole('button', { name: 'PDF' }).click()]), made = await readFile(await f.path()); if (process.env.SHOTS) { await writeFile(`${process.env.SHOTS}/paper-logo-print.pdf`, printed); await writeFile(`${process.env.SHOTS}/paper-logo-made.pdf`, made); }
  const [one, two] = [await right(new Uint8Array(printed)), await right(new Uint8Array(made))]; expect(one[0]).toBe(3); expect(two[0]).toBe(3); expect(one[1]).toBeGreaterThan(700); expect(Math.abs(one[1] - two[1])).toBeLessThan(12); expect(one[2]).toBeGreaterThan(30); expect(two[2]).toBe(one[2]);
  await box.getByRole('button', { name: 'Close' }).click(); await saved(page); await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Excel/ }).click()]), { workbook, assets, warnings } = await importXlsx(new Uint8Array(await readFile(await file.path()))), paper = workbook.sheets[0]!.paper!;
  expect(warnings).toEqual([]); expect(assets.size).toBe(1); expect(paper).toMatchObject({ first: 1, header: ['Every page', '', ''], firstHeader: ['Welcome', '', ''], even: 1, evenHeader: ['', '', 'Every page'], evenFooter: ['Left {page}', '', ''], logo: { at: 2, foot: 1, first: 1 } });
});

test('a sheet on paper: the preview, the settings, printing and the PDF show the same pages', async ({ page }) => {
  await register(page); await page.setViewportSize({ width: 1280, height: 860 });
  const list = emptySheet('Harvest', 's1'), cells = list.cells; ['Village', 'Crop', 'Sacks', 'Paid'].forEach((v, c) => { cells[`${'ABCD'[c]}1`] = { v, s: { b: 1, fill: '#d5f5e3', bb: 'medium #1d7a46' } }; }); for (let r = 2; r <= 80; r++) { cells[`A${r}`] = { v: `Village ${r}` }; cells[`B${r}`] = { v: r % 2 ? 'Rice' : 'Maize' }; cells[`C${r}`] = { v: r }; cells[`D${r}`] = { v: r * 1000, s: { nf: '#,##0' } }; } cells.D3!.s = { ...cells.D3!.s, nf: '#,##0' }; cells.A81 = { v: 'A closing remark that is a good deal longer than the four columns of this sheet are wide, all together' }; list.rows = 200;
  list.charts = [{ id: 'c1', kind: 'column', title: 'Sacks', range: 'B1:C6', x: 420, y: 60, w: 260, h: 180 }]; const second = emptySheet('Notes', 's2'); second.cells.A1 = { v: 'Second sheet' };
  const [choose] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open an Office file' }).click()]); await choose.setFiles({ name: 'Harvest.xlsx', mimeType: XLSX, buffer: Buffer.from(exportXlsx(bookOf({ ...emptyWorkbook(), sheets: [list, second] }))) }); await expect(cell(page, 'A1')).toHaveText('Village');
  await go(page, 'A31'); await cell(page, 'A31').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'New page from this row' }).click(); await expect(page.locator('.page-line')).toHaveCount(1);
  await page.keyboard.press('Control+p'); const box = page.getByRole('dialog', { name: 'Print' }), sheet = box.locator('.sheet-page'), count = box.getByRole('status'); await expect(count).toHaveText(/^Page 1 of 3/); await expect(sheet.locator('.chart-view')).toHaveCount(1); await expect(sheet).toContainText('Village 30'); await expect(sheet).not.toContainText('Village 31');
  await box.getByLabel('Rows again on every page').fill('1'); await page.keyboard.press('Enter'); await expect(box.getByLabel('Rows again on every page')).toHaveValue('1:1'); await box.getByRole('button', { name: 'Next page' }).click(); await expect(sheet).toContainText('Village 31'); await expect(sheet).toContainText('Crop');
  await box.getByLabel('Header', { exact: true }).fill('Rice & maize'); await box.getByLabel('Footer, in the centre').fill('Page '); await box.getByRole('button', { name: 'Put in: Footer' }).click(); await page.getByRole('menuitem', { name: 'Page number' }).click(); await expect(box.getByLabel('Footer, in the centre')).toHaveValue('Page {page}'); await box.getByLabel('Footer, in the centre').pressSequentially(' of {pages}'); await expect(sheet.locator('.paper-edge').last()).toContainText('Page 2 of 3');
  await box.getByRole('button', { name: 'Previous page' }).click(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/paper.png` });
  // The browser and the server print the same.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), read = async (data: Uint8Array) => { const d = await getDocument({ data, verbosity: 0 }).promise, out: string[] = []; for (let i = 1; i <= d.numPages; i++) out.push((await (await d.getPage(i)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' ')); return out; };
  const printed = await page.pdf({ preferCSSPageSize: true, printBackground: true }), press = async () => { const [f] = await Promise.all([page.waitForEvent('download'), box.getByRole('button', { name: 'PDF' }).click()]); return readFile(await f.path()); }; await saved(page); const made = await press(); if (process.env.SHOTS) { await writeFile(`${process.env.SHOTS}/paper-print.pdf`, printed); await writeFile(`${process.env.SHOTS}/paper-made.pdf`, made); }
  for (const pages of [await read(new Uint8Array(printed)), await read(new Uint8Array(made))]) { expect(pages).toHaveLength(3); pages.forEach((x, i) => { expect(x).toContain('Village Crop Sacks Paid'); expect(x).toContain('Rice & maize'); expect(x).toContain(`Page ${i + 1} of 3`); }); expect(pages[0]).toContain('Village 30'); expect(pages[1]).toContain('Village 31'); expect(pages[2]).toContain('columns of this sheet are wide, all together'); expect(pages.join()).not.toContain('Second sheet'); }
  // All sheets, and only some cells on one page.
  await box.getByLabel('All sheets').check(); await expect(count).toHaveText(/ of 4/); expect(await read(new Uint8Array(await press()))).toHaveLength(4); expect(await read(new Uint8Array(await page.pdf({ preferCSSPageSize: true })))).toHaveLength(4); await box.getByLabel('All sheets').uncheck();
  await box.getByLabel('Print only these cells').fill('nothing'); await page.keyboard.press('Enter'); await expect(box.getByRole('alert')).toBeVisible(); await box.getByLabel('Print only these cells').fill('A1:C20'); await page.keyboard.press('Enter'); await expect(box.getByRole('alert')).toHaveCount(0); await expect(count).toHaveText(/^1 page/); await expect(sheet).not.toContainText('Paid');
  await box.getByLabel('Paper').selectOption('A5'); await box.getByRole('combobox', { name: /^Direction/ }).selectOption('side'); await box.getByLabel('Lines between the cells').check(); await box.getByLabel('Row numbers and column letters').check(); await expect(sheet.locator('.paper-cells > b').first()).toHaveText('A'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/paper-a5.png` });
  await box.getByRole('button', { name: 'Close' }).click(); await saved(page); await page.getByRole('button', { name: 'Download' }).click(); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Excel/ }).click()]);
  expect((await importXlsx(new Uint8Array(await readFile(await file.path())))).workbook.sheets[0]!.paper).toMatchObject({ size: 'A5', turn: 'side', area: 'A1:C20', rows: '1:1', grid: 1, heads: 1, rowBreaks: [30], header: ['Rice & maize', '', ''], footer: ['', 'Page {page} of {pages}', ''] });
});
test('an arrow with corners goes around a shape in between, and can be taken hold of there', async ({ page }) => {
  await register(page); await start(page); const tools = page.getByRole('toolbar'), side = page.getByRole('complementary'), add = async (name: string) => { await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.locator('.sheet-shapes').first().getByRole('button', { name, exact: true }).click(); }, forms = page.locator('.on-sheet:not(.rod)'), rod = page.locator('.on-sheet.rod'), corners = async () => ((await rod.locator('path.reach').getAttribute('d'))!.match(/L/g) ?? []).length;
  const shape = async (cell: string, says: string) => { await go(page, cell); await add('Rectangle'); await expect(page.getByLabel('Words in the shape')).toBeFocused(); await page.keyboard.type(says); await page.keyboard.press('Escape'); };
  await shape('A6', 'Order'); await shape('H6', 'Pay'); await forms.first().click({ position: { x: 100, y: 12 } }); await add('Arrow with corners'); await expect(side.getByLabel('Ends at').locator('option:checked')).toHaveText('Pay'); expect(await corners()).toBe(1); await shape('D6', 'Wait'); await expect.poll(corners).toBeGreaterThan(3);
  const w = (await forms.nth(2).boundingBox())!, d = await rod.locator('path.reach').evaluate((p: SVGPathElement) => { const q = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM()!); return [q.x, q.y] as const; }); expect(d[1] < w.y - 2 || d[1] > w.y + w.height + 2).toBe(true);
  await go(page, 'A1'); await page.mouse.click(d[0], d[1]); await expect(page.locator('.rod-end')).toHaveCount(2); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/around2.png` }); await side.getByLabel('Find a way around other things').uncheck(); await expect.poll(corners).toBe(1);
});
test('an arrow hangs on a chart, and follows it while it is pulled', async ({ page }) => {
  await register(page); await start(page); const tools = page.getByRole('toolbar'), side = page.getByRole('complementary'), rod = page.locator('.on-sheet.rod'), chart = page.locator('.on-sheet:has(.chart-view)'), box = async (l: Locator) => (await l.boundingBox())!;
  await go(page, 'A1'); await page.keyboard.type('Jan'); await page.keyboard.press('Tab'); await page.keyboard.type('4'); await page.keyboard.press('Enter'); await page.keyboard.type('Feb'); await page.keyboard.press('Tab'); await page.keyboard.type('7'); await page.keyboard.press('Enter'); await go(page, 'A1:B2'); await tools.getByRole('button', { name: 'Chart', exact: true }).click(); await expect(chart).toHaveCount(1);
  await page.keyboard.press('Escape'); await go(page, 'A12'); await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.locator('.sheet-shapes').first().getByRole('button', { name: 'Rectangle', exact: true }).click(); await expect(page.getByLabel('Words in the shape')).toBeFocused(); await page.keyboard.type('Best month'); await page.keyboard.press('Escape');
  await page.locator('.on-sheet:not(.rod)').last().click({ position: { x: 100, y: 12 } }); await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.locator('.sheet-shapes').first().getByRole('button', { name: 'Arrow with corners', exact: true }).click(); await expect(rod).toHaveCount(1);
  await side.getByLabel('Ends at').selectOption({ label: 'Chart: Column' }); const end = async () => { const r = await box(rod), c = await box(chart); return Math.min(...[c.x, c.x + c.width / 2, c.x + c.width].map((v) => Math.min(Math.abs(v - r.x), Math.abs(v - r.x - r.width)))) + Math.min(...[c.y, c.y + c.height / 2, c.y + c.height].map((v) => Math.min(Math.abs(v - r.y), Math.abs(v - r.y - r.height)))); }; await expect.poll(end).toBeLessThan(5);
  // It follows while the chart is still being pulled.
  const c = await box(chart); await page.mouse.move(c.x + 80, c.y + c.height - 8); await page.mouse.down(); await page.mouse.move(c.x + 130, c.y + c.height + 52, { steps: 6 }); await expect.poll(async () => Math.round((await box(chart)).x - c.x)).toBeGreaterThan(30); await expect.poll(end).toBeLessThan(5); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/onchart.png` }); await page.mouse.up(); await expect.poll(end).toBeLessThan(5);
  // The list of shapes beside the sheet fits its panel.
  expect(await side.locator('.sheet-shapes').evaluate((e) => [...e.children].every((x) => x.getBoundingClientRect().right <= e.parentElement!.getBoundingClientRect().right + 0.5 && x.scrollWidth <= x.clientWidth + 1))).toBe(true);
  await page.keyboard.press('Delete'); await expect(chart).toHaveCount(0); await expect(rod).toHaveCount(1); await page.keyboard.press('Control+z'); await expect(chart).toHaveCount(1); await expect.poll(end).toBeLessThan(5);
});
test('lists and lines with a place of their own in a text box', async ({ page }) => {
  await register(page); await start(page); await go(page, 'B2'); const tools = page.getByRole('toolbar'), side = page.getByRole('complementary'), box = page.locator('.on-sheet').first(), lines = box.locator('.deck-words p'), words = page.getByLabel('Words in the shape');
  await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.getByRole('button', { name: 'Text box', exact: true }).click(); await expect(words).toBeFocused(); await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Shapes' }).click(); if (!(await side.getByRole('button', { name: 'Bullet list' }).count())) await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Shapes' }).click(); await box.dblclick({ position: { x: 60, y: 30 } }); await expect(words).toBeFocused();
  // Buttons beside the sheet are for the line with the cursor, and the writing goes on.
  await page.keyboard.type('To do'); await side.getByRole('button', { name: 'Centre' }).click(); await expect(words).toBeFocused(); await page.keyboard.press('Enter'); await side.getByRole('button', { name: 'Left', exact: true }).click(); await side.getByRole('button', { name: 'Bullet list' }).click(); await expect(side.getByRole('button', { name: 'Bullet list' })).toHaveAttribute('aria-pressed', 'true'); await expect(words).toBeFocused();
  await page.keyboard.type('Buy'); await page.keyboard.press('Enter'); await page.keyboard.press('Tab'); await page.keyboard.type('Seeds'); await page.keyboard.press('Enter'); await page.keyboard.press('Shift+Tab'); await page.keyboard.type('Pay'); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/list1.png` }); await page.keyboard.press('Escape');
  await expect(words).toHaveCount(0); const seen = () => lines.evaluateAll((l) => l.map((p) => [p.textContent, (p as HTMLElement).dataset.list ?? '', (p as HTMLElement).dataset.level, getComputedStyle(p).textAlign, Math.round(parseFloat(getComputedStyle(p).paddingInlineStart))])); const want = [['To do', '', '0', 'center', 0], ['Buy', 'bullet', '0', 'left', 18], ['Seeds', 'bullet', '1', 'left', 42], ['Pay', 'bullet', '0', 'left', 18]]; await expect.poll(seen).toEqual(want); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/list2.png` });
  // Written in again it looks the same, and without writing a button is for all lines.
  await box.dblclick({ position: { x: 60, y: 30 } }); await expect(words).toBeFocused(); expect(await words.locator('p').evaluateAll((l) => l.map((p) => Math.round(parseFloat(getComputedStyle(p).paddingInlineStart))))).toEqual([0, 18, 42, 18]); await page.keyboard.press('Escape'); await saved(page); await page.reload(); await expect.poll(seen).toEqual(want);
  await box.click({ position: { x: 100, y: 12 } }); if (!(await side.getByRole('button', { name: 'Numbered list' }).count())) await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Shapes' }).click(); await side.getByRole('button', { name: 'Numbered list' }).click(); await expect.poll(async () => (await seen()).map((x) => x[1])).toEqual(['number', 'number', 'number', 'number']);
});
test('several shapes at once: chosen with Shift, grouped, moved, made larger, lined up and copied', async ({ page }) => {
  await register(page); await start(page); const tools = page.getByRole('toolbar'), side = page.getByRole('complementary'), it = page.locator('.on-sheet'), all = page.locator('.on-sheet-all'), box = async (n: number) => { const b = (await it.nth(n).boundingBox())!; return [b.x, b.y, b.width, b.height].map(Math.round) as [number, number, number, number]; };
  for (const [cellName, name] of [['B3', 'Rectangle'], ['E8', 'Circle or oval']] as const) { await go(page, cellName); await tools.getByRole('button', { name: 'Shapes and text boxes' }).click(); await page.getByRole('button', { name, exact: true }).click(); await expect(page.getByLabel('Words in the shape')).toBeFocused(); await page.keyboard.press('Escape'); }
  await it.nth(0).click({ position: { x: 20, y: 60 } }); await it.nth(1).click({ position: { x: 60, y: 60 }, modifiers: ['Shift'] }); await expect(page.locator('.on-sheet.on')).toHaveCount(2); await expect(all).not.toHaveAttribute('data-group'); await page.keyboard.press('Control+g'); await expect(all).toHaveAttribute('data-group', 'true');
  // Dragging one takes the other along, and both stop at the edge.
  await go(page, 'A1'); await expect(all).toHaveCount(0); const was = [await box(0), await box(1)] as const; await page.mouse.move(was[1][0] + 60, was[1][1] + 60); await page.mouse.down(); await page.mouse.move(was[1][0] + 100, was[1][1] + 90, { steps: 4 }); expect((await box(0))[0] - was[0][0]).toBe(40); await page.mouse.up(); await expect(all).toHaveAttribute('data-group', 'true');
  const now = [await box(0), await box(1)] as const; expect([now[0][0] - was[0][0], now[0][1] - was[0][1], now[1][0] - was[1][0], now[1][1] - was[1][1]]).toEqual([40, 30, 40, 30]); await page.keyboard.press('ArrowUp'); await expect.poll(async () => (await box(0))[1]).toBe(now[0][1] - 10); expect((await box(1))[1]).toBe(now[1][1] - 10); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/several1.png` });
  // The corner makes both larger.
  const g = (await all.locator('.grip').boundingBox())!; await page.mouse.move(g.x + 11, g.y + 11); await page.mouse.down(); await page.mouse.move(g.x + 80, g.y + 11, { steps: 4 }); await page.mouse.up(); await expect.poll(async () => (await box(0))[2]).toBeGreaterThan(now[0][2] + 10); expect((await box(1))[2]).toBeGreaterThan(now[1][2] + 10); await page.keyboard.press('Control+z'); await expect.poll(async () => (await box(0))[2]).toBe(now[0][2]);
  // Another click chooses the one.
  await it.nth(0).click({ position: { x: 20, y: 60 } }); await expect(all).toHaveCount(0); await expect(page.locator('.on-sheet.on')).toHaveCount(1); await page.keyboard.press('Escape'); await it.nth(1).click({ position: { x: 60, y: 60 } });
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Shapes' }).click(); await expect(side.getByText('This is a group.')).toBeVisible(); await side.getByRole('button', { name: 'Ungroup' }).click(); await expect(side.getByText('2 things are chosen.')).toBeVisible(); await side.getByRole('button', { name: 'Line up top' }).click(); await expect.poll(async () => (await box(0))[1] - (await box(1))[1]).toBe(0); await side.getByRole('button', { name: 'Group together' }).click(); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/several2.png` });
  await side.getByRole('button', { name: 'Make a copy' }).click(); await expect(it).toHaveCount(4); await side.getByRole('button', { name: 'Delete all of them' }).click(); await expect(it).toHaveCount(2); await saved(page);
  const [file] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Download' }).click(); await page.getByRole('menuitem', { name: /Excel/ }).click(); })()]); const { workbook, warnings } = await importXlsx(new Uint8Array(await readFile((await file.path())!))); expect(warnings).toEqual([]); const l = workbook.sheets[0]!.shapes!; expect(l.length).toBe(2); expect(l[0]!.group && l[0]!.group === l[1]!.group).toBe(true);
});
