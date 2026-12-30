import { expect, test, type Page } from '@playwright/test';

async function register(page: Page) { await page.goto('/'); await page.getByRole('button', { name: 'Create an account' }).click(); await page.getByLabel('Your name').fill('Ama Mensah'); await page.getByLabel('Email').fill(`ama-${crypto.randomUUID().slice(0, 8)}@example.org`); await page.getByLabel('Password').fill('a long password 1'); await page.getByRole('button', { name: 'Create account' }).click(); await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible(); }
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

test('Home: files by the day they were used, only one kind of them, and their first words on pictures', async ({ page }) => {
  await register(page); const files = page.locator('.files'), rows = files.locator('li'), kind = page.getByLabel('Kind of file');
  await page.evaluate(async (names) => { for (const [kind, title] of names) { const r = await fetch(`/api/files/${crypto.randomUUID()}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, title }) }); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); } }, [['form', 'Survey'], ['document', 'Letter'], ['presentation', 'Talk'], ['spreadsheet', 'Costs'], ['document', 'Report']]);
  // Files as they are after some weeks. The letter is old, but was opened a moment ago.
  const days: Record<string, number> = { Costs: 1, Talk: 4, Letter: 20, Survey: 90 }, ago = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  await page.route(/\/api\/files\?/, async (route) => {
    const r = await route.fetch(), body = await r.json(); for (const f of body.files) { f.updatedAt = ago(days[f.title] ?? 0); f.openedAt = f.title === 'Letter' ? ago(0.00001) : f.updatedAt; if (f.title === 'Report') f.preview = `The harvest of this year\n${'Maize did well in the north, and beans in the south. '.repeat(3)}`; }
    body.files.sort((a: { openedAt: string }, b: { openedAt: string }) => b.openedAt.localeCompare(a.openedAt)); await route.fulfill({ response: r, json: body });
  });
  await page.reload(); await expect(rows).toHaveCount(5); const parts = () => files.evaluate((l) => [...l.querySelectorAll('li')].map((x) => `${x.dataset.span ?? ''}|${x.querySelector('b')!.textContent}`));
  await expect.poll(parts).toEqual(['Today|Report', '|Letter', 'Yesterday|Costs', 'The last seven days|Talk', 'Longer ago|Survey']); await expect(rows.nth(1)).toContainText('Opened · Just now'); await shot(page, 'home1'); await page.emulateMedia({ colorScheme: 'dark' }); await shot(page, 'home2'); await page.emulateMedia({ colorScheme: 'light' });
  await kind.selectOption('Documents'); await expect(rows).toHaveCount(2); await kind.selectOption('Plans'); await expect(rows).toHaveCount(0); await expect(page.getByText('There is no file of this kind here.')).toBeVisible(); await page.getByRole('button', { name: 'Show all files' }).click(); await expect(rows).toHaveCount(5);
  await page.getByRole('button', { name: 'Show as pictures' }).click(); await expect(files.locator('.sheet-of-paper')).toContainText('Maize did well'); await shot(page, 'home3');
  // On a phone nothing sticks out, and what to start is one row.
  await page.setViewportSize({ width: 390, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect((await page.getByRole('group', { name: 'What to start' }).boundingBox())!.height).toBeLessThan(50); await shot(page, 'home4'); await page.getByRole('button', { name: 'Show as a list' }).click(); await page.getByRole('button', { name: 'Menu' }).click(); await expect(page.getByRole('button', { name: 'New plan' })).toBeVisible(); await page.waitForTimeout(300); await shot(page, 'home5');
});
